import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Copy,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { tDynamic } from '@/core/i18n/dynamic';
import { Link, useRouter } from '@/core/i18n/navigation';
import { figureEvent } from '@/lib/figure-events';
import { m } from '@/paraglide/messages.js';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Button } from '@/components/ui/button';
import {
  artwork,
  categories,
  exampleIds,
  examplePath,
  examples,
  toolIds,
  toolPath,
  tools,
  type ExampleId,
  type ToolId,
} from '@/content/figure-catalog';
import { exampleText, pageInfo, toolText } from '@/content/figure-seo';

const h1 =
  'font-serif text-[2rem] tracking-tight leading-[1.16] [overflow-wrap:anywhere] text-balance sm:text-5xl lg:text-[3.35rem]';
export const h2 =
  'font-serif text-2xl leading-tight tracking-tight sm:text-3xl';
const eyebrow =
  'text-primary text-[11px] font-semibold uppercase tracking-[0.13em]';
export const textLink =
  'text-primary inline-flex items-center gap-1.5 text-sm font-semibold hover:underline underline-offset-4';

export function CatalogPage({
  page,
  children,
}: {
  page: ReturnType<typeof pageInfo>;
  children: ReactNode;
}) {
  const name = page.crumbs.at(-1)!.name;
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-20 sm:px-6 sm:pt-9">
        <nav
          aria-label={name}
          className="text-muted-foreground mb-8 flex flex-wrap items-center gap-2 text-xs sm:mb-10"
        >
          {page.crumbs.slice(0, -1).map((c) => (
            <span key={c.path} className="inline-flex items-center gap-2">
              <Link href={c.path} className="hover:text-primary">
                {c.name}
              </Link>
              <ChevronRight aria-hidden className="size-3" />
            </span>
          ))}
          <span aria-current="page">{name}</span>
        </nav>
        <h1 className={h1}>{name}</h1>
        <p className="text-muted-foreground mt-4 max-w-3xl text-base leading-7 sm:text-lg">
          {page.description}
        </p>
        {children}
      </main>
      <Footer />
    </div>
  );
}

export function Art({
  id,
  priority = false,
}: {
  id: ExampleId;
  priority?: boolean;
}) {
  return (
    <img
      {...artwork(id)}
      alt={exampleText(id, 'alt')}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      className="size-full object-contain"
    />
  );
}

export function Caption({ id }: { id: ExampleId }) {
  return (
    <span className="text-muted-foreground text-xs">
      {id === 'antibody'
        ? m['fig.simulated']()
        : id === 'inhibition'
          ? m['fig.reference']()
          : m['fig.sample']()}
    </span>
  );
}

export function ToolLinks({ ids }: { ids: readonly ToolId[] }) {
  return (
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
      {ids.map((id) => (
        <Link key={id} href={toolPath(id)} className={textLink}>
          {toolText(id, 'name')} <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      ))}
    </div>
  );
}

export function OtherTools({
  includeCells = false,
}: {
  includeCells?: boolean;
}) {
  const links = [
    ['/generate', m['generator.seo.h1']()],
    ['/scientific-diagram-maker', m['scientific_diagram_page.title']()],
    ['/graphical-abstract-maker', m['landing.hero.tool_graphical_abstract']()],
    ['/scientific-poster-maker', m['landing.hero.tool_poster']()],
    ...(includeCells
      ? [
          ['/plant-cell-labeled', m['plant_cell_page.title']()],
          ['/cell-membrane-diagram', m['template_pages.cell_membrane']()],
          ['/mitosis-diagram', m['template_pages.mitosis']()],
          ['/neuron-labeled', m['template_pages.neuron']()],
          ['/tools', m['fig.directory']()],
        ]
      : [['/templates', m['templates_page.title']()]]),
  ];
  return (
    <section className="mt-16 border-t pt-10">
      <h2 className={h2}>{m['fig.more']()}</h2>
      <div className="mt-5 grid gap-x-10 sm:grid-cols-2">
        {links.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className="hover:text-primary flex items-center justify-between border-b py-4 font-medium"
          >
            {label}
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function ToolsIndex() {
  return (
    <CatalogPage page={pageInfo('tools')}>
      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        {toolIds.map((id, i) => (
          <Link
            key={id}
            href={toolPath(id)}
            className={
              'group hover:border-primary/40 flex overflow-hidden rounded-3xl border bg-white shadow-sm transition-shadow hover:shadow-lg ' +
              (i === 0
                ? 'flex-col sm:col-span-2 md:flex-row-reverse md:items-center'
                : 'flex-col')
            }
          >
            <div
              className={
                'aspect-[2/1] overflow-hidden ' + (i === 0 ? 'md:w-[52%]' : '')
              }
            >
              <Art id={tools[id].examples[0]} priority={i === 0} />
            </div>
            <div className="flex flex-1 flex-col items-start p-6 sm:p-8">
              <h2 className={h2}>{toolText(id, 'name')}</h2>
              <p className="text-muted-foreground mt-3 mb-6 leading-7">
                {toolText(id, 'description')}
              </p>
              <span className={textLink + ' mt-auto'}>
                {m['fig.open']()}{' '}
                <ArrowRight
                  aria-hidden
                  className="size-4 transition-transform group-hover:translate-x-1"
                />
              </span>
            </div>
          </Link>
        ))}
      </div>
      <OtherTools />
    </CatalogPage>
  );
}

function categoryLabel(category: string) {
  return tDynamic('fig.categories.' + category);
}

function UseExample({
  id,
  primary = false,
  apply,
}: {
  id: ExampleId;
  primary?: boolean;
  apply?: (id: ExampleId) => void;
}) {
  const router = useRouter();
  const use = () => {
    if (apply) {
      apply(id);
      return;
    }
    const tool = examples[id].tools[0];
    figureEvent('template_use', { tool, example: id });
    router.push(toolPath(tool) + '?template=' + examples[id].slug);
  };
  return (
    <Button
      type="button"
      variant={primary ? 'default' : 'outline'}
      className={
        primary ? 'h-11 rounded-full px-5' : 'rounded-full bg-white text-xs'
      }
      onClick={use}
    >
      {primary ? m['fig.similar']() : m['fig.use']()}
      <ArrowRight className="size-4" aria-hidden />
    </Button>
  );
}

export function Gallery({
  ids,
  apply,
  activeCategory,
}: {
  ids: readonly ExampleId[];
  apply?: (id: ExampleId) => void;
  activeCategory?: string;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {ids.map((id) => (
        <article
          key={id}
          className="hover:border-primary/40 flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition-colors"
        >
          <Link href={examplePath(id)} className="group block">
            <div className="aspect-[1.84] w-full overflow-hidden border-b">
              <Art id={id} />
            </div>
            <div className="px-5 pt-5">
              <p className={eyebrow}>
                {categoryLabel(activeCategory || examples[id].categories[0])}
              </p>
              <h3 className="group-hover:text-primary mt-2 text-lg leading-snug font-semibold tracking-tight">
                {exampleText(id, 'name')}
              </h3>
            </div>
          </Link>
          <p className="text-muted-foreground mb-6 px-5 pt-2 text-sm leading-6">
            {exampleText(id, 'description')}
          </p>
          {id === 'antibody' && (
            <p className="-mt-3 mb-5 px-5">
              <Caption id={id} />
            </p>
          )}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 px-5 pb-5">
            <Link href={examplePath(id)} className={textLink}>
              {m['fig.view']()}{' '}
              <ArrowUpRight aria-hidden className="size-3.5" />
            </Link>
            <UseExample id={id} apply={apply} />
          </div>
        </article>
      ))}
    </div>
  );
}

export function TemplateIndex() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('');
  const filtered = exampleIds.filter(
    (id) =>
      (!filter ||
        examples[id].categories.some((category) => category === filter)) &&
      [
        exampleText(id, 'name'),
        exampleText(id, 'description'),
        examples[id].slug,
        ...examples[id].categories.map(categoryLabel),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  return (
    <CatalogPage page={pageInfo('templates')}>
      <section aria-label={m['fig.templates']()} className="mt-9">
        <h2 className="sr-only">{m['fig.cases']()}</h2>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {['', ...categories].map((category) => (
              <button
                type="button"
                key={category}
                onClick={() => setFilter(category)}
                aria-pressed={category === filter}
                className="hover:border-primary/50 aria-pressed:bg-foreground aria-pressed:text-background rounded-full border bg-white px-3 py-2 text-xs font-medium transition-colors"
              >
                {category ? categoryLabel(category) : m['fig.all']()}
              </button>
            ))}
          </div>
          <label className="focus-within:ring-primary flex h-10 w-full items-center gap-2 rounded-full border bg-white px-4 focus-within:ring-2 sm:w-56">
            <Search
              aria-hidden
              className="text-muted-foreground size-4 shrink-0"
            />
            <input
              data-clarity-mask="true"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={m['fig.search']()}
              placeholder={m['fig.search']()}
              className="min-w-0 flex-1 text-sm outline-none"
            />
          </label>
        </div>
        {filtered.length ? (
          <Gallery ids={filtered} activeCategory={filter} />
        ) : (
          <div
            role="status"
            className="rounded-2xl border border-dashed px-5 py-14 text-center"
          >
            <p className="text-muted-foreground mb-4">{m['fig.empty']()}</p>
            <Button
              variant="outline"
              onClick={() => {
                setFilter('');
                setQuery('');
              }}
            >
              <X className="size-4" />
              {m['fig.clear']()}
            </Button>
          </div>
        )}
      </section>
      <OtherTools includeCells />
    </CatalogPage>
  );
}

export function TemplateDetail({ id }: { id: ExampleId }) {
  const example = examples[id];
  const prompt = exampleText(id, 'prompt');
  useEffect(() => {
    figureEvent('template_view', { tool: examples[id].tools[0], example: id });
  }, [id]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success(m['fig.copied']());
    } catch {
      toast.error(m['fig.copyFail']());
    }
  };
  return (
    <CatalogPage page={pageInfo('templates', id)}>
      <section className="mt-9 grid items-start gap-7 lg:grid-cols-[1.35fr_1fr]">
        <figure>
          <div className="overflow-hidden rounded-2xl border bg-white">
            <Art id={id} priority />
          </div>
          <figcaption className="text-muted-foreground mt-3 flex justify-between gap-4 text-xs">
            <Caption id={id} />
            <span>{categoryLabel(examples[id].categories[0])}</span>
          </figcaption>
        </figure>
        <div className="rounded-2xl border bg-white p-6 shadow-sm sm:p-7">
          <h2 className={eyebrow}>{m['fig.starter']()}</h2>
          <p className="my-5 leading-7 select-text">{prompt}</p>
          <div className="flex flex-wrap items-center gap-4">
            <UseExample id={id} primary />
            <button type="button" onClick={copy} className={textLink}>
              <Copy className="size-4" aria-hidden />
              {m['fig.copy']()}
            </button>
          </div>
        </div>
      </section>
      <div className="mt-14 grid gap-8 border-t pt-10 md:grid-cols-2 md:gap-14">
        {(['reading', 'check'] as const).map((key) => (
          <section key={key}>
            <h2 className={h2}>{tDynamic('fig.' + key)}</h2>
            <p className="text-muted-foreground mt-4 leading-7">
              {exampleText(id, key)}
            </p>
          </section>
        ))}
      </div>
      <section className="bg-accent/50 mt-8 rounded-2xl p-6">
        <h2 className={eyebrow}>{m['fig.source']()}</h2>
        <a
          href={example.source[1]}
          rel="noreferrer"
          target="_blank"
          className={textLink + ' mt-2'}
        >
          {example.source[0]}{' '}
          <ArrowUpRight className="size-4 shrink-0" aria-hidden />
        </a>
        <p className="text-muted-foreground mt-3 text-sm leading-6">
          {m['fig.disclaimer']()}
        </p>
      </section>
      <section className="mt-14">
        <h2 className={h2}>{m['fig.related']()}</h2>
        <ToolLinks ids={example.tools} />
      </section>
      <section className="mt-14">
        <h2 className={h2 + ' mb-6'}>{m['fig.relatedCases']()}</h2>
        <Gallery ids={example.related} />
      </section>
    </CatalogPage>
  );
}
