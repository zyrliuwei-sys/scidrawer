import { useRef, useState, type FormEvent, type Ref } from 'react';
import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  LoaderCircle,
  Send,
  X,
} from 'lucide-react';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import type { FigureOrigin } from '@/lib/figure-events';
import {
  calculateImageCreditCost,
  resolveImageBillingResolution,
} from '@/lib/image-credit-cost';
import { STANDARD_IMAGE_WAIT_MS } from '@/lib/image-generation-queue';
import { m } from '@/paraglide/messages.js';
import {
  IMAGE_SIZES,
  persistGenerationDraft,
  QUALITIES,
  RESOLUTIONS,
  useImageAccess,
  useTransferImageDraft,
  type ImageQuality,
  type ImageResolution,
  type ImageSize,
} from '@/hooks/use-image-generation';
import { useReferenceImages } from '@/hooks/use-reference-images';
import { GenerationGateDialogs } from '@/components/generator/generation-gate-dialogs';
import { ReferenceImagePreview } from '@/components/generator/reference-image-preview';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';

const QUALITY_LABEL: Record<ImageQuality, () => string> = {
  low: () => m['landing.generator.quality_low'](),
  medium: () => m['landing.generator.quality_medium'](),
  high: () => m['landing.generator.quality_high'](),
};

/**
 * The homepage prompt composer. It collects the prompt and settings, then
 * hands them to /generate, where the image is generated and shown. Guests
 * sign in first and land on /generate with generation already starting.
 */
export function HomeGenerator({
  tool,
}: {
  tool?: {
    value: string;
    onChange: (value: string) => void;
    inputRef: Ref<HTMLTextAreaElement>;
    placeholder: string;
    action: string;
    origin: FigureOrigin;
  };
} = {}) {
  const transfer = useTransferImageDraft();
  const { data: session } = useSession();
  const { data: access } = useImageAccess(tool ? session?.user.id : undefined);
  const [homePrompt, setHomePrompt] = useState('');
  const prompt = tool?.value ?? homePrompt;
  const setPrompt = tool?.onChange ?? setHomePrompt;
  const [aspect, setAspect] = useState<ImageSize>(tool ? '16:9' : '1:1');
  const [resolution, setResolution] = useState<ImageResolution>('1K');
  const [quality, setQuality] = useState<ImageQuality>('medium');
  const [signInOpen, setSignInOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    referenceImages,
    isUploadingReferences,
    handleReferenceImages,
    removeReferenceImage,
  } = useReferenceImages();

  const tooLong = [...prompt.trim()].length > 32000;
  const canSubmit =
    prompt.trim().length >= 3 && !tooLong && !isUploadingReferences;
  const credits = calculateImageCreditCost({
    resolution: resolveImageBillingResolution({ size: aspect, resolution }),
    quality,
    referenceCount: referenceImages.length,
  });

  const draft = {
    prompt: prompt.trim(),
    aspect,
    resolution,
    quality,
    references: referenceImages,
    origin: tool?.origin,
    autoGenerate: true,
  };

  const submit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!canSubmit) return;
    if (!session?.user) {
      setSignInOpen(true);
      return;
    }
    transfer(draft);
  };

  return (
    <div id="generator" className="w-full scroll-mt-24">
      <form
        data-clarity-mask="true"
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
          ref={tool?.inputRef}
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
          placeholder={
            tool?.placeholder ?? m['landing.hero.prompt_placeholder']()
          }
          className={`rounded-none border-0 bg-transparent px-5 pt-4 pb-2 text-base shadow-none focus-visible:ring-0 dark:bg-transparent ${tool ? 'max-h-80 min-h-36 resize-y leading-6 md:text-base' : 'min-h-[96px] resize-none'}`}
        />
        {tooLong && (
          <p className="text-destructive px-5 text-sm" role="alert">
            {m['fig.length']()}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-1 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingReferences}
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
            className="h-10 max-w-full rounded-[12px] px-5 font-semibold max-sm:px-3"
          >
            <Send className="size-4" />
            {tool?.action ?? m['landing.hero.prompt_submit']()}
          </Button>
        </div>
      </form>
      {tool && (
        <div className="text-muted-foreground mt-4 space-y-1 text-xs leading-5">
          {(!access ||
            (access.welcomeAvailable && access.balance < credits)) && (
            <p className="text-foreground font-medium">
              {m['fig.cost']({ minutes: STANDARD_IMAGE_WAIT_MS / 60000 })}
            </p>
          )}
          <p aria-live="polite">{m['fig.paid']({ credits })}</p>
          {access ? (
            <p>
              {m['fig.balance']({ credits: access.balance })}
              {!access.welcomeAvailable && access.balance < credits && (
                <>
                  {' '}
                  · {m['fig.topUp']()}{' '}
                  <Link href="/pricing" className="text-primary underline">
                    {m['fig.add']()}
                  </Link>
                </>
              )}
            </p>
          ) : (
            <p>{m['fig.terms']()}</p>
          )}
        </div>
      )}

      <GenerationGateDialogs
        signInOpen={signInOpen}
        onSignInOpenChange={setSignInOpen}
        paymentOpen={false}
        onPaymentOpenChange={() => {}}
        prompt={prompt}
        authReturnPath="/generate"
        checkoutRedirect="/generate"
        onBeforeAuth={() => persistGenerationDraft(draft)}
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
