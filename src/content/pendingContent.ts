import type { SiteContent } from './defaults';

// ─────────────────────────────────────────────────────────────────────────────
// Client feedback round (Bhupendra, Dec 2026) — text changes that live in the
// CMS. Until the client approves, they are shown ONLY on preview / test
// deployments (any host other than cursivepublishing.com), so the live site is
// untouched. At go-live, run supabase/manual/2026-12_feedback_content.sql,
// which writes the same text into the CMS — after that this patch is a no-op.
// ─────────────────────────────────────────────────────────────────────────────

export const INTRO_TEXT =
  "At Cursive Publishing, we help authors turn their ideas and manuscripts into professionally published books. Backed by OakBridge Publishing's years of industry experience, we provide end-to-end self-publishing solutions, guiding you through every step of the journey—from manuscript to finished book.";
export const HERO_CTA = 'Start Your Publishing Journey Today';
export const EXPERIENCE_TEXT =
  'With decades of collective experience, our founders bring deep industry knowledge and publishing expertise to every project, ensuring your book receives the professional attention it deserves.';

const isProductionHost = () =>
  typeof window !== 'undefined' && /^(www\.)?cursivepublishing\.com$/i.test(window.location.hostname);

export function applyPendingContent(c: SiteContent): SiteContent {
  if (typeof window === 'undefined' || isProductionHost()) return c;
  return {
    ...c,
    hero: {
      ...c.hero,
      subheading: INTRO_TEXT,
      primaryCta: HERO_CTA,
      cards: c.hero.cards.map((card) =>
        /30\+?\s*years/i.test(card.title) ? { ...card, description: EXPERIENCE_TEXT } : card,
      ),
    },
    milestones: {
      ...c.milestones,
      subheading: c.milestones.subheading.replace(/(?:a\s+)?typical\s+60,?000[- ]word book/i, 'a typical 150-page book'),
      steps: c.milestones.steps.map((s) => ({ ...s, desc: s.desc.replace(/\btypesetting\b/gi, 'designing') })),
    },
  };
}
