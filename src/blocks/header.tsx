import { m } from '@/paraglide/messages.js';
import { SiteHeader, type NavLink } from '@/components/site-header';
import { toolIds, toolPath } from '@/content/figure-catalog';
import { toolText } from '@/content/figure-seo';

export function Header() {
  const navLinks: NavLink[] = [
    { href: '/generate', label: m['common.nav.generate']() },
    {
      href: '/tools',
      label: m['fig.tools'](),
      children: toolIds.map((id) => ({
        href: toolPath(id),
        label: toolText(id, 'name'),
      })),
    },
    {
      href: '/templates',
      label: m['fig.templates'](),
    },
    { href: '/pricing', label: m['landing.footer.pricing']() },
    { href: '/#faq', label: m['landing.footer.faq']() },
  ];

  return <SiteHeader navLinks={navLinks} />;
}
