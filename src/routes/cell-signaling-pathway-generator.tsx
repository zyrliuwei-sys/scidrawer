import { createFileRoute } from '@tanstack/react-router';

import { FigureTool, toolOptions } from '@/blocks/figure-tool';
import { findExample } from '@/content/figure-catalog';
import { figureHead, pageInfo } from '@/content/figure-seo';

const tool = 'signal';

export const Route = createFileRoute('/cell-signaling-pathway-generator')({
  ...toolOptions(tool),
  loader: () => pageInfo('tools', tool),
  head: figureHead,
  component: ToolPage,
});

function ToolPage() {
  const template = findExample(Route.useSearch().template);
  return <FigureTool key={template ?? tool} id={tool} template={template} />;
}
