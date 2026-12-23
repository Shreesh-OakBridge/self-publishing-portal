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
