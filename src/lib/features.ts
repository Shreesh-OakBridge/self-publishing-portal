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
 * or at the Blog before its first post is published (pass `hasBlog`).
 */
export function isHiddenLink(url: string | undefined, opts: { hasBlog?: boolean | null } = {}): boolean {
  if (!url) return false;
  if (!FEATURES.royaltyCalculator && /(^|\/|#)royalty(-calculator)?\b/i.test(url)) return true;
  if (/^(\/|#)blog\b/i.test(url) && opts.hasBlog !== true) return true;
  return false;
}
