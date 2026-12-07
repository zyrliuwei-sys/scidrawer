import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { AIMediaType } from '@/core/ai/types';
import { db } from '@/core/db';
import { aiTask, user } from '@/config/db/schema';
import { consume, getBalance, revoke } from '@/modules/credits/service';
import { getUuid } from '@/lib/hash';
import {
  readImageTaskInfo,
  STANDARD_IMAGE_WAIT_MS,
} from '@/lib/image-generation-queue';

export enum AITaskStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SUCCESS = 'success',
  FAILED = 'failed',
  CANCELED = 'canceled',
}

/**
 * Create an AI task with optional credit consumption.
 */
export async function createTask(params: {
  userId: string;
  mediaType: string;
  provider: string;
  model: string;
  prompt: string;
  costCredits?: number;
  options?: any;
  /** Server-only opt-in for the single welcome image on the standard lane. */
  allowWelcomeImage?: boolean;
  /** Lower-cost options used instead of `options` when the free welcome image is selected. */
  welcomeOptions?: any;
}): Promise<any> {
  const { userId, mediaType, provider, model, prompt, costCredits, options } =
    params;
  const isImage = mediaType === AIMediaType.IMAGE;
  if (
    isImage &&
    (!Number.isSafeInteger(costCredits) || !costCredits || costCredits < 0)
  ) {
    throw new Error('Image generation requires a positive credit cost');
  }

  const execute = async (tx: any, welcomeSelected = false) => {
    const paidBalance =
      isImage && !welcomeSelected
        ? await getBalance(userId, { paidOnly: true, tx })
        : 0;
    const welcome =
      isImage &&
      paidBalance < (costCredits ?? 0) &&
      params.allowWelcomeImage === true;
    if (
      welcome &&
      (Number(options?.n ?? 1) !== 1 || (await hasUsedWelcomeImage(userId, tx)))
    ) {
      throw new Error('Insufficient credits');
    }
    if (isImage && !welcome && paidBalance < (costCredits ?? 0))
      throw new Error('Insufficient credits');
    const effectiveCostCredits = welcome ? 0 : (costCredits ?? 0);
    const taskOptions =
      welcome && params.welcomeOptions ? params.welcomeOptions : options;
    const now = Date.now();
    const info = isImage
      ? {
          welcomeImageGeneration: welcome,
          queue: {
            lane: welcome ? 'standard' : 'priority',
            queuedAt: now,
            readyAt: now + (welcome ? STANDARD_IMAGE_WAIT_MS : 0),
            creditCost: costCredits!,
            ...(welcome && params.welcomeOptions
              ? { paidOptions: options }
              : {}),
          },
        }
      : {};

    // 1. Insert task
    const taskData: any = {
      id: getUuid(),
      userId,
      mediaType,
      provider,
      model,
      prompt,
      options: taskOptions ? JSON.stringify(taskOptions) : null,
      status: AITaskStatus.PENDING,
      costCredits: effectiveCostCredits,
      taskInfo: isImage ? JSON.stringify(info) : null,
    };

    let task: any;
    if (welcome && typeof tx.run === 'function') {
      // One atomic statement prevents concurrent requests from claiming two
      // free images on SQLite/D1, where row locks are unavailable.
      await tx.run(sql`INSERT INTO ${aiTask}
        (id,user_id,media_type,provider,model,prompt,options,status,cost_credits,task_info)
        SELECT ${taskData.id},${userId},${mediaType},${provider},${model},${prompt},${taskData.options},${AITaskStatus.PENDING},0,${taskData.taskInfo}
        WHERE NOT EXISTS (SELECT 1 FROM ${aiTask} WHERE user_id=${userId} AND media_type=${AIMediaType.IMAGE}
          AND status IN (${AITaskStatus.PENDING},${AITaskStatus.PROCESSING},${AITaskStatus.SUCCESS}))`);
      [task] = await tx.select().from(aiTask).where(eq(aiTask.id, taskData.id));
      if (!task) throw new Error('Insufficient credits');
    } else {
      if (welcome) {
        await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, userId))
          .for('update');
        if (await hasUsedWelcomeImage(userId, tx))
          throw new Error('Insufficient credits');
      }
      [task] = await tx.insert(aiTask).values(taskData).returning();
    }

    // 2. Consume credits if cost > 0
    if (effectiveCostCredits > 0) {
      const result = await consume({
        userId,
        credits: effectiveCostCredits,
        scene: 'ai_task',
        description: `AI ${mediaType} generation`,
        metadata: JSON.stringify({ taskId: task.id }),
        paidOnly: isImage,
        tx,
      });

      if (!result.success) {
        await tx
          .update(aiTask)
          .set({
            status: AITaskStatus.FAILED,
            taskResult: JSON.stringify({ error: 'Insufficient credits' }),
          })
          .where(eq(aiTask.id, task.id));
        throw new Error('Insufficient credits');
      }

      // Store consumed credit ID for potential revocation
      if (result.consumedCredit) {
        await tx
          .update(aiTask)
          .set({
            taskInfo: JSON.stringify({
              ...info,
              creditId: result.consumedCredit.id,
            }),
          })
          .where(eq(aiTask.id, task.id));
      }
    }

    return task;
  };

  const connection = db();
  // The free path is a single conditional INSERT, so it needs no interactive
  // transaction. This also avoids concurrent libsql transactions retaining a
  // write lock while both requests are checking the welcome entitlement.
  if (
    isImage &&
    params.allowWelcomeImage &&
    typeof connection.run === 'function' &&
    (await getBalance(userId, { paidOnly: true })) < (costCredits ?? 0)
  ) {
    return execute(connection, true);
  }
  return connection.transaction((tx: any) => execute(tx));
}

async function hasUsedWelcomeImage(userId: string, connection = db()) {
  const [result] = await connection
    .select({ total: count() })
    .from(aiTask)
    .where(
      and(
        eq(aiTask.userId, userId),
        eq(aiTask.mediaType, AIMediaType.IMAGE),
        inArray(aiTask.status, [
          AITaskStatus.PENDING,
          AITaskStatus.PROCESSING,
          AITaskStatus.SUCCESS,
        ])
      )
    );
  return Number(result?.total ?? 0) > 0;
}

export async function getImageGenerationAccess(userId: string) {
  const [balance, used] = await Promise.all([
    getBalance(userId, { paidOnly: true }),
    hasUsedWelcomeImage(userId),
  ]);
  return { balance, welcomeAvailable: !used };
}

export async function claimQueuedImageTask(task: any, now: number) {
  const info = readImageTaskInfo(task.taskInfo);
  if (!info.queue || info.queue.claimedAt !== undefined) return null;
  const [claimed] = await db()
    .update(aiTask)
    .set({
      status: AITaskStatus.PROCESSING,
      taskInfo: JSON.stringify({
        ...info,
        queue: { ...info.queue, claimedAt: now },
      }),
    })
    .where(
      and(
        eq(aiTask.id, task.id),
        eq(aiTask.status, AITaskStatus.PENDING),
        isNull(aiTask.taskId),
        eq(aiTask.taskInfo, task.taskInfo)
      )
    )
    .returning();
  return claimed ?? null;
}

export async function chargeClaimedImagePriority(task: any, now: number) {
  const info = readImageTaskInfo(task.taskInfo);
  if (!info.queue || task.costCredits > 0) return task;
  const result = await consume({
    userId: task.userId,
    credits: info.queue.creditCost,
    paidOnly: true,
    scene: 'ai_task',
    description: 'Priority image generation',
    metadata: JSON.stringify({ taskId: task.id }),
  });
  const { paidOptions, ...queueRest } = info.queue;
  if (!result.success) {
    const { claimedAt: _, ...queue } = info.queue;
    await db()
      .update(aiTask)
      .set({
        status: AITaskStatus.PENDING,
        taskInfo: JSON.stringify({ ...info, queue }),
      })
      .where(eq(aiTask.id, task.id));
    return null;
  }
  try {
    const [updated] = await db()
      .update(aiTask)
      .set({
        costCredits: info.queue.creditCost,
        // Paying restores the full-quality settings the user originally chose.
        ...(paidOptions !== undefined
          ? { options: JSON.stringify(paidOptions) }
          : {}),
        taskInfo: JSON.stringify({
          ...info,
          welcomeImageGeneration: false,
          creditId: result.consumedCredit.id,
          queue: { ...queueRest, lane: 'priority', readyAt: now },
        }),
      })
      .where(eq(aiTask.id, task.id))
      .returning();
    if (!updated) throw new Error('Image task not found');
    return updated;
  } catch (error) {
    await revoke(result.consumedCredit.id);
    throw error;
  }
}

export async function requestImagePriority(task: any) {
  const info = readImageTaskInfo(task.taskInfo);
  if (
    task.taskId ||
    !info.queue ||
    info.queue.claimedAt !== undefined ||
    task.status !== AITaskStatus.PENDING
  ) {
    return { alreadyStarted: true, requiresPayment: false };
  }
  const [requested] = await db()
    .update(aiTask)
    .set({
      taskInfo: JSON.stringify({
        ...info,
        queue: { ...info.queue, priorityRequested: true },
      }),
    })
    .where(
      and(
        eq(aiTask.id, task.id),
        eq(aiTask.taskInfo, task.taskInfo),
        eq(aiTask.status, AITaskStatus.PENDING),
        isNull(aiTask.taskId)
      )
    )
    .returning();
  if (!requested) return { alreadyStarted: true, requiresPayment: false };
  const balance = await getBalance(task.userId, { paidOnly: true });
  return {
    alreadyStarted: false,
    requiresPayment: balance < info.queue.creditCost,
  };
}

/**
 * Attach the provider-owned asynchronous task ID after a generation request
 * has been accepted. The database task ID remains the stable ID exposed to
 * the browser, while the provider ID is kept server-side for polling.
 */
export async function attachProviderTask(params: {
  taskId: string;
  providerTaskId: string;
  taskResult?: unknown;
}) {
  const updateData: { taskId: string; taskResult?: string } = {
    taskId: params.providerTaskId,
  };
  if (params.taskResult !== undefined) {
    updateData.taskResult = JSON.stringify(params.taskResult);
  }

  await db().update(aiTask).set(updateData).where(eq(aiTask.id, params.taskId));
}

/**
 * Update task status. Revokes credits on failure.
 */
export async function updateTask(params: {
  taskId: string;
  status: AITaskStatus;
  taskResult?: any;
}) {
  const { taskId, status, taskResult } = params;

  const [task] = await db()
    .select()
    .from(aiTask)
    .where(eq(aiTask.id, taskId))
    .limit(1);

  if (!task) throw new Error('Task not found');

  // Update task
  const updateData: any = { status };
  if (taskResult) {
    updateData.taskResult = JSON.stringify(taskResult);
  }

  await db().update(aiTask).set(updateData).where(eq(aiTask.id, taskId));

  // Revoke credits on failure
  if (status === AITaskStatus.FAILED && task.taskInfo) {
    try {
      const info = JSON.parse(task.taskInfo as string);
      if (info.creditId) {
        await revoke(info.creditId);
      }
    } catch {
      // Ignore parse errors
    }
  }
}

/**
 * Get tasks for a user.
 */
export async function getTasks(params: {
  userId: string;
  mediaType?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const { userId, mediaType, status, page = 1, limit = 20 } = params;

  return db()
    .select()
    .from(aiTask)
    .where(
      and(
        eq(aiTask.userId, userId),
        mediaType ? eq(aiTask.mediaType, mediaType) : undefined,
        status ? eq(aiTask.status, status) : undefined,
        isNull(aiTask.deletedAt)
      )
    )
    .orderBy(desc(aiTask.createdAt))
    .limit(limit)
    .offset((page - 1) * limit);
}

/**
 * Find task by ID.
 */
export async function findTask(taskId: string) {
  const [result] = await db()
    .select()
    .from(aiTask)
    .where(eq(aiTask.id, taskId))
    .limit(1);
  return result;
}
