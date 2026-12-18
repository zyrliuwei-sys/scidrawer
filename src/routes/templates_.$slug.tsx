import { createFileRoute, notFound } from '@tanstack/react-router';

import { TemplateDetail } from '@/blocks/figure-catalog';
import { findExample } from '@/content/figure-catalog';
import { figureHead, pageInfo } from '@/content/figure-seo';

export const Route = createFileRoute('/templates_/$slug')({
  loader: ({ params }) => {
    const id = findExample(params.slug);
    if (!id) throw notFound();
    return { ...pageInfo('templates', id), id };
  },
  head: figureHead,
  component: TemplatePage,
});

function TemplatePage() {
  const { id } = Route.useLoaderData();
  return <TemplateDetail id={id} />;
}
