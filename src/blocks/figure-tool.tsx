import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  ListTree,
  Plus,
  TextCursorInput,
} from 'lucide-react';

import { tDynamic } from '@/core/i18n/dynamic';
import { Link } from '@/core/i18n/navigation';
import { figureEvent } from '@/lib/figure-events';
import { m } from '@/paraglide/messages.js';
import {
  Art,
  Caption,
  CatalogPage,
  Gallery,
  h2,
  textLink,
  ToolLinks,
} from '@/blocks/figure-catalog';
import { HomeGenerator } from '@/blocks/home-generator';
import { Button } from '@/components/ui/button';
import {
  assemblePrompt,
  examplePath,
  findExample,
  tools,
  type ExampleId,
  type ToolId,
} from '@/content/figure-catalog';
import { exampleText, pageInfo, toolText } from '@/content/figure-seo';

export function toolOptions(tool: ToolId) {
  return {
    validateSearch: (params: Record<string, unknown>) => {
      const template = findExample(params.template);
      return {
        template:
          template && tools[tool].examples.some((id) => id === template)
            ? String(params.template)
            : undefined,
      };
    },
  };
}

function ExampleViewer({
  ids,
  current,
  onChange,
  apply,
}: {
  ids: readonly ExampleId[];
  current: ExampleId;
  onChange: (id: ExampleId) => void;
  apply: (id: ExampleId) => void;
}) {
  const n = ids.indexOf(current);
  return (
    <figure className="overflow-hidden rounded-[22px] border bg-white shadow-sm">
      <Link
        href={examplePath(current)}
        className="block aspect-[2/1] overflow-hidden"
      >
        <Art id={current} priority />
      </Link>
      <figcaption className="border-t px-5 pt-4 pb-5">
        <div className="flex items-center justify-between gap-3">
          <Caption id={current} />
          <div className="flex items-center gap-2">
            <Button
              size="icon-sm"
              variant="outline"
              className="rounded-full"
              aria-label={m['fig.prev']()}
              onClick={() => onChange(ids[(n + ids.length - 1) % ids.length])}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-muted-foreground text-xs tabular-nums">
              {n + 1} / {ids.length}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              className="rounded-full"
              aria-label={m['fig.next']()}
              onClick={() => onChange(ids[(n + 1) % ids.length])}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
        <div
          className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          aria-live="polite"
        >
          <Link
            href={examplePath(current)}
            className="hover:text-primary font-semibold"
          >
            {exampleText(current, 'name')}
          </Link>
          <button
            type="button"
            className={textLink}
            onClick={() => apply(current)}
          >
            {m['fig.use']()}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </figcaption>
    </figure>
  );
}

export function FigureTool({
  id,
  template,
}: {
  id: ToolId;
  template?: ExampleId;
}) {
  const config = tools[id];
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [example, setExample] = useState(template);
  const [current, setCurrent] = useState<ExampleId>(
    template ?? config.examples[0]
  );
  const [prompt, setPrompt] = useState(
    template ? exampleText(template, 'prompt') : ''
  );
  const [guided, setGuided] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const fieldName = (key: string) => tDynamic('fig.fields.' + key);
  const assembled = assemblePrompt(
    toolText(id, 'instruction'),
    config.fields.map((key) => [fieldName(key), fields[key] ?? ''])
  );
  const combined = [prompt.trim(), assembled].filter(Boolean).join('\n\n');
  useEffect(() => {
    figureEvent('tool_view', { tool: id, example: template });
  }, [id, template]);

  const focusPrompt = () => {
    setGuided(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.scrollIntoView({ block: 'center' });
    });
  };
  const apply = (item: ExampleId) => {
    const text = exampleText(item, 'prompt');
    if (
      (assembled || (prompt.trim() && prompt !== text)) &&
      !window.confirm(m['fig.replace']())
    )
      return;
    setFields({});
    setExample(item);
    setCurrent(item);
    setPrompt(text);
    figureEvent('template_use', { tool: id, example: item });
    focusPrompt();
  };
  const review = () => {
    if (assembled) {
      setPrompt(combined);
      setFields({});
    }
    focusPrompt();
  };

  return (
    <CatalogPage page={pageInfo('tools', id)}>
      <section className="mt-9 grid items-start gap-8 lg:grid-cols-[1.14fr_1fr] lg:gap-12">
        <div className="min-w-0">
          <div className="mb-4 inline-flex max-w-full gap-1 rounded-full border bg-neutral-100 p-1">
            {[false, true].map((value) => {
              const Icon = value ? ListTree : TextCursorInput;
              return (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={guided === value}
                  onClick={() => (value ? setGuided(true) : guided && review())}
                  className="text-muted-foreground aria-pressed:text-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-medium aria-pressed:bg-white aria-pressed:shadow-sm sm:gap-2 sm:px-4 sm:text-sm"
                >
                  <Icon className="size-4" aria-hidden />
                  {value ? m['fig.guided']() : m['fig.prompt']()}
                </button>
              );
            })}
          </div>
          {!guided && !prompt && (
            <button
              type="button"
              className={textLink + ' mb-3 max-sm:flex sm:ml-3 lg:hidden'}
              onClick={() => apply(current)}
            >
              {m['fig.start']()} <ArrowRight className="size-4" />
            </button>
          )}
          {guided && (
            <div
              className="rounded-2xl border bg-white p-5 shadow-sm"
              data-clarity-mask="true"
            >
              <p className="text-muted-foreground mb-4 text-sm">
                {m['fig.guideHint']()}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {config.fields.map((key) => (
                  <label
                    key={key}
                    className="text-sm font-semibold odd:last:col-span-full"
                  >
                    {fieldName(key)}
                    <input
                      className="focus:border-primary focus:ring-primary/15 mt-1.5 block w-full rounded-lg border bg-neutral-50 px-3 py-2 font-normal outline-none focus:ring-2"
                      value={fields[key] ?? ''}
                      maxLength={2500}
                      onChange={(e) =>
                        setFields({ ...fields, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
              {prompt.trim() && (
                <p className="mt-3 text-xs leading-5 text-amber-900">
                  {m['fig.conflict']()}
                </p>
              )}
              {assembled && (
                <p className="text-muted-foreground mt-4 max-h-48 overflow-auto rounded-lg bg-neutral-50 p-3 text-sm leading-6 break-words whitespace-pre-wrap">
                  {combined}
                </p>
              )}
              <Button
                type="button"
                className="mt-4"
                disabled={!assembled}
                onClick={review}
              >
                {prompt.trim() ? m['fig.append']() : m['fig.apply']()}
                <ArrowRight />
              </Button>
            </div>
          )}
          <div hidden={guided}>
            <HomeGenerator
              tool={{
                value: prompt,
                onChange: setPrompt,
                inputRef,
                placeholder: toolText(id, 'placeholder'),
                action: toolText(id, 'action'),
                origin: { tool: id, example },
              }}
            />
          </div>
        </div>
        <ExampleViewer
          ids={config.examples}
          current={current}
          onChange={setCurrent}
          apply={apply}
        />
      </section>
      <section className="mt-16 border-t pt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>{m['fig.cases']()}</h2>
          <Link href="/templates" className={textLink}>
            {m['fig.browse']()}
            <ArrowRight className="size-4" />
          </Link>
        </div>
        <Gallery ids={config.examples} apply={apply} />
      </section>
      <div className="mt-16 grid gap-12 border-t pt-12 lg:grid-cols-2 lg:gap-20">
        <section>
          <h2 className={h2}>{m['fig.how']()}</h2>
          <ol className="mt-6 space-y-4">
            {[1, 2, 3].map((n) => (
              <li key={n} className="flex gap-4 leading-7">
                <span className="bg-accent text-primary grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold">
                  {n}
                </span>
                {toolText(id, 'step' + n)}
              </li>
            ))}
          </ol>
          <Link className={textLink + ' mt-6'} href={'/blog/' + config.guide}>
            <FileText className="size-4" />
            {m['fig.see']()}
          </Link>
        </section>
        <section>
          <h2 className={h2 + ' mb-4'}>{m['fig.faq']()}</h2>
          {[1, 2, 3, 4].map((n) => (
            <details className="group border-b" key={n}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium">
                {toolText(id, 'q' + n)}
                <Plus
                  aria-hidden
                  className="size-4 shrink-0 transition-transform group-open:rotate-45"
                />
              </summary>
              <p className="text-muted-foreground pb-5 leading-7">
                {toolText(id, 'a' + n)}
              </p>
            </details>
          ))}
        </section>
      </div>
      <section className="bg-accent/50 mt-12 rounded-2xl p-6">
        <h2 className="font-semibold">{m['fig.review']()}</h2>
        <p className="text-muted-foreground mt-2 text-sm leading-6">
          {m['fig.export']()}
        </p>
      </section>
      <section className="mt-12">
        <h2 className={h2}>{m['fig.related']()}</h2>
        <ToolLinks ids={config.related} />
      </section>
    </CatalogPage>
  );
}
