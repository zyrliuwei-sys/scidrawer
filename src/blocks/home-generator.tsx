import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  Image as ImageIcon,
  ImageOff,
  LoaderCircle,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import {
  IMAGE_SIZES,
  QUALITIES,
  RESOLUTIONS,
  takeGuestAutoGeneration,
  takeGuestPrompt,
  useImageGeneration,
  type GeneratedImage,
  type ImageQuality,
  type ImageResolution,
  type ImageSize,
} from '@/hooks/use-image-generation';
import { useImagePreview } from '@/hooks/use-image-preview';
import { useReferenceImages } from '@/hooks/use-reference-images';
import { GenerationGateDialogs } from '@/components/generator/generation-gate-dialogs';
import {
  FeedProgressCard,
  queueCopy,
} from '@/components/generator/generation-queue-card';
import { ReferenceImagePreview } from '@/components/generator/reference-image-preview';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';

const MODEL_NAME = 'GPT Image 2' as const;

const QUALITY_LABEL: Record<ImageQuality, () => string> = {
  low: () => m['landing.generator.quality_low'](),
  medium: () => m['landing.generator.quality_medium'](),
  high: () => m['landing.generator.quality_high'](),
};

/**
 * A compact image generator for the homepage hero. Shares the generation
 * engine, credit gates and free-queue rules with /generate; the full
 * workspace (history, flowcharts, SVG tools) stays one click away.
 */
export function HomeGenerator() {
  const [prompt, setPrompt] = useState('');
  const [aspect, setAspect] = useState<ImageSize>('1:1');
  const [resolution, setResolution] = useState<ImageResolution>('1K');
  const [quality, setQuality] = useState<ImageQuality>('medium');
  const [result, setResult] = useState<GeneratedImage | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [shouldAutoGenerate, setShouldAutoGenerate] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    referenceImages,
    setReferenceImages,
    isUploadingReferences,
    handleReferenceImages,
    removeReferenceImage,
  } = useReferenceImages();

  const generation = useImageGeneration({
    onComplete: setResult,
    onResume: (active) => {
      setPrompt(active.prompt);
      setAspect(active.aspect);
      setResolution(active.resolution);
      setQuality(active.quality);
      setReferenceImages(active.references);
    },
    onNeedSignIn: () => setSignInOpen(true),
    onNeedPayment: () => setPaymentOpen(true),
  });
  const { genState, queueStatus, isGenerating, isCheckingCredits, signedIn } =
    generation;

  const canSubmit =
    prompt.trim().length >= 3 &&
    !isGenerating &&
    !isCheckingCredits &&
    !isUploadingReferences;

  const input = () => ({
    prompt,
    aspect,
    resolution,
    quality,
    model: MODEL_NAME,
    references: referenceImages,
  });

  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!canSubmit) return;
    setResult(null);
    void generation.submit(input());
  };

  // A guest who signed in from the homepage comes back here with their draft;
  // generation resumes automatically (credit checks still apply).
  useEffect(() => {
    if (!signedIn) return;
    const savedPrompt = takeGuestPrompt();
    const shouldGenerate = takeGuestAutoGeneration();
    if (savedPrompt) setPrompt(savedPrompt);
    if (shouldGenerate && savedPrompt) setShouldAutoGenerate(true);
  }, [signedIn]);

  useEffect(() => {
    if (!shouldAutoGenerate || !canSubmit) return;
    setShouldAutoGenerate(false);
    submit();
  });

  const showStatus =
    genState.status === 'submitting' ||
    genState.status === 'generating' ||
    genState.status === 'failed';

  return (
    <div id="generator" className="w-full scroll-mt-24">
      <form
        onSubmit={submit}
        className="border-border bg-card overflow-hidden rounded-[20px] border shadow-[0_12px_32px_rgba(15,23,42,0.08)] transition-shadow focus-within:shadow-[0_0_0_4px_rgba(15,23,42,0.06),0_18px_42px_rgba(15,23,42,0.14)] dark:shadow-black/25"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.gif"
          multiple
          className="hidden"
          onChange={handleReferenceImages}
        />

        {referenceImages.length > 0 && (
          <div className="flex gap-2 overflow-x-auto px-5 pt-4 pb-1 [scrollbar-width:none]">
            {referenceImages.map((image) => (
              <div
                key={image.id}
                className="relative size-16 shrink-0 rounded-xl bg-slate-100"
              >
                <ReferenceImagePreview name={image.name} url={image.url} />
                <button
                  type="button"
                  onClick={() => removeReferenceImage(image.id)}
                  aria-label={m['landing.generator.remove_reference']()}
                  className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-white bg-slate-800 text-white shadow-sm hover:bg-slate-950"
                >
                  <X className="size-3" strokeWidth={2.5} />
                </button>
              </div>
            ))}
          </div>
        )}

        <label className="sr-only" htmlFor="home-generator-prompt">
          {m['landing.hero.prompt_label']()}
        </label>
        <Textarea
          id="home-generator-prompt"
          rows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.metaKey || event.ctrlKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={m['landing.hero.prompt_placeholder']()}
          className="min-h-[96px] resize-none rounded-none border-0 bg-transparent px-5 pt-4 pb-2 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-1 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingReferences || isGenerating}
              aria-label={m['landing.generator.add_reference']()}
              title={m['landing.generator.add_reference']()}
              className="border-border hover:bg-muted flex size-9 items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploadingReferences ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <ImageIcon className="size-4" />
              )}
            </button>
            <ParameterMenu
              label={m['landing.generator.aspect']()}
              value={aspect}
              options={IMAGE_SIZES.map((value) => ({
                value,
                label:
                  value === 'auto'
                    ? m['landing.generator.aspect_auto']()
                    : value,
              }))}
              onChange={setAspect}
            />
            <ParameterMenu
              label={m['landing.generator.resolution']()}
              value={resolution}
              options={RESOLUTIONS.map((value) => ({ value, label: value }))}
              onChange={setResolution}
            />
            <ParameterMenu
              label={m['landing.generator.quality']()}
              value={quality}
              options={QUALITIES.map((value) => ({
                value,
                label: QUALITY_LABEL[value](),
              }))}
              onChange={setQuality}
            />
          </div>

          <Button
            type="submit"
            disabled={!canSubmit}
            className="h-10 rounded-[12px] px-5 font-semibold"
          >
            {isCheckingCredits || generation.isRunning ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            {m['landing.hero.prompt_submit']()}
          </Button>
        </div>
      </form>

      {showStatus && (
        <div className="mt-5 flex flex-col">
          <FeedProgressCard
            status={
              genState.status === 'submitting' ||
              genState.status === 'generating'
                ? genState.status
                : 'failed'
            }
            progress={genState.status === 'generating' ? genState.progress : 0}
            errorMessage={
              genState.status === 'failed' ? genState.error.message : undefined
            }
            copy={{
              imageUnavailable: m['landing.generator.failed'](),
              retry: m['landing.generator.retry'](),
              rendering: m['generator.queue.rendering'](),
            }}
            onRetry={() => submit()}
            queue={queueStatus}
            queueCopy={queueCopy(queueStatus)}
            onPriority={generation.requestPriority}
            requestingPriority={generation.isRequestingPriority}
          />
        </div>
      )}

      {result && !showStatus && (
        <GeneratedResult image={result} onRegenerate={() => submit()} />
      )}

      <GenerationGateDialogs
        signInOpen={signInOpen}
        onSignInOpenChange={setSignInOpen}
        paymentOpen={paymentOpen}
        onPaymentOpenChange={setPaymentOpen}
        prompt={prompt}
        authReturnPath="/"
        checkoutRedirect="/"
      />
    </div>
  );
}

function ParameterMenu<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        className="border-border text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors outline-none focus-visible:ring-2"
      >
        <span className="font-medium">{current?.label ?? value}</span>
        <ChevronDown className="size-3 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-32">
        {options.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onChange(option.value)}
            className="justify-between"
          >
            {option.label}
            {option.value === value && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GeneratedResult({
  image,
  onRegenerate,
}: {
  image: GeneratedImage;
  onRegenerate: () => void;
}) {
  const { objectUrl, status, retry } = useImagePreview(image.src);

  return (
    <figure className="mt-5 flex flex-col gap-3">
      <div className="border-border bg-card flex min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border">
        {status === 'loading' && (
          <LoaderCircle className="text-muted-foreground size-5 animate-spin" />
        )}
        {status === 'error' && (
          <button
            type="button"
            onClick={retry}
            className="text-muted-foreground hover:text-foreground flex flex-col items-center gap-2 px-6 py-8 text-sm"
          >
            <ImageOff className="size-5" />
            {m['landing.generator.image_unavailable']()}
          </button>
        )}
        {objectUrl && status === 'ready' && (
          <img
            src={objectUrl}
            alt={image.prompt || m['landing.generator.result_alt']()}
            className="max-h-[520px] w-auto max-w-full object-contain"
          />
        )}
      </div>
      <figcaption className="flex flex-wrap items-center gap-2">
        <a
          href={image.downloadUrl ?? image.src}
          download={image.name}
          className={cn(
            'border-border hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors'
          )}
        >
          <Download className="size-4" />
          {m['landing.generator.download']()}
        </a>
        <button
          type="button"
          onClick={onRegenerate}
          className="border-border hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors"
        >
          <RefreshCw className="size-4" />
          {m['landing.generator.regenerate']()}
        </button>
        <Link
          href="/generate"
          className="text-primary inline-flex h-9 items-center gap-1.5 px-2 text-sm font-medium hover:underline"
        >
          {m['landing.generator.open_workspace']()}
          <ArrowRight className="size-4" />
        </Link>
      </figcaption>
    </figure>
  );
}
