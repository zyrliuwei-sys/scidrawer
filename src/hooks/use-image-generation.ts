import { useEffect, useReducer, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  generateReducer,
  GENERATION_TIMEOUT_MS,
  initialState,
} from '@/routes/generate/-state';
import { toast } from 'sonner';

import { useSession } from '@/core/auth/client';
import { useRouter } from '@/core/i18n/navigation';
import { apiGet, apiPost } from '@/lib/api-client';
import {
  figureEvent,
  readOrigin,
  type FigureOrigin,
} from '@/lib/figure-events';
import { getUuid } from '@/lib/hash';
import {
  calculateImageCreditCost,
  resolveImageBillingResolution,
} from '@/lib/image-credit-cost';
import type { ImageQueueStatus } from '@/lib/image-generation-queue';
import { m } from '@/paraglide/messages.js';
import type { PreviewImage } from '@/components/image-preview-panel';

// ------------------------------------------------------------------
// Shared image-generation engine used by /generate and the homepage.
// Owns submission, credit checks, polling, the free-queue status and
// resuming an in-flight task after a reload or a page switch.
// ------------------------------------------------------------------

export const IMAGE_SIZES = [
  'auto',
  '1:1',
  '4:3',
  '3:4',
  '16:9',
  '9:16',
] as const;
export const RESOLUTIONS = ['1K', '2K', '4K'] as const;
export const QUALITIES = ['low', 'medium', 'high'] as const;
export const MODELS = [{ id: 'gpt-image-2', name: 'GPT Image 2' }] as const;

export type ImageSize = (typeof IMAGE_SIZES)[number];
export type ImageResolution = (typeof RESOLUTIONS)[number];
export type ImageQuality = (typeof QUALITIES)[number];
export type ImageModelName = (typeof MODELS)[number]['name'];

export type ReferenceImage = {
  id: string;
  name: string;
  url: string;
};

export type GeneratedImage = PreviewImage & {
  createdAt: number;
  prompt: string;
  aspect: ImageSize;
  model: ImageModelName;
  referenceCount: number;
};

export type GenerationInput = {
  origin?: FigureOrigin;
  prompt: string;
  aspect: ImageSize;
  resolution: ImageResolution;
  quality: ImageQuality;
  model: ImageModelName;
  references: ReferenceImage[];
};

export type ActiveGenerationSession = GenerationInput & {
  taskId: string;
  startedAt: number;
  progress: number;
  estimatedTime: number | null;
  queue?: ImageQueueStatus;
};

type EvoLinkImageResult =
  | string
  | {
      url?: unknown;
      image_url?: unknown;
      imageUrl?: unknown;
    };

type GenerationTaskResponse = {
  id: string;
  queue?: ImageQueueStatus;
  status:
    | 'pending'
    | 'processing'
    | 'completed'
    | 'failed'
    | 'canceled'
    | 'cancelled'
    // Compatibility with task rows created before the EvoLink response shape
    // was passed through to the browser.
    | 'success';
  taskStatus?: 'pending' | 'processing' | 'success' | 'failed' | 'canceled';
  progress: number;
  estimatedTime: number | null;
  /** Empty while EvoLink is rendering; populated only when the task succeeds. */
  results?: EvoLinkImageResult[];
  error?: string;
};

const TASK_POLL_INTERVAL_MS = 1_200;
const GENERATION_RETRY_DELAY_MS = 2_000;
const ACTIVE_GENERATION_STORAGE_KEY = 'scidrawer.active-image-generation.v1';
const GUEST_PROMPT_STORAGE_KEY = 'scidrawer.guest-image-prompt.v1';
const GUEST_AUTO_GENERATE_STORAGE_KEY =
  'scidrawer.guest-auto-image-generation.v1';

async function pollTask(
  taskId: string,
  signal: AbortSignal,
  onUpdate: (task: GenerationTaskResponse) => void,
  startedAt = Date.now()
) {
  while (!signal.aborted) {
    const response = await retryRequest(() =>
      apiGet<GenerationTaskResponse>(
        `/api/ai/images/${encodeURIComponent(taskId)}`,
        { signal }
      )
    );
    // EvoLink's task endpoint legitimately returns `results: []` while a
    // request is processing. Normalize its completed shapes before updating
    // the UI, and only mark the session done once an actual image URL exists.
    const task: GenerationTaskResponse = {
      ...response,
      results: extractEvolinkImageUrls(response.results),
    };
    onUpdate(task);

    if (isSuccessfulTask(task)) {
      if ((task.results?.length ?? 0) > 0) return;
      // A terminal response without a URL can occur briefly while the
      // provider writes its output. Keep polling instead of replacing the
      // successful task with an erroneous empty preview.
      if (Date.now() - startedAt >= GENERATION_TIMEOUT_MS) {
        throw new Error('EvoLink completed without returning an image URL');
      }
      await waitForNextPoll(TASK_POLL_INTERVAL_MS, signal);
      continue;
    }
    if (isFailedTask(task)) {
      throw new Error(task.error || 'EvoLink image generation failed');
    }
    if (Date.now() - startedAt >= GENERATION_TIMEOUT_MS) {
      throw new Error(
        'Image generation timed out. Please check your task history and retry.'
      );
    }
    // Polling does not change provider render time, but keeping this short
    // avoids leaving a finished result hidden behind an extra 2–3 second wait.
    await waitForNextPoll(TASK_POLL_INTERVAL_MS, signal);
  }
}

function extractEvolinkImageUrls(
  results: EvoLinkImageResult[] | undefined
): string[] {
  if (!Array.isArray(results)) return [];

  return results.flatMap((result) => {
    const value =
      typeof result === 'string'
        ? result
        : (result?.url ?? result?.image_url ?? result?.imageUrl);
    return typeof value === 'string' && /^https?:\/\//i.test(value.trim())
      ? [value.trim()]
      : [];
  });
}

function isSuccessfulTask(task: GenerationTaskResponse) {
  return (
    task.status === 'completed' ||
    task.status === 'success' ||
    task.taskStatus === 'success'
  );
}

function isFailedTask(task: GenerationTaskResponse) {
  return (
    task.status === 'failed' ||
    task.status === 'canceled' ||
    task.status === 'cancelled' ||
    task.taskStatus === 'failed' ||
    task.taskStatus === 'canceled'
  );
}

/**
 * Run a request up to twice with a fixed delay between attempts. Surfaces the
 * last error if both attempts fail. Used to ride out a single transient
 * upstream blip without making the user retry manually.
 */
async function retryRequest<T>(run: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      // A missing balance is a deterministic billing result, not a transient
      // generation failure. Surface the purchase dialog immediately — never
      // retry the doomed request.
      if (isInsufficientCreditsError(error)) break;
      if (attempt === 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, GENERATION_RETRY_DELAY_MS)
        );
      }
    }
  }
  throw lastError;
}

function isInsufficientCreditsError(error: unknown) {
  return (
    error instanceof Error &&
    error.message.toLowerCase().includes('insufficient credits')
  );
}

function isReferenceImage(value: unknown): value is ReferenceImage {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ReferenceImage>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.url === 'string' &&
    /^https?:\/\//i.test(candidate.url)
  );
}

function readActiveGenerationSession(): ActiveGenerationSession | null {
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(ACTIVE_GENERATION_STORAGE_KEY) ?? ''
    ) as Partial<ActiveGenerationSession>;
    if (
      !parsed ||
      typeof parsed.taskId !== 'string' ||
      typeof parsed.prompt !== 'string' ||
      typeof parsed.startedAt !== 'number' ||
      !IMAGE_SIZES.includes(parsed.aspect as ImageSize) ||
      !RESOLUTIONS.includes(parsed.resolution as ImageResolution) ||
      !QUALITIES.includes(parsed.quality as ImageQuality) ||
      !MODELS.some((candidate) => candidate.name === parsed.model)
    ) {
      return null;
    }
    return {
      taskId: parsed.taskId,
      origin: readOrigin(parsed.origin),
      prompt: parsed.prompt,
      aspect: parsed.aspect as ImageSize,
      resolution: parsed.resolution as ImageResolution,
      quality: parsed.quality as ImageQuality,
      model: parsed.model as ImageModelName,
      references: Array.isArray(parsed.references)
        ? parsed.references.filter(isReferenceImage)
        : [],
      startedAt: parsed.startedAt,
      progress:
        typeof parsed.progress === 'number'
          ? Math.max(0, Math.min(100, parsed.progress))
          : 0,
      estimatedTime:
        typeof parsed.estimatedTime === 'number' ? parsed.estimatedTime : null,
      queue:
        parsed.queue && ['standard', 'priority'].includes(parsed.queue.lane)
          ? parsed.queue
          : undefined,
    };
  } catch {
    return null;
  }
}

function persistActiveGenerationSession(session: ActiveGenerationSession) {
  try {
    window.sessionStorage.setItem(
      ACTIVE_GENERATION_STORAGE_KEY,
      JSON.stringify(session)
    );
  } catch {
    // Resuming after a reload is a convenience; generation still works.
  }
}

export function clearActiveGenerationSession() {
  try {
    window.sessionStorage.removeItem(ACTIVE_GENERATION_STORAGE_KEY);
  } catch {
    // See persistActiveGenerationSession.
  }
}

export function persistGuestPrompt(prompt: string) {
  try {
    window.sessionStorage.setItem(GUEST_PROMPT_STORAGE_KEY, prompt);
  } catch {
    // Private browsing can disallow sessionStorage. The sign-in flow itself
    // should still work when preserving the draft is unavailable.
  }
}

export function persistGuestAutoGeneration() {
  try {
    window.sessionStorage.setItem(GUEST_AUTO_GENERATE_STORAGE_KEY, '1');
  } catch {
    // The saved prompt remains available even when private browsing blocks
    // session storage, so the user can still submit it manually after login.
  }
}

export function takeGuestPrompt() {
  try {
    const prompt = window.sessionStorage.getItem(GUEST_PROMPT_STORAGE_KEY);
    window.sessionStorage.removeItem(GUEST_PROMPT_STORAGE_KEY);
    return prompt?.trim() ? prompt : null;
  } catch {
    return null;
  }
}

export function takeGuestAutoGeneration() {
  try {
    const shouldGenerate =
      window.sessionStorage.getItem(GUEST_AUTO_GENERATE_STORAGE_KEY) === '1';
    window.sessionStorage.removeItem(GUEST_AUTO_GENERATE_STORAGE_KEY);
    return shouldGenerate;
  } catch {
    return false;
  }
}

const GENERATION_DRAFT_STORAGE_KEY = 'scidrawer.generation-draft.v1';

/** Composer settings handed from another page (the homepage) to /generate. */
export type GenerationDraft = Omit<GenerationInput, 'model'> & {
  /** Start generating as soon as /generate loads for a signed-in user. */
  autoGenerate: boolean;
};

export function persistGenerationDraft(draft: GenerationDraft) {
  try {
    window.sessionStorage.setItem(
      GENERATION_DRAFT_STORAGE_KEY,
      JSON.stringify(draft)
    );
    return true;
  } catch {
    return false;
  }
}

export function useTransferImageDraft() {
  const router = useRouter();
  return (draft: GenerationDraft) => {
    if (!persistGenerationDraft(draft)) {
      toast.error(m['fig.blocked']());
      return;
    }
    router.push('/generate');
  };
}

export function takeGenerationDraft(signedIn: boolean): GenerationDraft | null {
  try {
    const raw = window.sessionStorage.getItem(GENERATION_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GenerationDraft>;
    if (!signedIn && parsed.autoGenerate) return null;
    window.sessionStorage.removeItem(GENERATION_DRAFT_STORAGE_KEY);
    if (
      typeof parsed.prompt !== 'string' ||
      !parsed.prompt.trim() ||
      !IMAGE_SIZES.includes(parsed.aspect as ImageSize) ||
      !RESOLUTIONS.includes(parsed.resolution as ImageResolution) ||
      !QUALITIES.includes(parsed.quality as ImageQuality)
    ) {
      return null;
    }
    return {
      origin: readOrigin(parsed.origin),
      prompt: parsed.prompt,
      aspect: parsed.aspect as ImageSize,
      resolution: parsed.resolution as ImageResolution,
      quality: parsed.quality as ImageQuality,
      references: Array.isArray(parsed.references)
        ? parsed.references.filter(isReferenceImage)
        : [],
      autoGenerate: parsed.autoGenerate === true,
    };
  } catch {
    return null;
  }
}

function waitForNextPoll(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, milliseconds);
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        reject(new DOMException('Polling aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

export function fileNameFromUrl(url: string) {
  try {
    const name = new URL(url).pathname.split('/').pop();
    return name || `evolink-${getUuid()}.png`;
  } catch {
    return `evolink-${getUuid()}.png`;
  }
}

export function taskPreviewUrls(id: string, version?: string | number) {
  const match = /^(.*):(\d+)$/.exec(id);
  if (!match) return null;
  const base = `/api/ai/images/${encodeURIComponent(match[1])}/preview/${match[2]}`;
  const versionQuery = version
    ? `preview_version=${encodeURIComponent(String(version))}`
    : '';
  const previewUrl = versionQuery ? `${base}?${versionQuery}` : base;
  return {
    previewUrl,
    downloadUrl: `${base}?download=1${versionQuery ? `&${versionQuery}` : ''}`,
  };
}

export type UseImageGenerationOptions = {
  /** A finished image is ready (fresh submit or resumed task). */
  onComplete?: (image: GeneratedImage) => void;
  /** An in-flight task was restored from session storage on mount. */
  onResume?: (session: ActiveGenerationSession) => void;
  /** A guest tried to generate; the caller opens its sign-in dialog. */
  onNeedSignIn: (prompt: string) => void;
  /** Paid credits are required; the caller opens its paywall. */
  onNeedPayment: () => void;
};

export function useImageAccess(userId?: string) {
  return useQuery({
    queryKey: ['ai-image-paywall-status', userId],
    queryFn: () =>
      apiGet<{
        balance: number;
        welcomeAvailable: boolean;
        paywallDue: boolean;
      }>('/api/ai/images/welcome-status'),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
}

export function useImageGeneration(options: UseImageGenerationOptions) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  // Callers pass fresh closures every render; read them through a ref so the
  // long-lived polling loop always calls the latest one.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [genState, dispatchGen] = useReducer(generateReducer, initialState);
  const [queueStatus, setQueueStatus] = useState<
    ImageQueueStatus | undefined
  >();
  const [isGenerating, setIsGenerating] = useState(false);
  // Prompt of the in-flight generation, shown while the figure renders.
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [isCheckingCredits, setIsCheckingCredits] = useState(false);
  const checkingCreditsRef = useRef(false);
  const pollingAbortRef = useRef<AbortController | null>(null);

  // Recheck paid credits before each submission so purchases take effect
  // without reloading and the selected render's full cost is covered.
  const paywallStatusQuery = useImageAccess(session?.user.id);

  const priorityMutation = useMutation({
    mutationFn: (id: string) =>
      apiPost<{ alreadyStarted: boolean; requiresPayment: boolean }>(
        `/api/ai/images/${encodeURIComponent(id)}/priority`,
        {}
      ),
    onSuccess: (result) => {
      if (result.requiresPayment) optionsRef.current.onNeedPayment();
      else if (result.alreadyStarted)
        toast.message(m['generator.queue.already_started']());
      else toast.success(m['generator.queue.priority_requested']());
      queryClient.invalidateQueries({ queryKey: ['ai-image-paywall-status'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const completeTask = (
    taskId: string,
    currentTask: GenerationTaskResponse,
    input: Pick<GenerationInput, 'prompt' | 'aspect' | 'model' | 'references'>
  ) => {
    const source = extractEvolinkImageUrls(currentTask.results)[0];
    if (!source) {
      throw new Error('EvoLink completed without returning an image');
    }
    setPendingPrompt(null);
    const createdAt = Date.now();
    const preview = taskPreviewUrls(`${taskId}:0`, createdAt);
    const image: GeneratedImage = {
      id: `${taskId}:0`,
      src: preview?.previewUrl ?? source,
      sourceUrl: source,
      downloadUrl: preview?.downloadUrl,
      name: fileNameFromUrl(source),
      createdAt,
      prompt: input.prompt,
      aspect: input.aspect,
      model: input.model,
      referenceCount: input.references.length,
    };
    queryClient.invalidateQueries({ queryKey: ['ai-image-history'] });
    queryClient.invalidateQueries({ queryKey: ['ai-image-paywall-status'] });
    clearActiveGenerationSession();
    dispatchGen({ type: 'succeed', image });
    optionsRef.current.onComplete?.(image);
    toast.success('Image generated');
  };

  const track = (activeSession: ActiveGenerationSession, signal: AbortSignal) =>
    pollTask(
      activeSession.taskId,
      signal,
      (currentTask) => {
        const nextSession: ActiveGenerationSession = {
          ...activeSession,
          progress: currentTask.progress,
          estimatedTime: currentTask.estimatedTime,
          queue: currentTask.queue,
        };
        setQueueStatus(currentTask.queue);
        persistActiveGenerationSession(nextSession);
        dispatchGen({
          type: 'task-progress',
          progress: currentTask.progress,
          estimatedTime: currentTask.estimatedTime,
        });
        if (isFailedTask(currentTask))
          figureEvent('generation_fail', activeSession.origin);
        if (
          isSuccessfulTask(currentTask) &&
          extractEvolinkImageUrls(currentTask.results).length > 0
        ) {
          completeTask(activeSession.taskId, currentTask, nextSession);
          figureEvent('generation_success', activeSession.origin);
        }
      },
      activeSession.startedAt
    );

  // Tick the timer once per second while generating — used by the
  // progress display for the elapsed-time + countdown.
  useEffect(() => {
    if (genState.status !== 'generating') return;
    const id = window.setInterval(
      () => dispatchGen({ type: 'tick', now: Date.now() }),
      1000
    );
    return () => window.clearInterval(id);
  }, [genState.status]);

  useEffect(
    () => () => {
      pollingAbortRef.current?.abort();
    },
    []
  );

  // Resume a task started earlier in this tab (reload, or switching between
  // the homepage and /generate).
  useEffect(() => {
    const activeSession = readActiveGenerationSession();
    if (!activeSession) return;

    if (Date.now() - activeSession.startedAt >= GENERATION_TIMEOUT_MS) {
      clearActiveGenerationSession();
      toast.error('Your previous generation timed out. Please generate again.');
      return;
    }

    optionsRef.current.onResume?.(activeSession);
    setIsGenerating(true);
    setPendingPrompt(activeSession.prompt);
    setQueueStatus(activeSession.queue);
    dispatchGen({
      type: 'resume',
      jobId: activeSession.taskId,
      startedAt: activeSession.startedAt,
      progress: activeSession.progress,
      estimatedTime: activeSession.estimatedTime,
    });

    const controller = new AbortController();
    pollingAbortRef.current = controller;
    toast.message('Resumed your in-progress generation');
    void track(activeSession, controller.signal)
      .catch((error) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : 'Image generation failed';
        // A failed terminal task cannot become healthy by refreshing the page.
        // Remove it so the next page load starts with a usable generator.
        clearActiveGenerationSession();
        setPendingPrompt(null);
        dispatchGen({
          type: 'fail',
          error: { kind: 'network', message, retryable: true },
        });
        toast.error(message);
      })
      .finally(() => {
        if (pollingAbortRef.current === controller) {
          pollingAbortRef.current = null;
        }
        if (!controller.signal.aborted) setIsGenerating(false);
      });
    // Runs once on mount; `track` reads callbacks through refs.
  }, []);

  const submit = async (input: GenerationInput) => {
    const submittedPrompt = input.prompt.trim();
    if (
      submittedPrompt.length < 3 ||
      isGenerating ||
      checkingCreditsRef.current
    ) {
      return;
    }
    if (!session?.user) {
      persistGuestPrompt(submittedPrompt);
      optionsRef.current.onNeedSignIn(submittedPrompt);
      return;
    }

    checkingCreditsRef.current = true;
    setIsCheckingCredits(true);
    try {
      const billing = await paywallStatusQuery.refetch();
      if (billing.error) throw billing.error;
      const requiredCredits = calculateImageCreditCost({
        resolution: resolveImageBillingResolution({
          size: input.aspect,
          resolution: input.resolution,
        }),
        quality: input.quality,
        referenceCount: input.references.length,
      });
      if (
        !billing.data ||
        (!billing.data.welcomeAvailable &&
          billing.data.balance < requiredCredits)
      ) {
        optionsRef.current.onNeedPayment();
        return;
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to check credits'
      );
      return;
    } finally {
      checkingCreditsRef.current = false;
      setIsCheckingCredits(false);
    }

    // Capture the submitted configuration so edits made during generation do
    // not alter the result record.
    const submitted: GenerationInput = { ...input, prompt: submittedPrompt };
    const controller = new AbortController();
    pollingAbortRef.current?.abort();
    pollingAbortRef.current = controller;

    setIsGenerating(true);
    setQueueStatus(undefined);
    setPendingPrompt(submittedPrompt);
    dispatchGen({ type: 'submit' });

    try {
      // A lost response does not mean the paid job was never created.
      // Retry polling only, never replay a billable POST.
      const task = await apiPost<GenerationTaskResponse>('/api/ai/images', {
        model: 'gpt-image-2',
        prompt: submittedPrompt,
        size: submitted.aspect,
        resolution: submitted.resolution,
        quality: submitted.quality,
        n: 1,
        image_urls: submitted.references.map((image) => image.url),
      });
      figureEvent('generation_start', submitted.origin);
      const activeSession: ActiveGenerationSession = {
        ...submitted,
        taskId: task.id,
        startedAt: Date.now(),
        progress: task.progress,
        estimatedTime: task.estimatedTime,
        queue: task.queue,
      };
      setQueueStatus(task.queue);
      persistActiveGenerationSession(activeSession);
      dispatchGen({
        type: 'task-created',
        jobId: task.id,
        progress: task.progress,
        estimatedTime: task.estimatedTime,
        startedAt: activeSession.startedAt,
      });
      await track(activeSession, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (isInsufficientCreditsError(error)) {
        queryClient.invalidateQueries({
          queryKey: ['ai-image-paywall-status'],
        });
        clearActiveGenerationSession();
        // The state is still 'submitting' here, and 'reset' only clears
        // 'succeeded'/'failed' — 'cancel' is the action that returns a
        // submit-in-flight back to idle, so no progress card is left behind.
        dispatchGen({ type: 'cancel' });
        setPendingPrompt(null);
        optionsRef.current.onNeedPayment();
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Image generation failed';
      clearActiveGenerationSession();
      setPendingPrompt(null);
      dispatchGen({
        type: 'fail',
        error: { kind: 'network', message, retryable: true },
      });
      toast.error(message);
    } finally {
      if (pollingAbortRef.current === controller) {
        pollingAbortRef.current = null;
      }
      if (!controller.signal.aborted) setIsGenerating(false);
    }
  };

  /** Clear a finished/failed run and submit `input` again. */
  const restart = (input: GenerationInput) => {
    clearActiveGenerationSession();
    dispatchGen({ type: 'reset' });
    void submit(input);
  };

  const requestPriority = () => {
    if (genState.status === 'generating')
      priorityMutation.mutate(genState.jobId);
  };

  return {
    signedIn: Boolean(session?.user),
    genState,
    dispatchGen,
    queueStatus,
    isGenerating,
    isCheckingCredits,
    pendingPrompt,
    isRunning:
      genState.status === 'submitting' || genState.status === 'generating',
    submit,
    restart,
    requestPriority,
    isRequestingPriority: priorityMutation.isPending,
  };
}
