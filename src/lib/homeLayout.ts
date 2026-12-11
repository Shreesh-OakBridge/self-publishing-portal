import { defaultContent, HOME_SECTIONS, type HomeLayoutSection } from '../content/defaults';

// Merge a saved homepage order with the known sections: keep the saved order,
// drop unknown keys, and slot any section missing from it (e.g. one added in a
// later release) right after the section that precedes it by default, with
// its default visibility. Same rule the homepage itself uses.
export function reconcileLayout(saved: HomeLayoutSection[] | undefined | null): HomeLayoutSection[] {
  const defaults = defaultContent.homeLayout.sections;
  const seen = new Set<string>();
  const list: HomeLayoutSection[] = [];
  for (const s of saved ?? []) {
    if (HOME_SECTIONS.some((h) => h.key === s.key) && !seen.has(s.key)) {
      list.push({ key: s.key, enabled: s.enabled !== false });
      seen.add(s.key);
    }
  }
  HOME_SECTIONS.forEach((h, i) => {
    if (seen.has(h.key)) return;
    const prev = HOME_SECTIONS.slice(0, i)
      .reverse()
      .find((p) => list.some((o) => o.key === p.key));
    const at = prev ? list.findIndex((o) => o.key === prev.key) + 1 : 0;
    list.splice(at, 0, { key: h.key, enabled: defaults.find((d) => d.key === h.key)?.enabled !== false });
    seen.add(h.key);
  });
  return list;
}

export const homeSectionLabel = (key: string) => HOME_SECTIONS.find((s) => s.key === key)?.label ?? key;

// Which Site Content section holds each homepage section's words/images.
// null = edited elsewhere (named in `HOME_SECTION_ELSEWHERE`).
export const HOME_SECTION_CONTENT: Record<string, string | null> = {
  hero: 'hero',
  confidenceBar: 'confidenceBar',
  milestones: null,
  portfolio: 'portfolio',
  paths: 'journeys',
  process: 'video',
  editorialSample: 'editorialSample',
  plans: 'pricing',
  royalty: 'royaltyCalc',
  testimonials: 'testimonials',
  submit: 'manuscript',
  faq: 'faq',
  blog: 'blog',
  estimate: null,
  contact: 'contact',
  about: 'valueProps',
};
export const HOME_SECTION_ELSEWHERE: Record<string, string> = {
  milestones: 'Admin → Homepage Milestones',
  estimate: 'Admin → Quick Estimate',
};

// Move an item within a list (used by drag & drop and the arrow buttons).
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}
