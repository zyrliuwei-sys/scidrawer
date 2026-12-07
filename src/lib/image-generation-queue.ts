export const STANDARD_IMAGE_WAIT_MS = 180_000;
export const IMAGE_SUBMISSION_TIMEOUT_MS = 120_000;

export type ImageQueueInfo = {
  lane: 'standard' | 'priority';
  queuedAt: number;
  readyAt: number;
  creditCost: number;
  priorityRequested?: boolean;
  claimedAt?: number;
  /** Settings the user asked for; the free image renders with cheaper ones until priority is paid. */
  paidOptions?: unknown;
};

export type ImageQueueStatus = {
  lane: 'standard' | 'priority';
  stage: 'waiting' | 'starting' | 'rendering';
  remainingSeconds: number;
  canUpgrade: boolean;
  priorityRequested: boolean;
};

export function readImageTaskInfo(value: unknown): {
  creditId?: string;
  welcomeImageGeneration?: boolean;
  queue?: ImageQueueInfo;
} {
  try {
    const info = typeof value === 'string' ? JSON.parse(value) : value;
    return info && typeof info === 'object' ? info : {};
  } catch {
    return {};
  }
}

export function imageQueueStatus(
  value: unknown,
  now = Date.now(),
  rendering = false
): ImageQueueStatus | undefined {
  const queue = readImageTaskInfo(value).queue;
  if (!queue) return undefined;
  return {
    lane: queue.lane,
    stage: rendering
      ? 'rendering'
      : queue.claimedAt === undefined
        ? 'waiting'
        : 'starting',
    remainingSeconds: rendering
      ? 0
      : Math.max(0, Math.ceil((queue.readyAt - now) / 1000)),
    canUpgrade:
      !rendering && queue.lane === 'standard' && queue.claimedAt === undefined,
    priorityRequested: queue.priorityRequested === true,
  };
}
