import { tDynamic } from '@/core/i18n/dynamic';
import { envConfigs, getSiteUrl } from '@/config';
import { getLocale, locales, localizeUrl } from '@/paraglide/runtime.js';

import {
  artwork,
  exampleIds,
  examplePath,
  toolIds,
  toolPath,
  tools,
  type ExampleId,
  type ToolId,
} from './figure-catalog';

export const toolText = (tool: ToolId, key: string, locale = getLocale()) =>
  tDynamic('fig.' + tool + '.' + key, { locale });
export const exampleText = (id: ExampleId, key: string, locale = getLocale()) =>
  tDynamic('fig.case.' + id + '.' + key, { locale });

export function pageInfo(
  kind: 'tools' | 'templates',
  id?: ToolId | ExampleId,
  locale = getLocale()
) {
  const isTool = kind === 'tools';
  const name = isTool ? 'fig.directory' : 'templates_page.title';
  const description = isTool ? 'fig.intro' : 'templates_page.description';
  const index = { path: '/' + kind, name: tDynamic(name, { locale }) };
  const crumbs = [{ path: '/', name: tDynamic('fig.home', { locale }) }, index];
  const data = {
    locale,
    crumbs,
    path: index.path,
    title: index.name,
    description: tDynamic(description, { locale }),
    image: '/imgs/og.png',
  };
  if (!id) return data;
  if (isTool) {
    const tool = id as ToolId;
    const path = toolPath(tool);
    crumbs.push({ path, name: toolText(tool, 'name', locale) });
    return {
      ...data,
      path,
      title: toolText(tool, 'title', locale),
      description: toolText(tool, 'description', locale),
      image: artwork(tools[tool].examples[0]).src,
    };
  }
  const example = id as ExampleId;
  const path = examplePath(example);
  const title = exampleText(example, 'name', locale);
  crumbs.push({ path, name: title });
  return {
    ...data,
    path,
    title,
    description: exampleText(example, 'description', locale),
    image: artwork(example).src,
  };
}

export function figureHead({
  loaderData: data,
}: {
  loaderData?: ReturnType<typeof pageInfo>;
}) {
  if (!data) return {};
  const base = getSiteUrl();
  const urlFor = (locale: typeof data.locale, path = data.path) =>
    localizeUrl(base + path, { locale }).href;
  const canonical = urlFor(data.locale);
  const title = data.title + ' | ' + envConfigs.app_name;
  return {
    meta: [
      { title },
      { name: 'description', content: data.description },
      { property: 'og:title', content: title },
      { property: 'og:description', content: data.description },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: canonical },
      { property: 'og:image', content: base + data.image },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: data.description },
      { name: 'twitter:image', content: base + data.image },
    ],
    links: [
      { rel: 'canonical', href: canonical },
      ...locales.map((locale) => ({
        rel: 'alternate',
        hrefLang: locale,
        href: urlFor(locale),
      })),
      { rel: 'alternate', hrefLang: 'x-default', href: urlFor('en') },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: data.crumbs.map((item, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: item.name,
            item: urlFor(data.locale, item.path),
          })),
        }).replace(/</g, '\\u003c'),
      },
    ],
  };
}

export function catalogListing() {
  return [
    pageInfo('tools', undefined, 'en'),
    pageInfo('templates', undefined, 'en'),
    ...toolIds.map((id) => pageInfo('tools', id, 'en')),
    ...exampleIds.map((id) => pageInfo('templates', id, 'en')),
  ];
}
