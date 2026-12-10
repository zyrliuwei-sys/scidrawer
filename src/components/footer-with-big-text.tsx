import { ArrowRight, Mail } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { m } from '@/paraglide/messages.js';
import { localizeHref } from '@/paraglide/runtime.js';

/**
 * Off-site URLs render as plain <a>; internal paths use the locale-aware Link.
 * `mailto:` / `tel:` must be excluded — the locale-aware Link would rewrite
 * them into `/zh/mailto:...`.
 */
const isExternalHref = (href: string) => /^(https?:|mailto:|tel:)/.test(href);

export interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
  /** Use an explicit native anchor for static SEO links. */
  native?: boolean;
}

export interface FooterLinkColumn {
  title: string;
  links: FooterLink[];
}

const SUPPORT_EMAIL = 'zyrliuwei@gmail.com';

export function FooterWithBigText({ badges }: { badges?: React.ReactNode }) {
  const year = new Date().getFullYear();

  const columns: FooterLinkColumn[] = [
    {
      title: m['landing.footer.product'](),
      links: [
        { label: m['landing.footer.features'](), href: '/#features' },
        { label: m['landing.footer.how_it_works'](), href: '/#how-it-works' },
        { label: m['landing.footer.pricing'](), href: '/pricing' },
      ],
    },
    {
      title: m['landing.footer.resources'](),
      links: [
        {
          label: m['blog.title'](),
          href: localizeHref('/blog'),
          native: true,
        },
        { label: m['landing.footer.faq'](), href: '/#faq' },
        {
          label: m['landing.footer.contact'](),
          href: `mailto:${SUPPORT_EMAIL}`,
          external: true,
        },
      ],
    },
    {
      title: m['landing.footer.legal'](),
      links: [
        { label: m['landing.footer.privacy'](), href: '/privacy-policy' },
        { label: m['landing.footer.terms'](), href: '/terms-of-service' },
      ],
    },
    {
      title: m['landing.footer.popular_pages'](),
      links: [
        {
          label: m['landing.footer.popular.plant_cell'](),
          href: localizeHref('/plant-cell-labeled'),
          native: true,
        },
        {
          label: m['landing.footer.popular.graphical_abstract'](),
          href: localizeHref('/graphical-abstract-maker'),
          native: true,
        },
        {
          label: m['landing.footer.popular.scientific_poster'](),
          href: localizeHref('/scientific-poster-maker'),
          native: true,
        },
        {
          label: m['landing.footer.popular.scientific_diagram'](),
          href: localizeHref('/scientific-diagram-maker'),
          native: true,
        },
        {
          label: m['landing.footer.popular.generator'](),
          href: localizeHref('/generate'),
          native: true,
        },
      ],
    },
  ];

  const eyebrow =
    'text-xs font-semibold tracking-[0.12em] uppercase text-neutral-500';
  const linkClass =
    'text-sm text-neutral-400 transition-colors hover:text-white focus-visible:text-white focus-visible:outline-none';

  return (
    <footer className="relative overflow-hidden bg-[#0b0d10] bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:24px_24px] px-5 pt-12 text-neutral-100 sm:px-6 sm:pt-16 lg:px-8 lg:pt-20">
      <div className="relative z-10 mx-auto max-w-6xl">
        {/* CTA band */}
        <div className="flex flex-col gap-6 rounded-2xl border border-neutral-800 bg-[#111419] px-6 py-7 sm:px-10 sm:py-9 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold tracking-[0.12em] text-[oklch(0.78_0.11_235)] uppercase">
              {m['landing.footer.cta_eyebrow']()}
            </span>
            <h2 className="font-hero text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
              {m['landing.footer.cta_title']()}
            </h2>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <a
              href={localizeHref('/generate')}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[oklch(0.78_0.11_235)] px-6 text-[15px] font-semibold text-[#06121b] transition-opacity hover:opacity-90"
            >
              {m['landing.footer.cta_primary']()}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <Link
              href="/pricing"
              className="inline-flex h-12 items-center justify-center rounded-full border border-neutral-700 px-6 text-[15px] font-medium text-neutral-100 transition-colors hover:border-neutral-500"
            >
              {m['landing.footer.cta_secondary']()}
            </Link>
          </div>
        </div>

        {/* Brand + link columns */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 sm:grid-cols-3 sm:py-16 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1.4fr] lg:gap-x-10">
          <div className="col-span-2 flex flex-col gap-5 sm:col-span-3 lg:col-span-1 lg:pr-6">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.svg"
                alt=""
                width={32}
                height={32}
                className="size-8"
              />
              <span className="font-hero text-xl font-bold tracking-tight">
                SciDrawer AI
              </span>
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-neutral-400">
              {m['landing.footer.brand_description']()}
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex w-fit items-center gap-2 text-sm text-neutral-300 transition-colors hover:text-white"
            >
              <Mail className="size-4" aria-hidden="true" />
              {m['landing.footer.contact_support']()}
            </a>
          </div>

          {columns.map((col) => (
            <nav
              key={col.title}
              aria-label={col.title}
              className={
                col.links.length > 3 ? 'col-span-2 sm:col-span-1' : undefined
              }
            >
              <h3 className={eyebrow}>{col.title}</h3>
              <ul className="mt-5 space-y-3.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {isExternalHref(link.href) || link.native ? (
                      <a href={link.href} className={linkClass}>
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className={linkClass}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Featured on */}
        {badges && (
          <div className="flex flex-col gap-4 border-y border-neutral-800/80 py-5 lg:flex-row lg:items-center lg:gap-6">
            <span className={`${eyebrow} shrink-0`}>
              {m['landing.footer.featured_on']()}
            </span>
            <div className="min-w-0 flex-1">{badges}</div>
          </div>
        )}

        {/* Bottom bar */}
        <div className="flex flex-col gap-2 py-6 text-[13px] text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} SciDrawer AI. All rights reserved.</p>
          <p>{m['landing.footer.tagline']()}</p>
        </div>
      </div>

      {/* Signature outlined wordmark, cropped by the footer edge */}
      <div
        aria-hidden="true"
        className="font-hero pointer-events-none -mx-5 -mb-[0.18em] text-center text-[19vw] leading-[0.8] font-extrabold tracking-[-0.05em] whitespace-nowrap text-transparent select-none [-webkit-text-stroke:1px_#262c33] sm:-mx-6 lg:-mx-8 xl:text-[13.5rem]"
      >
        SciDrawer
      </div>
    </footer>
  );
}
