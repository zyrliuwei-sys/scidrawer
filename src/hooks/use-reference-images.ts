import { useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';

import { apiPostForm } from '@/lib/api-client';
import { getUuid } from '@/lib/hash';
import {
  fileNameFromUrl,
  type ReferenceImage,
} from '@/hooks/use-image-generation';
import type { PreviewImage } from '@/components/image-preview-panel';

const REFERENCE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const REFERENCE_IMAGE_MAX_COUNT = 16;
const REFERENCE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

type UploadedImageResponse = {
  results: Array<{
    url: string;
    filename: string;
    /** Whether the upstream image provider can fetch this URL unauthenticated. */
    publiclyAccessible?: boolean;
  }>;
};

/** Reference images attached to the composer: upload, add from a result, remove. */
export function useReferenceImages() {
  const [referenceImages, setReferenceImages] = useState<ReferenceImage[]>([]);
  const [isUploadingReferences, setIsUploadingReferences] = useState(false);

  const handleReferenceImages = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    if (selectedFiles.length === 0) return;
    // Reset so the same file can be selected again after being removed.
    event.target.value = '';

    const unsupportedFile = selectedFiles.find(
      (file) => !REFERENCE_IMAGE_TYPES.has(file.type)
    );
    if (unsupportedFile) {
      toast.error('Reference images must be JPG, PNG, WebP, or GIF.');
      return;
    }
    const oversizedFile = selectedFiles.find(
      (file) => file.size > REFERENCE_IMAGE_MAX_BYTES
    );
    if (oversizedFile) {
      toast.error('Reference images must be smaller than 10MB.');
      return;
    }

    const remainingSlots = REFERENCE_IMAGE_MAX_COUNT - referenceImages.length;
    if (remainingSlots <= 0) {
      toast.error('You can add up to 16 reference images.');
      return;
    }
    const files = selectedFiles.slice(0, remainingSlots);
    if (files.length < selectedFiles.length) {
      toast.message(
        `Only the first ${remainingSlots} reference images were uploaded.`
      );
    }

    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    setIsUploadingReferences(true);
    try {
      const uploaded = await apiPostForm<UploadedImageResponse>(
        '/api/storage/upload-image?purpose=reference',
        form
      );
      const publiclyReachable = uploaded.results.filter(
        (image) =>
          image.publiclyAccessible === true && /^https?:\/\//i.test(image.url)
      );
      if (publiclyReachable.length !== uploaded.results.length) {
        toast.error(
          'Reference images need a publicly accessible URL. Configure an R2 Public Domain in Admin → Storage.'
        );
      }
      if (publiclyReachable.length > 0) {
        setReferenceImages((current) => [
          ...current,
          ...publiclyReachable.map((image) => ({
            id: getUuid(),
            name: image.filename,
            url: image.url,
          })),
        ]);
        toast.success(
          `Uploaded ${publiclyReachable.length} reference image${publiclyReachable.length === 1 ? '' : 's'}`
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Reference upload failed'
      );
    } finally {
      setIsUploadingReferences(false);
    }
  };

  const removeReferenceImage = (id: string) => {
    setReferenceImages((current) => current.filter((image) => image.id !== id));
  };

  const addImageAsReference = (image: PreviewImage) => {
    const sourceUrl = image.sourceUrl;
    if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) {
      toast.error('This image is not available as a public reference image.');
      return;
    }
    setReferenceImages((current) =>
      current.some((reference) => reference.url === sourceUrl)
        ? current
        : [
            ...current,
            {
              id: getUuid(),
              name: image.name ?? fileNameFromUrl(sourceUrl),
              url: sourceUrl,
            },
          ]
    );
    toast.success('Added as a reference for your next generation');
  };

  return {
    referenceImages,
    setReferenceImages,
    isUploadingReferences,
    handleReferenceImages,
    removeReferenceImage,
    addImageAsReference,
  };
}
