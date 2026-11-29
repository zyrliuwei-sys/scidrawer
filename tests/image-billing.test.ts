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
