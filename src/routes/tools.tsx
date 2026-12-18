import { createFileRoute } from '@tanstack/react-router';

import { ToolsIndex } from '@/blocks/figure-catalog';
import { figureHead, pageInfo } from '@/content/figure-seo';

export const Route = createFileRoute('/tools')({
  loader: () => pageInfo('tools'),
  head: figureHead,
  component: ToolsIndex,
});
