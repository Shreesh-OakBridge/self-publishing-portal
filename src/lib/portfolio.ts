import type { PortfolioItem } from '../content/defaults';

// Portfolio titles in publication order, newest first. Titles in the same year
// keep the order set in Admin (drag to fine-tune); titles without a year go last.
export function byPublication<T extends Pick<PortfolioItem, 'year'>>(items: T[]): T[] {
  const yr = (b: T) => parseInt(String(b.year ?? ''), 10) || 0;
  return items
    .map((b, i) => ({ b, i }))
    .sort((x, y) => yr(y.b) - yr(x.b) || x.i - y.i)
    .map(({ b }) => b);
}

/** "Memoir · 2023" style caption. */
export const bookMeta = (b: Pick<PortfolioItem, 'category' | 'year'>) =>
  [b.category, b.year].filter((x) => x && String(x).trim()).join(' · ');

/** Button text for a title's buy link — names our OakBridge store when it's there. */
export const buyLabel = (url: string) => (/(^|\.)oakbridge\.in/i.test(safeHost(url)) ? 'Buy on OakBridge' : 'Buy now');

function safeHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

// "Non Fiction", "non-fiction", "Non-Fiction" → one filter button. The label
// used is the first spelling that has a hyphen (else the first one seen).
const catKey = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, '');

export function withCanonicalCategories<T extends Pick<PortfolioItem, 'category'>>(items: T[]): T[] {
  const label = new Map<string, string>();
  for (const b of items) {
    const c = (b.category || '').trim();
    if (!c) continue;
    const k = catKey(c);
    const cur = label.get(k);
    if (!cur || (!cur.includes('-') && c.includes('-'))) label.set(k, c);
  }
  return items.map((b) => {
    const c = (b.category || '').trim();
    return c ? { ...b, category: label.get(catKey(c)) ?? c } : b;
  });
}

/** Everything the portfolio views need: tidy categories + newest first. */
export const portfolioForDisplay = <T extends Pick<PortfolioItem, 'category' | 'year'>>(items: T[]) =>
  byPublication(withCanonicalCategories(items));
