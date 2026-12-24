// Sections temporarily hidden from visitors at the client's request
// (Dec 2026 feedback). Flip to true to bring one back — nothing else changes.
export const FEATURES = {
  // "Estimate Your Royalties" — hidden while the royalty methodology is reviewed.
  royaltyCalculator: false,
  // Plans page → "About Our Imprints".
  imprintsSection: false,
};

/**
 * Menu/footer links that point at a hidden feature (e.g. "Royalty Calculator"),
 * at the Blog before its first post is published (pass `hasBlog`), or at
 * Testimonials while there are none (pass `hasTestimonials`).
 */
export function isHiddenLink(
  url: string | undefined,
  opts: { hasBlog?: boolean | null; hasTestimonials?: boolean } = {},
): boolean {
  if (!url) return false;
  // Testimonials: hidden until the first one is added in Admin → Site Content.
  if (/^(\/|#)testimonials\b/i.test(url) && opts.hasTestimonials === false) return true;
  if (!FEATURES.royaltyCalculator && /(^|\/|#)royalty(-calculator)?\b/i.test(url)) return true;
  if (/^(\/|#)blog\b/i.test(url) && opts.hasBlog !== true) return true;
  return false;
}
