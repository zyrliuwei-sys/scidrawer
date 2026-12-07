import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { sql } from 'drizzle-orm';

const directory = await mkdtemp(join(tmpdir(), 'image-billing-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${directory}/test.db`,
  NODE_ENV: 'test',
  WRANGLER_SEND_METRICS: 'false',
});
let dispose: (() => Promise<void>) | undefined;
if (process.env.IMAGE_BILLING_D1 === '1') {
  const configPath = join(directory, 'wrangler.json');
  await writeFile(
    configPath,
    JSON.stringify({
      name: 'image-billing-tests',
      compatibility_date: '2026-10-31',
      d1_databases: [
        {
          binding: 'DB',
          database_name: 'test',
          database_id: '00000000-0000-0000-0000-000000000001',
        },
      ],
    })
  );
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy({
    configPath,
    persist: false,
    remoteBindings: false,
  });
  (globalThis as any).__CF_ENV__ = proxy.env;
  process.env.DATABASE_PROVIDER = 'd1';
  dispose = proxy.dispose;
}

const { db } = await import('../src/core/db');
const { user, order, credit, aiTask } =
  await import('../src/config/db/schema.sqlite');
const { grant, getBalance } = await import('../src/modules/credits/service');
const { createTask, updateTask, AITaskStatus } =
  await import('../src/modules/ai-tasks/service');

const {
  findTask,
  requestImagePriority,
  claimQueuedImageTask,
  getImageGenerationAccess,
} = await import('../src/modules/ai-tasks/service');
const { dispatchQueuedImageTask } =
  await import('../src/server/image-task-runner');
const { readImageTaskInfo, IMAGE_SUBMISSION_TIMEOUT_MS } =
  await import('../src/lib/image-generation-queue');

const migration = await readFile(
  new URL('../drizzle/d1/0000_stiff_surge.sql', import.meta.url),
  'utf8'
);
for (const statement of migration.split('--> statement-breakpoint')) {
  if (statement.trim()) await db().run(sql.raw(statement));
}
beforeEach(async () => {
  for (const table of [aiTask, credit, order, user]) await db().delete(table);
  await db().insert(user).values({
    id: 'customer',
    name: 'Customer',
    email: 'customer@example.test',
  });
});
after(async () => {
  await dispose?.();
  await rm(directory, { recursive: true, force: true });
});

async function purchase(
  params: {
    credits?: number;
    paymentAmount?: number | null;
    status?: string;
    expiresAt?: Date;
    scene?: string;
  } = {}
) {
  const orderNo = crypto.randomUUID();
  await db()
    .insert(order)
    .values({
      id: crypto.randomUUID(),
      orderNo,
      userId: 'customer',
      status: params.status ?? 'paid',
      amount: 900,
      currency: 'usd',
      paymentProvider: 'stripe',
      checkoutInfo: '{}',
      paymentAmount:
        params.paymentAmount === undefined ? 900 : params.paymentAmount,
    });
  return grant({
    userId: 'customer',
    credits: params.credits ?? 100,
    orderNo,
    scene: params.scene ?? 'payment',
    expiresAt: params.expiresAt,
  });
}
const image = (costCredits: number | undefined = 17) =>
  createTask({
    userId: 'customer',
    mediaType: 'image',
    provider: 'test',
    model: 'gpt-image-2',
    prompt: 'A cell diagram',
    costCredits,
  });
const tasks = () => db().select().from(aiTask);

test('a new user cannot generate their first image without payment', async () => {
  await assert.rejects(image(), /Insufficient credits/);
  assert.equal((await tasks()).length, 0);
});

test('signup gifts cannot fund generation, including repeated attempts', async () => {
  await grant({ userId: 'customer', credits: 500, scene: 'gift' });
  assert.equal(await getBalance('customer'), 500);
  assert.equal(await getBalance('customer', { paidOnly: true }), 0);
  await assert.rejects(image(), /Insufficient credits/);
  await assert.rejects(image(), /Insufficient credits/);
  assert.equal((await tasks()).length, 0);
  assert.equal(await getBalance('customer'), 500);
});

test('pending, free, and unconfirmed payment orders do not unlock generation', async () => {
  await purchase({ status: 'created' });
  await purchase({ paymentAmount: 0 });
  await purchase({ paymentAmount: null });
  assert.equal(await getBalance('customer', { paidOnly: true }), 0);
  await assert.rejects(image(), /Insufficient credits/);
  assert.equal((await tasks()).length, 0);
});

test('the first and subsequent paid images are both charged at the full cost', async () => {
  await purchase();
  await grant({ userId: 'customer', credits: 500, scene: 'gift' });
  const first = await image();
  const second = await image(20);
  assert.equal(first.costCredits, 17);
  assert.equal(second.costCredits, 20);
  assert.equal(await getBalance('customer', { paidOnly: true }), 63);
  assert.equal(await getBalance('customer'), 563);
  const storedTasks = await tasks();
  assert.ok(
    storedTasks.every((task: any) => JSON.parse(task.taskInfo).creditId)
  );
});

test('gifts cannot make up an insufficient paid balance', async () => {
  await purchase({ credits: 10 });
  await grant({ userId: 'customer', credits: 500, scene: 'gift' });
  await assert.rejects(image(), /Insufficient credits/);
  assert.equal(await getBalance('customer', { paidOnly: true }), 10);
  assert.equal((await tasks()).length, 0);
});

test('expired purchased credits cannot fund generation', async () => {
  await purchase({ expiresAt: new Date(Date.now() - 60_000) });
  assert.equal(await getBalance('customer', { paidOnly: true }), 0);
  await assert.rejects(image(), /Insufficient credits/);
});

test('subscription and renewal payments remain usable', async () => {
  await purchase({ credits: 10, scene: 'subscription' });
  await purchase({ credits: 10, scene: 'renewal' });
  await image();
  assert.equal(await getBalance('customer', { paidOnly: true }), 3);
});

test('provider failures refund paid credits and retries are still billed', async () => {
  await purchase();
  const first = await image();
  await updateTask({ taskId: first.id, status: AITaskStatus.FAILED });
  assert.equal(await getBalance('customer', { paidOnly: true }), 100);
  const retry = await image();
  assert.equal(retry.costCredits, 17);
  assert.equal(await getBalance('customer', { paidOnly: true }), 83);
});

test('zero, missing, negative, and fractional image prices cannot bypass billing', async () => {
  await purchase();
  for (const costCredits of [
    0,
    -1,
    0.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    await assert.rejects(image(costCredits), /positive credit cost/);
  }
  await assert.rejects(
    createTask({
      userId: 'customer',
      mediaType: 'image',
      provider: 'test',
      model: 'test',
      prompt: 'test',
    }),
    /positive credit cost/
  );
  assert.equal((await tasks()).length, 0);
  assert.equal(await getBalance('customer', { paidOnly: true }), 100);
});

const welcomeImage = (n = 1) =>
  createTask({
    userId: 'customer',
    mediaType: 'image',
    provider: 'evolink',
    model: 'gpt-image-2',
    prompt: 'A cell diagram',
    costCredits: 17 * n,
    options: { n, size: '1:1', resolution: '1K', quality: 'medium' },
    allowWelcomeImage: true,
  });
function fakeProvider(fail = false) {
  let calls = 0;
  return {
    calls: () => calls,
    create: async () =>
      ({
        generate: async () => {
          calls++;
          if (fail) throw new Error('Test provider failure');
          return {
            taskId: 'provider-task',
            taskStatus: 'processing',
            taskResult: { status: 'processing' },
          };
        },
      }) as any,
  };
}

test('welcome image waits three minutes in persisted storage before submission', async () => {
  const task = await welcomeImage();
  const queue = readImageTaskInfo(task.taskInfo).queue!;
  assert.equal(queue.readyAt - queue.queuedAt, 180_000);
  assert.equal(task.costCredits, 0);
  const provider = fakeProvider();
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.readyAt - 1
  );
  assert.equal(provider.calls(), 0);
  assert.equal(
    readImageTaskInfo((await findTask(task.id)).taskInfo).queue!.readyAt,
    queue.readyAt
  );
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.readyAt
  );
  assert.equal(provider.calls(), 1);
  assert.equal((await findTask(task.id)).taskId, 'provider-task');
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.readyAt + 1000
  );
  assert.equal(provider.calls(), 1);
});

test('concurrent welcome submissions cannot claim more than one free image', async () => {
  const result = await Promise.allSettled([welcomeImage(), welcomeImage()]);
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await tasks()).length, 1);
});

test('free entitlement allows one output, including against direct API batching', async () => {
  await assert.rejects(welcomeImage(2), /Insufficient credits/);
  assert.equal((await tasks()).length, 0);
});

test('purchased credits start immediately and use the priority lane', async () => {
  await purchase();
  const task = await welcomeImage();
  assert.equal(task.costCredits, 17);
  const queue = readImageTaskInfo(task.taskInfo).queue!;
  assert.equal(queue.lane, 'priority');
  assert.equal(queue.readyAt, queue.queuedAt);
  const provider = fakeProvider();
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.readyAt
  );
  assert.equal(provider.calls(), 1);
  assert.equal(await getBalance('customer', { paidOnly: true }), 83);
});

test('requesting priority without payment cannot skip the standard wait', async () => {
  await grant({ userId: 'customer', credits: 500, scene: 'gift' });
  const task = await welcomeImage();
  assert.equal((await requestImagePriority(task)).requiresPayment, true);
  const provider = fakeProvider();
  const queue = readImageTaskInfo(task.taskInfo).queue!;
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.queuedAt + 5000
  );
  assert.equal(provider.calls(), 0);
  assert.equal((await findTask(task.id)).costCredits, 0);
});

test('payment upgrades the same queued task and concurrent polls charge and submit once', async () => {
  const task = await welcomeImage();
  const queue = readImageTaskInfo(task.taskInfo).queue!;
  await requestImagePriority(task);
  await purchase();
  const snapshot = await findTask(task.id);
  const provider = fakeProvider();
  await Promise.all([
    dispatchQueuedImageTask(snapshot, provider.create, queue.queuedAt + 10_000),
    dispatchQueuedImageTask(snapshot, provider.create, queue.queuedAt + 10_000),
  ]);
  const updated = await findTask(task.id);
  assert.equal(provider.calls(), 1);
  assert.equal((await tasks()).length, 1);
  assert.equal(updated.costCredits, 17);
  assert.equal(readImageTaskInfo(updated.taskInfo).queue!.lane, 'priority');
  assert.equal(await getBalance('customer', { paidOnly: true }), 83);
});

test('the free image renders at low quality and paying restores the chosen settings', async () => {
  const paid = { n: 1, size: '1:1', resolution: '2K', quality: 'high' };
  const low = { n: 1, size: '1:1', resolution: '1K', quality: 'low' };
  const lowTask = async () =>
    createTask({
      userId: 'customer',
      mediaType: 'image',
      provider: 'evolink',
      model: 'gpt-image-2',
      prompt: 'A cell diagram',
      costCredits: 17,
      options: paid,
      welcomeOptions: low,
      allowWelcomeImage: true,
    });
  const task = await lowTask();
  assert.deepEqual(JSON.parse(task.options), low);
  await requestImagePriority(task);
  await purchase();
  let sent: any;
  await dispatchQueuedImageTask(
    await findTask(task.id),
    async () =>
      ({
        generate: async ({ params }: any) => {
          sent = params.options;
          return { taskId: 'p', taskStatus: 'processing', taskResult: {} };
        },
      }) as any,
    readImageTaskInfo(task.taskInfo).queue!.queuedAt + 1000
  );
  assert.deepEqual(sent, paid);
  const updated = await findTask(task.id);
  assert.deepEqual(JSON.parse(updated.options), paid);
  assert.equal(
    readImageTaskInfo(updated.taskInfo).queue!.paidOptions,
    undefined
  );
});

test('a priority provider failure refunds the actual payment-backed deduction', async () => {
  const task = await welcomeImage();
  await requestImagePriority(task);
  await purchase();
  const provider = fakeProvider(true);
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    readImageTaskInfo(task.taskInfo).queue!.queuedAt + 1000
  );
  assert.equal((await findTask(task.id)).status, AITaskStatus.FAILED);
  assert.equal(await getBalance('customer', { paidOnly: true }), 100);
});

test('payment after the standard wait expires leaves the welcome image free', async () => {
  const task = await welcomeImage();
  await requestImagePriority(task);
  await purchase();
  const provider = fakeProvider();
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    readImageTaskInfo(task.taskInfo).queue!.readyAt
  );
  assert.equal(provider.calls(), 1);
  assert.equal((await findTask(task.id)).costCredits, 0);
  assert.equal(await getBalance('customer', { paidOnly: true }), 100);
});

test('a failed free task can be retried without removing its history', async () => {
  const task = await welcomeImage();
  await dispatchQueuedImageTask(
    task,
    fakeProvider(true).create,
    readImageTaskInfo(task.taskInfo).queue!.readyAt
  );
  assert.equal(
    (await getImageGenerationAccess('customer')).welcomeAvailable,
    true
  );
  await welcomeImage();
  assert.equal((await tasks()).length, 2);
});

test('uncertain stale submissions fail safely and refund rather than duplicate upstream calls', async () => {
  await purchase();
  const task = await welcomeImage();
  const queue = readImageTaskInfo(task.taskInfo).queue!;
  await claimQueuedImageTask(await findTask(task.id), queue.queuedAt);
  const provider = fakeProvider();
  await dispatchQueuedImageTask(
    await findTask(task.id),
    provider.create,
    queue.queuedAt + IMAGE_SUBMISSION_TIMEOUT_MS + 1
  );
  assert.equal(provider.calls(), 0);
  assert.equal((await findTask(task.id)).status, AITaskStatus.FAILED);
  assert.equal(await getBalance('customer', { paidOnly: true }), 100);
});

test(
  'D1 concurrent paid submissions cannot overspend the same balance',
  { skip: process.env.IMAGE_BILLING_D1 !== '1' },
  async () => {
    await purchase({ credits: 17 });
    const result = await Promise.allSettled([image(), image()]);
    assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await getBalance('customer', { paidOnly: true }), 0);
    const stored = await tasks();
    assert.equal(
      stored.filter((t: any) => t.status === AITaskStatus.PENDING).length,
      1
    );
  }
);

test(
  'D1 concurrent failure updates refund each payment deduction once',
  { skip: process.env.IMAGE_BILLING_D1 !== '1' },
  async () => {
    await purchase();
    const task = await image();
    await Promise.all([
      updateTask({ taskId: task.id, status: AITaskStatus.FAILED }),
      updateTask({ taskId: task.id, status: AITaskStatus.FAILED }),
    ]);
    assert.equal(await getBalance('customer', { paidOnly: true }), 100);
  }
);
