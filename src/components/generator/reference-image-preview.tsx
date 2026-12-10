import { Image as ImageIcon, Loader2 } from 'lucide-react';

import { useImagePreview } from '@/hooks/use-image-preview';

/**
 * Loads a reference image through the api-client instead of a raw <img src>.
 * In Vite dev, `/api/...` is intercepted as a static lookup and 404s before
 * the route runs, so a plain <img src> would always show the broken icon.
 * `useImagePreview` fetches the bytes with the API client and exposes a
 * blob URL the browser can render.
 */
export function ReferenceImagePreview({
  name,
  url,
}: {
  name: string;
  url: string;
}) {
  // Public R2 assets are intentionally rendered by the browser as ordinary
  // images. Fetching them first to make a Blob URL would require a CORS
  // response header, while an <img> element can safely display the same
  // public resource without it.
  if (/^https?:\/\//i.test(url)) {
    return (
      <img
        src={url}
        alt={`Reference image: ${name}`}
        className="size-full rounded-xl border border-slate-200 bg-white object-cover"
      />
    );
  }

  return <ProtectedReferenceImagePreview name={name} url={url} />;
}

function ProtectedReferenceImagePreview({
  name,
  url,
}: {
  name: string;
  url: string;
}) {
  const { objectUrl, status } = useImagePreview(url);

  if (status === 'error') {
    return (
      <div
        aria-label={`Reference image unavailable: ${name}`}
        className="flex size-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400"
      >
        <ImageIcon className="size-5" />
      </div>
    );
  }
  if (!objectUrl) {
    return (
      <div
        aria-label={`Loading reference image: ${name}`}
        className="flex size-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400"
      >
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  return (
    <img
      src={objectUrl}
      alt={`Reference image: ${name}`}
      className="size-full rounded-xl border border-slate-200 bg-white object-cover"
    />
  );
}
