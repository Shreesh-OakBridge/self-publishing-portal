// A nav/footer link's URL can be one of three kinds.
export type LinkKind = 'external' | 'section' | 'route';

import { go, stripBase } from './basePath';

// Homepage sections that also have their own page. A section link falls back
// to the page when the section isn't on the homepage (e.g. no testimonials
// yet) or when the visitor isn't on the homepage.
const SECTION_PAGES: Record<string, string> = {
  testimonials: '/testimonials',
  portfolio: '/portfolio',
  blog: '/blog',
};

// Old section ids saved in menus → their current equivalent.
const SECTION_ALIASES: Record<string, string> = { process: 'milestones' };

export function navigateToSection(rawId: string): void {
  const onHome = stripBase(window.location.pathname) === '';
  const id = onHome && !document.getElementById(rawId) && SECTION_ALIASES[rawId] ? SECTION_ALIASES[rawId] : rawId;
  const el = onHome ? document.getElementById(id) : null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const page = SECTION_PAGES[id];
  if (page) go(page);
  else if (!onHome) go(`/#${id}`);
}

// Stable anchor for a service card on /services (e.g. "Cover Design" → "cover-design").
export const serviceAnchor = (title: string) =>
  title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function linkKind(url: string): LinkKind {
  if (/^https?:\/\//i.test(url)) return 'external';
  if (url.startsWith('#')) return 'section';
  return 'route';
}
