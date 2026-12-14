// Add-on prices are not shown to customers anywhere on the site (the team
// quotes them). Plan features / comparison cells / notes in the CMS may still
// contain them, e.g. "Add-on (₹3,000)" or "hardback add-on ₹60 per copy", so
// strip the amount at render time: → "Add-on", "hardback add-on".
const AMOUNT =
  /\s*[-–—:]?\s*(?:₹|Rs\.?\s?|INR\s?)\s?[\d,]+(?:\.\d+)?(?:\s*(?:\/|per)\s*[a-z]+)?(?:\s*\+\s*GST)?/gi;

export function hideAddOnPrice(text: string): string {
  if (!text || !/add[\s-]?ons?\b/i.test(text)) return text;
  return text
    .replace(AMOUNT, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Drop sentences that talk about add-on pricing (e.g. "All add-on prices exclude GST.").
export function withoutPriceSentences(text: string): string {
  return (text || '')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/price|₹|cost/i.test(s))
    .join(' ')
    .trim();
}
