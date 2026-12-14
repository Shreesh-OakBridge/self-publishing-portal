// One look for every Cursive email — matches the Supabase "Confirm sign up"
// template (supabase/email-templates/confirm-signup.html): cream background,
// white card, Cursive wordmark header, amber accents, optional code box,
// pill button, grey footer. Table-based + inline styles for Outlook/Gmail.

export const SITE = 'https://cursivepublishing.com';
const SUPPORT = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';
const FONT = "Calibri,Carlito,'Segoe UI',Arial,sans-serif";

export const escHtml = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escaped text with line breaks kept. */
export const textBlock = (s: unknown) => escHtml(s).replace(/\n/g, '<br>');

/** A body paragraph (pass already-safe HTML). */
export const para = (html: string) =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#4b5563">${html}</p>`;

/** A quoted message (e.g. a team reply or the author's words). */
export const quote = (text: unknown) =>
  `<div style="margin:0 0 18px;padding:14px 16px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:8px;font-size:15px;line-height:1.6;color:#374151">${textBlock(text)}</div>`;

/** Label / value rows in a soft bordered box. Values are escaped unless `raw`. */
export const detailsTable = (rows: [string, unknown][], raw = false) => {
  const body = rows
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:9px 14px;font-size:13px;font-weight:700;color:#92400e;white-space:nowrap;vertical-align:top;${i ? 'border-top:1px solid #f5ead8;' : ''}">${escHtml(k)}</td>` +
        `<td style="padding:9px 14px;font-size:14px;color:#1f2937;vertical-align:top;${i ? 'border-top:1px solid #f5ead8;' : ''}">${raw ? String(v) : textBlock(v)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;border:1px solid #f1e4cf;border-radius:12px;border-collapse:separate;overflow:hidden">${body}</table>`;
};

export interface EmailOptions {
  /** Hidden inbox preview text. */
  preheader?: string;
  heading: string;
  /** e.g. "Hi Rohan," */
  greeting?: string;
  /** Main content (safe HTML — build with para / quote / detailsTable). */
  body?: string;
  /** Big verification-code box. */
  code?: string;
  codeLabel?: string;
  /** Small centred line above the button. */
  ctaNote?: string;
  cta?: { url: string; label: string };
  /** Small grey text under the button. */
  footnote?: string;
  /** Red "IMPORTANT" badge + red card border. */
  important?: boolean;
  /** Internal team email — footer says so instead of "reply to us". */
  internal?: boolean;
}

export function emailHtml(o: EmailOptions): string {
  const border = o.important ? '#fca5a5' : '#f1e4cf';
  const pre = o.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escHtml(o.preheader)}</div>`
    : '';
  const badge = o.important
    ? `<div style="margin:0 0 14px"><span style="display:inline-block;background:#dc2626;color:#ffffff;font-size:12px;font-weight:700;letter-spacing:1px;padding:4px 12px;border-radius:999px">IMPORTANT</span></div>`
    : '';
  const greeting = o.greeting
    ? `<p style="margin:0 0 6px;font-size:15px;color:#6b7280">${escHtml(o.greeting)}</p>`
    : '';
  const code = o.code
    ? `<tr><td align="center" style="padding:0 32px 8px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td align="center" style="background:#fffbeb;border:2px dashed #f59e0b;border-radius:14px;padding:20px 12px">
            <div style="font-size:12px;letter-spacing:2px;color:#92400e;font-weight:700;text-transform:uppercase;margin-bottom:6px">${escHtml(o.codeLabel ?? 'Your verification code')}</div>
            <div style="font-family:'Courier New',Courier,monospace;font-size:36px;letter-spacing:10px;font-weight:700;color:#78350f">${escHtml(o.code)}</div>
          </td>
        </tr></table>
      </td></tr>`
    : '';
  const cta = o.cta
    ? `<tr><td style="padding:16px 32px 0">
        ${o.ctaNote ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#6b7280;text-align:center">${escHtml(o.ctaNote)}</p>` : ''}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
          <td align="center" style="border-radius:999px;background:#b45309">
            <a href="${escHtml(o.cta.url)}" style="display:inline-block;padding:13px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">${escHtml(o.cta.label)}</a>
          </td>
        </tr></table>
      </td></tr>`
    : '';
  const foot = o.footnote
    ? `<p style="margin:0;font-size:13px;line-height:1.6;color:#9ca3af">${escHtml(o.footnote)}</p>`
    : '';
  const footer = o.internal
    ? `Internal notification from cursivepublishing.com ·
       <a href="${SITE}/admin" style="color:#b45309;text-decoration:none">Open admin</a>`
    : `Need help? Reply to this email or write to
       <a href="mailto:${SUPPORT}" style="color:#b45309;text-decoration:none">${SUPPORT}</a><br>
       Cursive Publishing · An Imprint of OakBridge ·
       <a href="${SITE}" style="color:#b45309;text-decoration:none">cursivepublishing.com</a>`;

  return `${pre}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#faf7f2;padding:32px 12px;font-family:${FONT}">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid ${border};border-radius:18px;overflow:hidden">
      <tr><td style="background:#fffbeb;border-bottom:1px solid #f1e4cf;padding:22px 32px">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="background:#c8102e;border-radius:6px;padding:6px 14px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:22px;color:#ffffff;line-height:1">Cursive</td>
          <td style="padding-left:12px;font-size:12px;line-height:1.3;color:#b45309;font-weight:700">An Imprint<br>of OakBridge</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:32px 32px 8px">
        ${badge}${greeting}
        <h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;color:#1f2937">${escHtml(o.heading)}</h1>
        ${o.body ?? ''}
      </td></tr>
      ${code}
      ${cta}
      <tr><td style="padding:24px 32px 28px">${foot}</td></tr>
      <tr><td style="background:#faf7f2;border-top:1px solid #f1e4cf;padding:18px 32px;font-size:12px;line-height:1.6;color:#9ca3af;text-align:center">
        ${footer}
      </td></tr>
    </table>
  </td></tr>
</table>`;
}
