import {
  examples,
  toolIds,
  toolSlugs,
  type ExampleId,
  type ToolId,
} from '@/content/figure-catalog';

export type FigureOrigin = { tool: ToolId; example?: ExampleId };
type EventName =
  | 'tool_view'
  | 'template_view'
  | 'template_use'
  | 'generation_start'
  | 'generation_success'
  | 'generation_fail'
  | 'checkout_start';

// Session storage is untrusted. Only catalog constants ever reach analytics.
export function readOrigin(value: unknown): FigureOrigin | undefined {
  if (!value || typeof value !== 'object' || !('tool' in value)) return;
  const tool = toolIds.find((id) => id === value.tool);
  if (!tool) return;
  const slug = 'example' in value ? value.example : null;
  const example =
    typeof slug === 'string' && Object.hasOwn(examples, slug)
      ? (slug as ExampleId)
      : undefined;
  return { tool, example };
}

export function figureEvent(event: EventName, source?: FigureOrigin) {
  const origin = readOrigin(source);
  if (!origin || typeof window === 'undefined') return;
  const { tool, example } = origin;
  const props = {
    tool_slug: toolSlugs[tool],
    ...(example && {
      template_slug: examples[example].slug,
      category: examples[example].categories[0],
    }),
  };
  try {
    const analytics = window as Window & {
      gtag?: (
        action: 'event',
        name: string,
        props: Record<string, string>
      ) => void;
      plausible?: (
        name: string,
        options: { props: Record<string, string> }
      ) => void;
    };
    if (analytics.gtag) analytics.gtag('event', event, props);
    else analytics.plausible?.(event, { props });
  } catch {
    // Tracking is optional and must never interrupt a generation.
  }
}
