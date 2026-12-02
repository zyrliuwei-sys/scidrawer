import type { EvolinkProvider } from '@/core/ai/evolink';
import { AIMediaType } from '@/core/ai/types';
import {
  AITaskStatus,
  attachProviderTask,
  chargeClaimedImagePriority,
  claimQueuedImageTask,
  findTask,
  updateTask,
} from '@/modules/ai-tasks/service';
import { getBalance } from '@/modules/credits/service';
import {
  IMAGE_SUBMISSION_TIMEOUT_MS,
  readImageTaskInfo,
} from '@/lib/image-generation-queue';
import { imageQueue } from '@/lib/queue';

/** Dispatch only once, after the persisted deadline or an authorized upgrade. */
export async function dispatchQueuedImageTask(
  task: any,
  createProvider: () => Promise<Pick<EvolinkProvider, 'generate'>>,
  now = Date.now()
) {
  if (
    !task ||
    task.taskId ||
    ![AITaskStatus.PENDING, AITaskStatus.PROCESSING].includes(task.status)
  )
    return task;
  const info = readImageTaskInfo(task.taskInfo);
  const queue = info.queue;
  if (!queue) return task;
  if (queue.claimedAt !== undefined) {
    if (now - queue.claimedAt > IMAGE_SUBMISSION_TIMEOUT_MS) {
      await updateTask({
        taskId: task.id,
        status: AITaskStatus.FAILED,
        taskResult: { error: 'Image submission timed out. Please try again.' },
      });
      return findTask(task.id);
    }
    return task;
  }
  const upgrade =
    queue.lane === 'standard' &&
    queue.priorityRequested === true &&
    now < queue.readyAt &&
    (await getBalance(task.userId, { paidOnly: true })) >= queue.creditCost;
  if (now < queue.readyAt && !upgrade) return task;
  let claimed = await claimQueuedImageTask(task, now);
  if (!claimed) return findTask(task.id);
  try {
    if (upgrade) {
      claimed = await chargeClaimedImagePriority(claimed, now);
      if (!claimed) return findTask(task.id);
    }
    const provider = await createProvider();
    const result = await imageQueue.enqueue(() =>
      provider.generate({
        params: {
          mediaType: AIMediaType.IMAGE,
          model: claimed.model,
          prompt: claimed.prompt,
          options: claimed.options ? JSON.parse(claimed.options) : undefined,
          async: true,
        },
      })
    );
    await attachProviderTask({
      taskId: task.id,
      providerTaskId: result.taskId,
      taskResult: result.taskResult,
    });
  } catch (error) {
    await updateTask({
      taskId: task.id,
      status: AITaskStatus.FAILED,
      taskResult: {
        error:
          error instanceof Error ? error.message : 'Image generation failed',
      },
    });
  }
  return findTask(task.id);
}
