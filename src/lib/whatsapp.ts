import type { SiteContent } from '../content/defaults';

// wa.me link from Content → Footer → whatsapp (falls back to the phone number).
// Null when WhatsApp is switched off in Admin → Navigation or no number is set.
export function whatsappUrl(
  content: Pick<SiteContent, 'footer' | 'navigation'>,
  message = 'Hi Cursive, I would like to know more about publishing my book.',
): string | null {
  if (content.navigation.showWhatsApp === false) return null;
  const number = (content.footer.whatsapp || content.footer.phone || '').replace(/[^0-9]/g, '');
  if (number.length < 8) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
