// Production-timeline estimate shared by Design Your Book (/customize) and
// the Quick Estimate (/planner). Benchmarks (industry sources, rounded):
//  • Copyediting ~5,000–8,000 words per working day → ~25,000 words/week,
//    plus a week for the author to review edits.
//  • Cover design 1–3 weeks (runs alongside editing).
//  • Typesetting ~1–2 weeks; image-heavy / complex layouts take longer.
//  • Proofreading after typesetting ~1–2 weeks.
//  • Printing 5–7 working days, store listing 5–7 working days.
//  • Commissioned illustration: 1–2 days per illustration → ~4–8 weeks.
// Indian self-publishers quote ~30–45 days without editing and 8–10 weeks
// for a full-service book; this model lands in the same range.

export type ImageLevel = 'none' | 'few' | 'many';

export interface TimelineInput {
  words: number;
  images: ImageLevel;
  editing: boolean;
  illustration: boolean;
  colour: boolean;
  hardback: boolean;
  premiumFinish: boolean;
  layout: 'single' | 'double' | 'illustrated' | 'custom' | string;
  ebookOnly: boolean;
}

export interface TimelineStage {
  label: string;
  weeks: number;
}

export interface TimelineEstimate {
  stages: TimelineStage[];
  minWeeks: number;
  maxWeeks: number;
}

const WORDS_PER_EDIT_WEEK = 25000;

export function estimateTimeline(i: TimelineInput): TimelineEstimate {
  const words = Math.max(0, i.words || 0);
  const stages: TimelineStage[] = [];

  stages.push({ label: 'Onboarding & manuscript review', weeks: 1 });

  if (i.editing) {
    const editWeeks = Math.max(1, Math.ceil(words / WORDS_PER_EDIT_WEEK));
    stages.push({ label: 'Editing + your review of the edits', weeks: editWeeks + 1 });
  } else {
    // Cover design is otherwise hidden behind editing.
    stages.push({ label: 'Cover design', weeks: 2 });
  }

  if (i.illustration) stages.push({ label: 'Illustration', weeks: 4 + (i.images === 'many' ? 2 : 0) });

  let typeset = 1;
  if (words > 80000) typeset += 1;
  if (i.layout === 'double') typeset += 1;
  if (i.layout === 'illustrated') typeset += 1;
  if (i.layout === 'custom') typeset += 2;
  if (i.images === 'few') typeset += 1;
  if (i.images === 'many') typeset += 2;
  if (i.colour) typeset += 1;
  stages.push({ label: 'Typesetting & interior design', weeks: typeset });

  stages.push({ label: 'Proofreading & your final approval', weeks: words > 100000 ? 2 : 1 });

  if (i.ebookOnly) {
    stages.push({ label: 'eBook conversion & listing', weeks: 1 });
  } else {
    let print = 2;
    if (i.hardback) print += 1;
    if (i.premiumFinish) print += 1;
    stages.push({ label: 'ISBN, printing & store listing', weeks: print });
  }

  const minWeeks = stages.reduce((n, s) => n + s.weeks, 0);
  const maxWeeks = minWeeks + Math.max(1, Math.ceil(minWeeks * 0.25));
  return { stages, minWeeks, maxWeeks };
}

export const weeksRange = (t: TimelineEstimate) => `${t.minWeeks}–${t.maxWeeks} weeks`;

// 21 → "3 weeks", 7 → "1 week", 10 → "10 days".
export const formatDays = (days: number) =>
  days % 7 === 0 ? `${days / 7} week${days === 7 ? '' : 's'}` : `${days} days`;

// A plan with a fixed turnaround (e.g. Starter = 21 days) overrides the
// calculated estimate; otherwise the calculated weeks range is shown.
export function planTimeline(
  plan: { name: string; turnaroundDays?: number } | null | undefined,
  t: TimelineEstimate,
): { label: string; fixed: boolean; note: string } {
  const days = plan?.turnaroundDays;
  if (plan && days && days > 0) {
    return { label: formatDays(days), fixed: true, note: `Applicable in case of the ${plan.name} plan.` };
  }
  return { label: weeksRange(t), fixed: false, note: '' };
}
