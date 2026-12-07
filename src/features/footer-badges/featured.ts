import type { FooterBadge } from './types';

/** Site-wide badges always shown first in the footer marquee, ahead of admin-configured ones. */
export const SITE_FEATURED_BADGES: FooterBadge[] = [
  {
    href: 'https://www.agenthunter.io?utm_source=badge&utm_medium=embed&utm_campaign=scidrawer%20ai',
    src: 'https://www.agenthunter.io/logo-dark.svg',
    alt: 'AgentHunter Featured AI Agent',
    text: 'Featured AI Agent',
    width: 40,
    height: 40,
  },
  {
    href: 'https://aiagentsdirectory.com/agent/scidrawer-ai',
    src: 'https://aiagentsdirectory.com/featured-badge.svg?v=2024',
    alt: 'SciDrawer AI featured on AI Agents Directory',
  },
  {
    href: 'https://toolbit.ai/ai-tool/scidrawer-com?ref=embed',
    src: 'https://cdn.toolbit.ai/external-share-img/dark-featured.svg',
    alt: 'SciDrawer AI featured on ToolBit.ai',
    attributes: {
      'data-tb-secret': '0e74bd9e85bb53116ed0cd60803434592a4fa9d136d069f5',
    },
  },
  {
    href: 'https://fazier.com',
    src: 'https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=featured&theme=dark',
    alt: 'SciDrawer AI featured on Fazier',
  },
  {
    href: 'https://startupfa.me/s/scidrawer.com-748?utm_source=www.scidrawer.com',
    src: 'https://startupfa.me/badges/featured-badge.webp',
    alt: 'SciDrawer AI featured on Startup Fame',
  },
  {
    href: 'https://turbo0.com/item/scidrawer',
    src: 'https://img.turbo0.com/badge-listed-light.svg',
    alt: 'SciDrawer AI listed on Turbo0',
  },
  {
    href: 'https://toolrain.com/item/scidrawer-ai',
    src: 'https://toolrain.com/badges/badge-listed-dark.svg',
    alt: 'SciDrawer AI listed on ToolRain',
  },
  {
    href: 'https://auraplusplus.com/projects/scidrawer-ai',
    src: 'https://auraplusplus.com/images/badges/featured-on-dark.svg',
    alt: 'SciDrawer AI featured on Aura++',
  },
  {
    href: 'https://bestsky.tools?utm_source=badge',
    src: 'https://assets.bestsky.tools/badges/featured-light.svg',
    alt: 'SciDrawer AI featured on BestskyTools',
  },
  {
    href: 'https://dofollow.tools',
    src: 'https://dofollow.tools/badge/badge_dark.svg',
    alt: 'SciDrawer AI featured on Dofollow.Tools',
  },
  {
    href: 'https://wired.business',
    src: 'https://wired.business/badge0-dark.svg',
    alt: 'SciDrawer AI featured on Wired Business',
  },
  {
    href: 'https://goodaitools.com/ai/scidrawer',
    src: 'https://goodaitools.com/assets/images/badge-dark.png',
    alt: 'SciDrawer AI featured on Good AI Tools',
  },
  {
    href: 'https://domainrank.app',
    src: 'https://domainrank.app/api/badge/scidrawer.com?theme=dark',
    alt: 'SciDrawer AI domain rating on DomainRank',
  },
  {
    href: 'https://findly.tools/scidrawer-ai?utm_source=scidrawer-ai',
    src: 'https://findly.tools/badges/findly-tools-badge-light.svg',
    alt: 'SciDrawer AI featured on Findly.tools',
  },
  {
    href: 'https://productwing.com/product/scidrawer',
    src: 'https://productwing.com/assets/images/badge-dark.png',
    alt: 'SciDrawer AI featured on Product Wing',
  },
];
