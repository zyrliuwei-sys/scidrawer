import { createFileRoute } from '@tanstack/react-router';

import { TemplateIndex } from '@/blocks/figure-catalog';
import { figureHead, pageInfo } from '@/content/figure-seo';

export const Route = createFileRoute('/templates')({
  loader: () => pageInfo('templates'),
  head: figureHead,
  component: TemplateIndex,
});
