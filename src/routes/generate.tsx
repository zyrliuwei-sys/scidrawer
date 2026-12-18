import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  ArrowDown,
  Box,
  Check,
  ChevronDown,
  Download,
  History,
  Image as ImageIcon,
  ImageOff,
  LoaderCircle,
  Pencil,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { useSession } from '@/core/auth/client';
import { useRouter } from '@/core/i18n/navigation';
import { getSiteUrl } from '@/config';
import { apiGet } from '@/lib/api-client';
import { figureEvent, type FigureOrigin } from '@/lib/figure-events';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import {
  getLocale,
  locales,
  localizeHref,
  localizeUrl,
} from '@/paraglide/runtime.js';
import {
  fileNameFromUrl,
  IMAGE_SIZES,
  MODELS,
  persistGenerationDraft,
  QUALITIES,
  RESOLUTIONS,
  takeGenerationDraft,
  takeGuestAutoGeneration,
  takeGuestPrompt,
  taskPreviewUrls,
  useImageGeneration,
  type GeneratedImage,
  type ImageModelName,
  type ImageQuality,
  type ImageResolution,
  type ImageSize,
} from '@/hooks/use-image-generation';
import { useImagePreview } from '@/hooks/use-image-preview';
import { useReferenceImages } from '@/hooks/use-reference-images';
import { FigpadWorkspaceSidebar } from '@/components/generator/figpad-workspace-sidebar';
import { FlowchartWorkspace } from '@/components/generator/flowchart-workspace';
import { GenerationGateDialogs } from '@/components/generator/generation-gate-dialogs';
import {
  FeedProgressCard,
  queueCopy,
} from '@/components/generator/generation-queue-card';
import type { GenerationSessionCopy } from '@/components/generator/generation-session';
import { PlotWorkspace } from '@/components/generator/plot-workspace';
import { ReferenceImagePreview } from '@/components/generator/reference-image-preview';
import { SvgConverterWorkspace } from '@/components/generator/svg-converter-workspace';
import { SvgEditorWorkspace } from '@/components/generator/svg-editor-workspace';
import {
  WorkspaceModeTabs,
  type GeneratorWorkspaceMode,
} from '@/components/generator/workspace-mode-tabs';
import {
  ImagePreviewPanel,
  type ImageHistoryCopy,
} from '@/components/image-preview-panel';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';

const HISTORY_PAGE_SIZE = 24;

type ParameterMenu = 'aspect' | 'resolution' | 'quality' | 'model';

type GenerationExample = {
  id: string;
  title: string;
  image: string;
  prompt: string;
  aspect: (typeof IMAGE_SIZES)[number];
};

// These are complete, production-ready prompt starting points. Keeping the
// source image and prompt together makes the example gallery useful rather
// than a purely decorative showcase.
const GENERATION_EXAMPLES: GenerationExample[] = [
  {
    id: 'cellular-architecture',
    title: 'Cellular architecture',
    image: '/imgs/generated/cellular-architecture.png',
    aspect: '16:9',
    prompt:
      'Create a publication-ready cross-section of a eukaryotic cell with clearly labeled nucleus, nucleolus, mitochondria with cristae, rough and smooth endoplasmic reticulum, Golgi apparatus, lysosomes, ribosomes, cytoskeleton, and cell membrane. Use a clean BioRender-style scientific illustration, thin leader lines, muted pastel colors, white background, balanced infographic layout, and crisp academic typography.',
  },
  {
    id: 'signaling-cascade',
    title: 'Signal transduction',
    image: '/imgs/generated/signaling-cascade.png',
    aspect: '16:9',
    prompt:
      'Illustrate a cellular signal transduction pathway from ligand binding at a membrane receptor through cytoplasmic kinase signaling to transcription-factor activation in the nucleus. Show directional arrows, phosphorylation steps, feedback inhibition, and concise labels. Use a polished scientific infographic style with subtle pastel colors, thin dark outlines, white background, and manuscript-ready spacing.',
  },
  {
    id: 'rna-delivery',
    title: 'RNA therapeutic delivery',
    image: '/imgs/generated/rna-therapeutic-delivery.png',
    aspect: '16:9',
    prompt:
      'Create a three-panel graphical abstract explaining RNA therapeutic delivery: lipid nanoparticle formulation, intravenous administration and tissue targeting, then cellular uptake, endosomal escape, and protein expression. Include clean arrows, labeled compartments, an elegant clinical color palette, white background, and precise publication-ready scientific illustration styling.',
  },
];

// The starter-prompt gallery is temporarily hidden. Flip to true to restore
// the Examples section in the empty workspace.
const SHOW_GENERATION_EXAMPLES = false;

const HISTORY_PANEL_COPY: ImageHistoryCopy = {
  imageCounter: (current, total) => `${current} of ${total}`,
  imageTotal: (total) => `${total} images`,
  download: 'Download image',
  close: 'Close history',
  gallery: 'All images',
  preview: 'Back to preview',
  clear: 'Clear images',
  today: 'Today',
  yesterday: 'Yesterday',
  earlier: 'Earlier',
  untitled: 'Untitled scientific figure',
  noMatches: 'No matching images',
  loadMore: 'Load more',
  loadingMore: 'Loading',
  generated: 'Generated image',
  loading: 'Loading image preview…',
  unavailable: 'Image preview unavailable',
  dateLocale: 'en-US',
};

const SESSION_COPY: GenerationSessionCopy = {
  title: 'Image Generate',
  preparing: 'Preparing generation',
  rendering: 'Rendering figure',
  complete: 'Figure ready',
  failed: 'Generation timed out. Try again.',
  prompt: 'Prompt',
  image: 'Image',
  generatingOne: 'Generating one image',
  elapsed: 'Elapsed time',
  close: 'Back to editing',
  retry: 'Try again',
  regenerate: 'Regenerate',
  download: 'Download image',
  useAsReference: 'Use as reference',
  copyPrompt: 'Copy prompt',
  imageUnavailable: 'Generation timed out. Try again.',
  imageUnavailableHint:
    'The task is saved in your history. Please try again later.',
  renderingHint:
    'Your image is rendering in the background and will appear automatically.',
};

type GenerationHistoryResponse = {
  items: Array<{
    id: string;
    src: string;
    prompt: string;
    createdAt: string;
    aspect: string;
    model: string;
    referenceCount: number;
  }>;
  hasMore: boolean;
  nextPage: number | null;
};

function asGeneratedImage(
  item: GenerationHistoryResponse['items'][number]
): GeneratedImage {
  const aspect = IMAGE_SIZES.includes(
    item.aspect as (typeof IMAGE_SIZES)[number]
  )
    ? (item.aspect as (typeof IMAGE_SIZES)[number])
    : 'auto';
  const createdAt = new Date(item.createdAt).getTime();
  const preview = taskPreviewUrls(item.id, item.createdAt);
  const model = MODELS.some((candidate) => candidate.name === item.model)
    ? (item.model as (typeof MODELS)[number]['name'])
    : MODELS[0].name;

  return {
    id: item.id,
    src: preview?.previewUrl ?? item.src,
    sourceUrl: item.src,
    downloadUrl: preview?.downloadUrl,
    name: fileNameFromUrl(item.src),
    prompt: item.prompt,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    aspect,
    model,
    referenceCount: item.referenceCount,
  };
}

function mergeImages(
  recentImages: GeneratedImage[],
  historyImages: GeneratedImage[]
) {
  const seen = new Set<string>();
  return [...recentImages, ...historyImages].filter((image) => {
    // A task/image index is the stable history identity. URLs can differ
    // between the immediate provider response and the later private-storage
    // copy, so deduplicating by URL could show the same result twice.
    if (seen.has(image.id)) return false;
    seen.add(image.id);
    return true;
  });
}

/** One generated figure in the chat-style feed: the image plus its quiet
 *  action row (download / reference / regenerate). */
function FeedImageCard({
  image,
  copy,
  onUseAsReference,
  onRegenerate,
  onPreview,
}: {
  image: GeneratedImage;
  copy: GenerationSessionCopy;
  onUseAsReference: (image: GeneratedImage) => void;
  onRegenerate: (image: GeneratedImage) => void;
  onPreview: (image: GeneratedImage) => void;
}) {
  const { objectUrl, status: imageState, retry } = useImagePreview(image.src);

  return (
    <figure className="group/fig flex w-full max-w-[320px] flex-col gap-2 self-start">
      <div className="flex min-h-[140px] w-fit max-w-full min-w-[220px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_2px_12px_rgba(30,41,47,0.06)]">
        {imageState === 'loading' && (
          <LoaderCircle className="size-5 animate-spin text-slate-400" />
        )}
        {imageState === 'error' && (
          <button
            type="button"
            onClick={retry}
            className="flex flex-col items-center gap-2 px-6 py-8 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
          >
            <ImageOff className="size-5" />
            {copy.imageUnavailable}
          </button>
        )}
        {objectUrl && imageState === 'ready' && (
          <img
            src={objectUrl}
            alt={image.name ?? image.prompt ?? 'Generated figure'}
            onClick={() => onPreview(image)}
            title="Open in preview"
            className="max-h-[220px] w-auto max-w-full cursor-zoom-in rounded-2xl object-contain transition-opacity hover:opacity-90"
          />
        )}
      </div>
      <figcaption className="pointer-events-none flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500 opacity-0 transition-opacity duration-200 group-hover/fig:pointer-events-auto group-hover/fig:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
        <a
          href={image.downloadUrl ?? image.src}
          download={image.name}
          title="Download"
          aria-label="Download"
          className="group flex items-center rounded-full px-2.5 py-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <Download className="size-3.5 shrink-0" />
          <span className="max-w-0 overflow-hidden text-left whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-40 group-hover:opacity-100">
            Download
          </span>
        </a>
        <button
          type="button"
          onClick={() => onUseAsReference(image)}
          title={copy.useAsReference}
          aria-label={copy.useAsReference}
          className="group flex items-center rounded-full px-2.5 py-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowDown className="size-3.5 shrink-0" />
          <span className="max-w-0 overflow-hidden text-left whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-40 group-hover:opacity-100">
            {copy.useAsReference}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onRegenerate(image)}
          title={copy.regenerate}
          aria-label={copy.regenerate}
          className="group flex items-center rounded-full px-2.5 py-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <RefreshCw className="size-3.5 shrink-0" />
          <span className="max-w-0 overflow-hidden text-left whitespace-nowrap opacity-0 transition-all duration-200 group-hover:ml-1.5 group-hover:max-w-40 group-hover:opacity-100">
            {copy.regenerate}
          </span>
        </button>
      </figcaption>
    </figure>
  );
}

function GeneratePage() {
  const { prompt: starterPrompt, aspect: starterAspect } = Route.useSearch();
  const { data: session } = useSession();
  const router = useRouter();
  const [prompt, setPrompt] = useState(starterPrompt ?? '');
  const [origin, setOrigin] = useState<FigureOrigin>();
  const [workspaceMode, setWorkspaceMode] =
    useState<GeneratorWorkspaceMode>('illustration');
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(
    null
  );
  const [aspect, setAspect] = useState<ImageSize>(starterAspect ?? '1:1');
  const [resolution, setResolution] = useState<ImageResolution>('1K');
  // Match the provider's balanced default and the published one-credit rate.
  const [quality, setQuality] = useState<ImageQuality>('medium');
  const [model, setModel] = useState<ImageModelName>('GPT Image 2');
  const [openParameterMenu, setOpenParameterMenu] =
    useState<ParameterMenu | null>(null);
  const {
    referenceImages,
    setReferenceImages,
    isUploadingReferences,
    handleReferenceImages,
    removeReferenceImage,
    addImageAsReference,
  } = useReferenceImages();
  const [open, setOpen] = useState(false);
  // Fresh results appear immediately. Completed results from previous visits
  // are loaded from the user's persisted task history below.
  const [recentImages, setRecentImages] = useState<GeneratedImage[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [registrationPromptOpen, setRegistrationPromptOpen] = useState(false);
  const [shouldAutoGenerate, setShouldAutoGenerate] = useState(false);
  const [paymentPromptOpen, setPaymentPromptOpen] = useState(false);
  // Start with the history canvas closed on small screens so the workspace is
  // unobstructed. On desktop it is docked, so open it on mount there.
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const generation = useImageGeneration({
    onComplete: (image) => {
      setRecentImages((previous) => [image, ...previous]);
      setActiveImageId(image.id);
    },
    onResume: (active) => {
      setOrigin(active.origin);
      setPrompt(active.prompt);
      setAspect(active.aspect);
      setResolution(active.resolution);
      setQuality(active.quality);
      setModel(active.model);
      setReferenceImages(active.references);
    },
    onNeedSignIn: () => setRegistrationPromptOpen(true),
    onNeedPayment: () => setPaymentPromptOpen(true),
  });
  const {
    genState,
    dispatchGen,
    queueStatus,
    isGenerating,
    isCheckingCredits,
    pendingPrompt,
  } = generation;
  const historyQuery = useInfiniteQuery({
    queryKey: ['ai-image-history'],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      apiGet<GenerationHistoryResponse>(
        `/api/ai/images?limit=${HISTORY_PAGE_SIZE}&page=${pageParam}`
      ),
    getNextPageParam: (lastPage) => lastPage.nextPage ?? undefined,
    staleTime: 30_000,
  });
  const historyImages = useMemo(
    () =>
      historyQuery.data?.pages.flatMap((page) =>
        page.items.map(asGeneratedImage)
      ) ?? [],
    [historyQuery.data]
  );
  const images = useMemo(
    () => mergeImages(recentImages, historyImages),
    [recentImages, historyImages]
  );

  useEffect(() => {
    if (starterPrompt) setPrompt(starterPrompt);
  }, [starterPrompt]);

  useEffect(() => {
    // Editable presets are available to guests. Automatic generation waits for auth.
    const draft = takeGenerationDraft(Boolean(session?.user));
    if (draft) {
      takeGuestPrompt();
      takeGuestAutoGeneration();
      setPrompt(draft.prompt);
      setOrigin(draft.origin);
      setAspect(draft.aspect);
      setResolution(draft.resolution);
      setQuality(draft.quality);
      setReferenceImages(draft.references);
      if (draft.autoGenerate) setShouldAutoGenerate(true);
      return;
    }
    if (!session?.user) return;
    const savedPrompt = takeGuestPrompt();
    const shouldGenerate = takeGuestAutoGeneration();
    if (!starterPrompt && savedPrompt) setPrompt(savedPrompt);
    if (shouldGenerate && (savedPrompt || starterPrompt)) {
      setShouldAutoGenerate(true);
    }
  }, [session?.user, starterPrompt]);

  useEffect(() => {
    if (images.length === 0) return;
    setActiveImageId((current) =>
      current && images.some((image) => image.id === current)
        ? current
        : images[0].id
    );
  }, [images]);
  const hasGeneratedImages = images.length > 0;
  const previewImages = images;
  const activePreviewId = activeImageId;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const promptInputRef = useRef<HTMLTextAreaElement>(null);

  const canSubmit =
    prompt.trim().length >= 3 &&
    !isGenerating &&
    !isCheckingCredits &&
    !isUploadingReferences;

  // Chat-style feed: group merged history into per-task turns, oldest first,
  // so the newest result always sits directly above the composer.
  const feedTurns = useMemo(() => {
    const turns: Array<{
      taskId: string;
      prompt: string;
      images: GeneratedImage[];
    }> = [];
    for (const image of images) {
      const taskId = image.id.split(':')[0] || image.id;
      const current = turns[turns.length - 1];
      if (current && current.taskId === taskId) {
        current.images.push(image);
      } else {
        turns.push({ taskId, prompt: image.prompt ?? '', images: [image] });
      }
    }
    return turns.reverse();
  }, [images]);

  const feedScrollRef = useRef<HTMLDivElement>(null);
  // Set while appending older pages so the stick-to-bottom effect below does
  // not yank the viewport when "Load earlier figures" adds content on top.
  const skipNextFeedScrollRef = useRef(false);
  const isGenerationRunning =
    genState.status === 'submitting' || genState.status === 'generating';

  useLayoutEffect(() => {
    const feed = feedScrollRef.current;
    if (!feed) return;
    if (skipNextFeedScrollRef.current) {
      skipNextFeedScrollRef.current = false;
      return;
    }
    feed.scrollTop = feed.scrollHeight;
  }, [images.length, isGenerationRunning]);

  const loadEarlierFeed = async () => {
    const previousHeight = feedScrollRef.current?.scrollHeight ?? 0;
    skipNextFeedScrollRef.current = true;
    try {
      await historyQuery.fetchNextPage();
    } finally {
      requestAnimationFrame(() => {
        const feed = feedScrollRef.current;
        if (feed) feed.scrollTop = feed.scrollHeight - previousHeight;
      });
    }
  };

  const handleSubmit = async (override?: {
    prompt?: string;
    aspect?: ImageSize;
  }) => {
    if (isUploadingReferences) return;
    // Regenerate-from-history passes the original values explicitly; a plain
    // submit reads the current composer state.
    await generation.submit({
      origin: override ? undefined : origin,
      prompt: override?.prompt ?? prompt,
      aspect: override?.aspect ?? aspect,
      resolution,
      quality,
      model,
      references: referenceImages,
    });
  };

  // Restore a guest's draft after sign-in. Submission still checks payment
  // before starting a generation.
  useEffect(() => {
    if (!shouldAutoGenerate || !session?.user || !canSubmit) return;
    setShouldAutoGenerate(false);
    void handleSubmit();
  }, [shouldAutoGenerate, session?.user, canSubmit, handleSubmit]);

  // The docked desktop panel shows by default; small screens keep it closed
  // until the user asks for it. Runs after mount so SSR and hydration agree.
  useEffect(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setIsPanelOpen(true);
    }
  }, []);

  // ESC leaves the workspace for the homepage. Overlays (history panel,
  // dialogs, parameter menus) close themselves on ESC first, so only a bare
  // workspace with nothing open navigates away.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (
        isPanelOpen ||
        registrationPromptOpen ||
        paymentPromptOpen ||
        openParameterMenu ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }
      router.push('/');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isPanelOpen,
    registrationPromptOpen,
    paymentPromptOpen,
    openParameterMenu,
    router,
  ]);

  // Private drafts never belong in checkout URLs.
  const authReturnPath = `/generate?aspect=${encodeURIComponent(aspect)}`;

  const selectPreviewImage = (id: string) => {
    setActiveImageId(id);
  };

  const editTurnPrompt = (text: string) => {
    // Put the whole prompt back into the composer so it can be refined
    // and resubmitted.
    setPrompt(text);
    window.requestAnimationFrame(() => {
      promptInputRef.current?.focus();
    });
    toast.success('Prompt restored — refine it and click Generate.');
  };

  const restartGeneration = () => {
    if (isUploadingReferences) return;
    generation.restart({
      origin,
      prompt,
      aspect,
      resolution,
      quality,
      model,
      references: referenceImages,
    });
  };

  const regenerateFromImage = (image: GeneratedImage) => {
    const nextAspect = IMAGE_SIZES.includes(
      image.aspect as (typeof IMAGE_SIZES)[number]
    )
      ? (image.aspect as (typeof IMAGE_SIZES)[number])
      : aspect;
    // Show what is being regenerated in the composer, then submit the
    // original values directly — no stale-state round trip.
    setPrompt(image.prompt);
    setAspect(nextAspect);
    void handleSubmit({ prompt: image.prompt, aspect: nextAspect });
  };

  const previewFeedImage = (image: GeneratedImage) => {
    // Select the clicked figure in the docked preview panel (and open the
    // overlay on small screens).
    setActiveImageId(image.id);
    setIsPanelOpen(true);
    window.history.replaceState(null, '', '#generation-history');
  };

  const openHistoryPanel = () => {
    setIsPanelOpen(true);
    setActiveImageId((current) =>
      current && images.some((image) => image.id === current)
        ? current
        : (images[0]?.id ?? null)
    );
    window.history.replaceState(null, '', '#generation-history');
  };

  const closeHistoryPanel = () => {
    setIsPanelOpen(false);
    if (window.location.hash === '#generation-history') {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  };

  const chooseGenerationExample = (example: GenerationExample) => {
    if (isGenerating || genState.status === 'generating') return;

    setPrompt(example.prompt);
    setAspect(example.aspect);
    setSelectedExampleId(example.id);
    if (genState.status !== 'idle') dispatchGen({ type: 'reset' });

    // The composer is always visible at the bottom — just focus it.
    window.requestAnimationFrame(() => {
      promptInputRef.current?.focus();
    });
    toast.success('Prompt added — refine it or click Generate.');
  };

  const activeSidebarTool = 'generate' as const;
  const showingFigureWorkspace =
    workspaceMode === 'illustration' ||
    workspaceMode === 'flowchart' ||
    workspaceMode === 'plot';

  const selectSidebarTool = () => {
    closeHistoryPanel();
    setWorkspaceMode('illustration');
  };

  return (
    <div
      data-clarity-mask="true"
      className="flex min-h-screen w-full min-w-0 flex-1 flex-col overflow-hidden bg-white text-neutral-900 md:flex-row"
    >
      <FigpadWorkspaceSidebar
        open={open}
        onOpenChange={setOpen}
        activeTool={activeSidebarTool}
        onToolSelect={selectSidebarTool}
        signedIn={Boolean(session?.user)}
        accountLabel={session?.user?.name || session?.user?.email}
        onAccountClick={() => {
          if (session?.user) {
            router.push('/settings/profile');
            return;
          }
          setRegistrationPromptOpen(true);
        }}
      />

      {/* Main work panel (mirrors figpad's main > section) */}
      <main className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden bg-white">
        <section className="sr-only" aria-labelledby="generate-page-title">
          <h1 id="generate-page-title">{m['generator.seo.h1']()}</h1>
          <p>{m['generator.seo.indexable_intro']()}</p>
          <nav aria-label="Related scientific figure tools">
            <a href={localizeHref('/templates')}>
              {m['templates_page.title']()}
            </a>
            <a href={localizeHref('/graphical-abstract-maker')}>
              {m['graphical_abstract_page.title']()}
            </a>
            <a href={localizeHref('/scientific-poster-maker')}>
              {m['scientific_poster_page.title']()}
            </a>
          </nav>
        </section>
        <div className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:hidden">
          <a
            href="/"
            className="text-sm font-semibold tracking-tight text-slate-900"
          >
            SciDrawer AI
          </a>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (isPanelOpen) {
                closeHistoryPanel();
              } else {
                openHistoryPanel();
              }
            }}
            aria-expanded={isPanelOpen}
            aria-controls="generation-history"
            className="gap-2 text-slate-700"
          >
            {isPanelOpen ? (
              <X className="size-4" />
            ) : (
              <History className="size-4" />
            )}
            {isPanelOpen ? 'Close history' : 'History'}
          </Button>
        </div>
        {workspaceMode === 'illustration' ? (
          <section
            aria-label="Generation history feed"
            className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white"
          >
            <div
              ref={feedScrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {/* Workspace mode tabs (page title hidden) */}
              {showingFigureWorkspace && (
                <div className="mx-auto w-full max-w-[980px] px-4 pt-10 pb-4 text-center">
                  <WorkspaceModeTabs
                    activeMode={workspaceMode}
                    onModeChange={setWorkspaceMode}
                  />
                </div>
              )}

              {/* History feed — oldest turns at the top, the newest result
                  right above the composer. */}
              <div className="mx-auto w-full max-w-[760px] px-4 pb-10">
                {historyQuery.hasNextPage && (
                  <div className="flex justify-center pb-6">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      disabled={historyQuery.isFetchingNextPage}
                      onClick={() => void loadEarlierFeed()}
                    >
                      {historyQuery.isFetchingNextPage
                        ? 'Loading…'
                        : 'Load earlier figures'}
                    </Button>
                  </div>
                )}

                {SHOW_GENERATION_EXAMPLES &&
                feedTurns.length === 0 &&
                !isGenerationRunning &&
                genState.status !== 'failed' &&
                !(session?.user && historyQuery.isLoading) ? (
                  <section
                    aria-labelledby="generation-examples-title"
                    className="mx-auto mt-8 w-full max-w-[640px]"
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <h2
                        id="generation-examples-title"
                        className="text-base font-semibold text-slate-900"
                      >
                        Examples
                      </h2>
                      <p className="text-xs text-slate-500">
                        Click to use a prompt
                      </p>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      {GENERATION_EXAMPLES.map((example) => {
                        const isSelected = selectedExampleId === example.id;
                        return (
                          <button
                            key={example.id}
                            type="button"
                            aria-pressed={isSelected}
                            disabled={isGenerating}
                            onClick={() => chooseGenerationExample(example)}
                            className={cn(
                              'group overflow-hidden rounded-xl border bg-white text-left transition-colors focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                              isSelected
                                ? 'border-slate-900'
                                : 'border-slate-200 hover:border-slate-400'
                            )}
                          >
                            <div className="aspect-[16/9] overflow-hidden bg-slate-100">
                              <img
                                src={example.image}
                                alt={`${example.title} example scientific figure`}
                                className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                              />
                            </div>
                            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                              <h3 className="text-sm font-medium text-slate-900">
                                {example.title}
                              </h3>
                              <span
                                className={cn(
                                  'shrink-0 text-xs',
                                  isSelected
                                    ? 'font-medium text-slate-900'
                                    : 'text-slate-400'
                                )}
                              >
                                {isSelected ? 'Added' : 'Use'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : (
                  <div className="flex flex-col gap-8">
                    {feedTurns.map((turn) => (
                      <article
                        key={turn.taskId}
                        className="flex flex-col gap-3"
                      >
                        <div className="flex flex-col items-end gap-1">
                          <p
                            title={turn.prompt}
                            className="line-clamp-6 max-w-[85%] rounded-2xl rounded-tr-md bg-slate-200/80 px-4 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap text-slate-800"
                          >
                            {turn.prompt || 'Untitled figure'}
                          </p>
                          <button
                            type="button"
                            onClick={() => editTurnPrompt(turn.prompt)}
                            aria-label="Edit prompt"
                            title="Edit prompt"
                            className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                        </div>
                        {turn.images.map((image) => (
                          <FeedImageCard
                            key={image.id}
                            image={image}
                            copy={SESSION_COPY}
                            onUseAsReference={addImageAsReference}
                            onRegenerate={regenerateFromImage}
                            onPreview={previewFeedImage}
                          />
                        ))}
                      </article>
                    ))}
                    {(isGenerationRunning || genState.status === 'failed') && (
                      <article className="flex flex-col gap-3">
                        {/* The prompt of the in-flight generation — feed turns
                            only exist once an image completes, so without this
                            bubble the sent prompt would be invisible. */}
                        {pendingPrompt !== null && (
                          <div className="flex flex-col items-end">
                            <p
                              title={pendingPrompt}
                              className="line-clamp-6 max-w-[85%] rounded-2xl rounded-tr-md bg-slate-200/80 px-4 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap text-slate-800"
                            >
                              {pendingPrompt}
                            </p>
                          </div>
                        )}
                        <FeedProgressCard
                          status={
                            genState.status === 'submitting' ||
                            genState.status === 'generating'
                              ? genState.status
                              : 'failed'
                          }
                          progress={
                            genState.status === 'generating'
                              ? genState.progress
                              : 0
                          }
                          errorMessage={
                            genState.status === 'failed'
                              ? genState.error.message
                              : undefined
                          }
                          copy={SESSION_COPY}
                          onRetry={restartGeneration}
                          queue={queueStatus}
                          requestingPriority={generation.isRequestingPriority}
                          onPriority={generation.requestPriority}
                          queueCopy={queueCopy(queueStatus)}
                        />
                      </article>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Composer dock — the prompt card stays put at the bottom of
                the workspace while the history feed scrolls above it. */}
            <div className="shrink-0 bg-white px-4 pt-0 pb-5">
              <div className="mx-auto w-full max-w-[760px]">
                <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-[0_2px_12px_rgba(30,38,47,0.06)] transition-all duration-200 focus-within:border-slate-400 focus-within:shadow-[0_0_0_4px_rgba(15,23,42,0.06),0_16px_42px_rgba(30,41,47,0.14)]">
                  {/* Hidden file input — triggered by the image attach button */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.gif"
                    multiple
                    className="hidden"
                    onChange={handleReferenceImages}
                  />

                  <div className="relative">
                    {referenceImages.length > 0 && (
                      <div className="absolute top-4 left-5 z-10 flex max-w-[calc(100%-2.5rem)] gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {referenceImages.map((image) => (
                          <div
                            key={image.id}
                            className="group/reference relative size-[76px] shrink-0 overflow-visible rounded-xl bg-slate-100 shadow-[0_3px_10px_rgba(15,23,42,0.14)]"
                          >
                            <ReferenceImagePreview
                              name={image.name}
                              url={image.url}
                            />
                            <button
                              type="button"
                              onClick={() => removeReferenceImage(image.id)}
                              aria-label={`Remove reference image ${image.name}`}
                              title="Remove reference image"
                              className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full border border-white bg-slate-800 text-white shadow-sm transition-transform hover:scale-110 hover:bg-slate-950 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                            >
                              <X className="size-3" strokeWidth={2.5} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <Textarea
                      ref={promptInputRef}
                      rows={3}
                      placeholder="Describe a scientific figure, e.g. a mitochondrial ultrastructure with cristae and mtDNA labels…"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      className={cn(
                        'min-h-[88px] resize-none rounded-none border-0 bg-white px-5 pb-4 text-base shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0',
                        referenceImages.length > 0 ? 'pt-[108px]' : 'pt-4'
                      )}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="group/imgbtn relative">
                        <button
                          type="button"
                          aria-label="Attach image"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploadingReferences || isGenerating}
                          className="flex size-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ImageIcon className="size-4" />
                        </button>
                        <div className="pointer-events-none absolute top-1/2 left-full z-50 ml-2 -translate-y-1/2 scale-95 rounded-md bg-[#111] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white opacity-0 shadow-lg transition-all duration-150 group-hover/imgbtn:scale-100 group-hover/imgbtn:opacity-100">
                          <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rotate-45 bg-[#111]" />
                          Add reference sketches or images
                        </div>
                      </div>

                      <DropdownMenu
                        open={openParameterMenu === 'aspect'}
                        onOpenChange={(isOpen) =>
                          setOpenParameterMenu(isOpen ? 'aspect' : null)
                        }
                      >
                        <DropdownMenuTrigger className="flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-500 shadow-[0_1px_3px_rgba(30,38,47,0.06)] transition-colors outline-none hover:bg-slate-50 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2">
                          <span className="font-medium">{aspect}</span>
                          <ChevronDown className="size-3 opacity-50" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-32">
                          {IMAGE_SIZES.map((ratio) => (
                            <DropdownMenuItem
                              key={ratio}
                              onClick={() => {
                                setAspect(ratio);
                                setOpenParameterMenu(null);
                              }}
                              className="justify-between"
                            >
                              {ratio}
                              {ratio === aspect && (
                                <Check className="size-3.5" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <DropdownMenu
                        open={openParameterMenu === 'resolution'}
                        onOpenChange={(isOpen) =>
                          setOpenParameterMenu(isOpen ? 'resolution' : null)
                        }
                      >
                        <DropdownMenuTrigger
                          aria-label="Select resolution"
                          className="flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-500 shadow-[0_1px_3px_rgba(30,38,47,0.06)] transition-colors outline-none hover:bg-slate-50 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <span className="font-medium">{resolution}</span>
                          <ChevronDown className="size-3 opacity-50" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-28">
                          {RESOLUTIONS.map((value) => (
                            <DropdownMenuItem
                              key={value}
                              onClick={() => {
                                setResolution(value);
                                setOpenParameterMenu(null);
                              }}
                              className="justify-between"
                            >
                              {value}
                              {value === resolution && (
                                <Check className="size-3.5" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <DropdownMenu
                        open={openParameterMenu === 'quality'}
                        onOpenChange={(isOpen) =>
                          setOpenParameterMenu(isOpen ? 'quality' : null)
                        }
                      >
                        <DropdownMenuTrigger
                          aria-label="Select generation quality"
                          className="flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-500 shadow-[0_1px_3px_rgba(30,38,47,0.06)] transition-colors outline-none hover:bg-slate-50 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <span className="font-medium capitalize">
                            {quality}
                          </span>
                          <ChevronDown className="size-3 opacity-50" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-32">
                          {QUALITIES.map((value) => (
                            <DropdownMenuItem
                              key={value}
                              onClick={() => {
                                setQuality(value);
                                setOpenParameterMenu(null);
                              }}
                              className="justify-between capitalize"
                            >
                              {value}
                              {value === quality && (
                                <Check className="size-3.5" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="flex items-center gap-3">
                      <DropdownMenu
                        open={openParameterMenu === 'model'}
                        onOpenChange={(isOpen) =>
                          setOpenParameterMenu(isOpen ? 'model' : null)
                        }
                      >
                        <DropdownMenuTrigger
                          aria-label="Select generation model"
                          title={`Model: ${model}`}
                          className="flex h-8 w-auto items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-600 shadow-[0_1px_3px_rgba(30,38,47,0.06)] transition-colors outline-none hover:bg-slate-50 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <Box className="size-3.5 text-slate-700" />
                          <span className="hidden sm:inline">{model}</span>
                          <ChevronDown className="size-3.5 opacity-50" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {MODELS.map((candidate) => (
                            <DropdownMenuItem
                              key={candidate.name}
                              onClick={() => {
                                setModel(candidate.name);
                                setOpenParameterMenu(null);
                              }}
                              className="items-start justify-between gap-3"
                            >
                              <span>{candidate.name}</span>
                              {candidate.name === model && (
                                <Check className="mt-0.5 size-3.5" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <Button
                        type="button"
                        onClick={() => void handleSubmit()}
                        disabled={!canSubmit}
                        aria-label="Generate"
                        title="Generate"
                        className="size-10 rounded-[12px] bg-slate-700 p-0 text-white shadow-[0_10px_24px_rgba(30,38,47,0.18)] hover:bg-slate-800"
                      >
                        <Send className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="min-h-screen overflow-hidden bg-white">
            {/* Workspace mode tabs (page title hidden) */}
            {showingFigureWorkspace && (
              <div className="mx-auto w-full max-w-[980px] px-4 pt-10 pb-4 text-center">
                <WorkspaceModeTabs
                  activeMode={workspaceMode}
                  onModeChange={setWorkspaceMode}
                />
              </div>
            )}

            <div className="mx-auto mt-6 w-full max-w-[760px] px-4 pb-12">
              {workspaceMode === 'svg-converter' ? (
                <SvgConverterWorkspace />
              ) : workspaceMode === 'svg-editor' ? (
                <SvgEditorWorkspace />
              ) : workspaceMode === 'flowchart' ? (
                <FlowchartWorkspace />
              ) : (
                <PlotWorkspace />
              )}
            </div>
          </section>
        )}
      </main>

      <ImagePreviewPanel
        copy={HISTORY_PANEL_COPY}
        defaultWidth={440}
        open={isPanelOpen}
        images={previewImages}
        activeId={activePreviewId}
        isGenerating={isGenerating}
        isLoadingHistory={historyQuery.isLoading}
        hasMore={historyQuery.hasNextPage}
        isLoadingMore={historyQuery.isFetchingNextPage}
        onLoadMore={() => void historyQuery.fetchNextPage()}
        onClose={closeHistoryPanel}
        onSelect={selectPreviewImage}
        emptyState={
          <div className="flex max-w-[18rem] flex-col items-center gap-2 text-center text-sm text-slate-500">
            <span className="font-medium text-slate-700">
              No generations yet
            </span>
            <span>Your completed scientific figures will be saved here.</span>
          </div>
        }
      />

      <GenerationGateDialogs
        signInOpen={registrationPromptOpen}
        onSignInOpenChange={setRegistrationPromptOpen}
        paymentOpen={paymentPromptOpen}
        onPaymentOpenChange={setPaymentPromptOpen}
        prompt={prompt}
        authReturnPath={authReturnPath}
        onBeforeAuth={() =>
          persistGenerationDraft({
            prompt,
            aspect,
            resolution,
            quality,
            references: referenceImages,
            origin,
            autoGenerate: true,
          })
        }
        checkoutRedirect="/generate"
        onCheckoutStarted={() => {
          persistGenerationDraft({
            prompt,
            aspect,
            resolution,
            quality,
            references: referenceImages,
            origin,
            autoGenerate: false,
          });
          figureEvent('checkout_start', origin);
        }}
      />
    </div>
  );
}

export const Route = createFileRoute('/generate')({
  validateSearch: (search: Record<string, unknown>) => ({
    prompt:
      typeof search.prompt === 'string' && search.prompt.trim().length > 0
        ? search.prompt.slice(0, 4_000)
        : undefined,
    // Keyword landing pages (e.g. /graphical-abstract-maker) hand off a preset
    // canvas ratio alongside the prompt.
    aspect: IMAGE_SIZES.includes(search.aspect as (typeof IMAGE_SIZES)[number])
      ? (search.aspect as (typeof IMAGE_SIZES)[number])
      : undefined,
  }),
  loader: () => {
    const locale = getLocale();

    return {
      title: m['generator.seo.title']({}, { locale }),
      description: m['generator.seo.description']({}, { locale }),
    };
  },
  component: GeneratePage,
  head: ({ loaderData }) => {
    const locale = getLocale();
    const urlFor = (loc: string) =>
      localizeUrl(`${getSiteUrl()}/generate`, {
        locale: loc as (typeof locales)[number],
      }).href;
    const canonical = urlFor(locale);
    const title =
      loaderData?.title ??
      'AI Scientific Figure Generator - Make Research Diagrams | SciDrawer';
    const description =
      loaderData?.description ??
      'Create publication-ready scientific figures from a text prompt, sketch, or reference image with AI.';
    return {
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'SciDrawer' },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        { property: 'og:url', content: canonical },
        { property: 'og:image', content: `${getSiteUrl()}/imgs/og.png` },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: description },
        { name: 'twitter:image', content: `${getSiteUrl()}/imgs/og.png` },
      ],
      links: [
        { rel: 'canonical', href: canonical },
        ...locales.map((loc) => ({
          rel: 'alternate',
          hrefLang: loc,
          href: urlFor(loc),
        })),
        { rel: 'alternate', hrefLang: 'x-default', href: urlFor('en') },
      ],
    };
  },
});
