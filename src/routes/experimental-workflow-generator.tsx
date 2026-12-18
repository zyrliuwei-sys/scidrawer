import { createFileRoute } from '@tanstack/react-router';

import { FigureTool, toolOptions } from '@/blocks/figure-tool';
import { findExample } from '@/content/figure-catalog';
import { figureHead, pageInfo } from '@/content/figure-seo';

const tool = 'workflow';

export const Route = createFileRoute('/experimental-workflow-generator')({
  ...toolOptions(tool),
  loader: () => pageInfo('tools', tool),
  head: figureHead,
  component: ToolPage,
});

function ToolPage() {
  const template = findExample(Route.useSearch().template);
  return <FigureTool key={template ?? tool} id={tool} template={template} />;
}
