import { and, desc, eq, isNull } from 'drizzle-orm';

import { AIMediaType } from '@/core/ai/types';
import { db } from '@/core/db';
import { aiTask } from '@/config/db/schema';
import { consume, getBalance, revoke } from '@/modules/credits/service';
import { getUuid } from '@/lib/hash';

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

  return db().transaction(async (tx: any) => {
    const effectiveCostCredits = costCredits ?? 0;
    // Check before inserting: D1 does not support interactive transactions,
    // so a rejected unpaid request must not leave a pending task behind.
    if (
      isImage &&
      (await getBalance(userId, { paidOnly: true, tx })) < effectiveCostCredits
    ) {
      throw new Error('Insufficient credits');
    }

    // 1. Insert task
    const taskData: any = {
      id: getUuid(),
      userId,
      mediaType,
      provider,
      model,
      prompt,
      options: options ? JSON.stringify(options) : null,
      status: AITaskStatus.PENDING,
      costCredits: effectiveCostCredits,
      taskInfo: null,
    };

    const [task] = await tx.insert(aiTask).values(taskData).returning();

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
        throw new Error('Insufficient credits');
      }

      // Store consumed credit ID for potential revocation
      if (result.consumedCredit) {
        await tx
          .update(aiTask)
          .set({
            taskInfo: JSON.stringify({ creditId: result.consumedCredit.id }),
          })
          .where(eq(aiTask.id, task.id));
      }
    }

    return task;
  });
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
