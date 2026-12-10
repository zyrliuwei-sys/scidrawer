import { AlertCircle, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';

import type { ImageQueueStatus } from '@/lib/image-generation-queue';
import { m } from '@/paraglide/messages.js';
import type { GenerationSessionCopy } from '@/components/generator/generation-session';
import { Button } from '@/components/ui/button';

export type QueueCopy = {
  standard: string;
  priority: string;
  waiting: string;
  starting: string;
  rendering: string;
  hint: string;
  upgrade: string;
  requested: string;
  charge: string;
};

/** Localized labels for the queue card, with the live countdown filled in. */
export function queueCopy(queue: ImageQueueStatus | undefined): QueueCopy {
  return {
    standard: m['generator.queue.standard'](),
    priority: m['generator.queue.priority'](),
    waiting: m['generator.queue.waiting']({
      seconds: queue?.remainingSeconds ?? 0,
    }),
    starting: m['generator.queue.starting'](),
    rendering: m['generator.queue.rendering'](),
    hint: m['generator.queue.hint'](),
    upgrade: m['generator.queue.upgrade'](),
    requested: m['generator.queue.payment_pending'](),
    charge: m['generator.queue.charge'](),
  };
}

/** The in-flight / failed generation slot at the bottom of the feed, directly
 *  above the composer — an animated placeholder illustration while running,
 *  retry panel when it fails. */
export function FeedProgressCard({
  status,
  progress,
  errorMessage,
  copy,
  onRetry,
  queue,
  queueCopy,
  onPriority,
  requestingPriority,
}: {
  status: 'submitting' | 'generating' | 'failed';
  progress: number;
  errorMessage?: string;
  copy: Pick<GenerationSessionCopy, 'imageUnavailable' | 'retry' | 'rendering'>;
  onRetry: () => void;
  queue?: ImageQueueStatus;
  queueCopy: QueueCopy;
  onPriority: () => void;
  requestingPriority: boolean;
}) {
  if (status === 'failed') {
    return (
      <div className="flex w-full max-w-[400px] flex-col gap-3 self-start rounded-2xl border border-red-200 bg-red-50/70 p-4">
        <div className="flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 break-words">
            {errorMessage ?? copy.imageUnavailable}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetry}
          className="w-fit rounded-full"
        >
          <RefreshCw className="size-3.5" />
          {copy.retry}
        </Button>
      </div>
    );
  }

  const safeProgress = Math.max(0, Math.min(100, Math.round(progress)));

  if (queue && queue.stage !== 'rendering') {
    return (
      <div className="w-full max-w-md self-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-semibold text-slate-900">
            {queue.lane === 'standard'
              ? queueCopy.standard
              : queueCopy.priority}
          </span>
          <LoaderCircle className="size-4 animate-spin text-slate-500" />
        </div>
        <p className="mt-3 text-lg font-medium text-slate-900 tabular-nums">
          {queue.stage === 'waiting' ? queueCopy.waiting : queueCopy.starting}
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {queueCopy.hint}
        </p>
        {queue.canUpgrade && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            {queue.priorityRequested && (
              <p className="mb-3 text-sm text-slate-600">
                {queueCopy.requested}
              </p>
            )}
            <Button
              type="button"
              className="w-full"
              disabled={requestingPriority}
              onClick={onPriority}
            >
              {requestingPriority ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              {queueCopy.upgrade}
            </Button>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {queueCopy.charge}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-[320px] flex-col self-start rounded-2xl border border-slate-200 bg-white p-2.5 shadow-[0_2px_12px_rgba(30,41,47,0.06)]">
      {queue && (
        <p className="px-2 pb-2 text-xs font-medium text-slate-600">
          {queue.lane === 'priority' ? queueCopy.priority : queueCopy.standard}{' '}
          · {queueCopy.rendering}
        </p>
      )}
      <div
        role="progressbar"
        aria-label={copy.rendering}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safeProgress}
        className="w-full overflow-hidden rounded-xl border border-slate-100"
      >
        <img
          src="/imgs/generating.svg"
          alt=""
          draggable={false}
          className="block h-[180px] w-full object-cover select-none"
        />
      </div>
    </div>
  );
}
