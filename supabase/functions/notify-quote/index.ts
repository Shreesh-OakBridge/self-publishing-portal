// Supabase Edge Function: notify-quote
//
// On a new row in `quotes`, emails (1) the customer a "we received your request"
// confirmation and (2) the team a new-quote notification. Trigger it with a
// Database Webhook (Database -> Webhooks) on INSERT of `quotes`, pointing at
// this function's URL, with a header `x-webhook-secret: <value>`.
//
// Required secrets (supabase secrets set KEY=value):
//   RESEND_API_KEY   - API key from https://resend.com
//   NOTIFY_TO        - team inbox (e.g. info@cursivepublishing.com)
//   NOTIFY_FROM      - verified sender (e.g. quotes@oakbridge.in)
//   WEBHOOK_SECRET   - shared secret matching the webhook header (recommended)

import { emailHtml, detailsTable, para, SITE } from '../_shared/emailLayout.ts';

// Where customers' replies go (the company inbox).
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

interface Quote {
  id?: string;
  email?: string | null;
  name?: string | null;
  phone?: string | null;
  message?: string | null;
  book_size?: string | null;
  binding?: string | null;
  interior_color?: string | null;
  paper_type?: string | null;
  cover_design?: string | null;
  layout_option?: string | null;
  estimated_price?: number | null;
  status?: string | null;
  created_at?: string | null;
}

interface WebhookPayload {
  type?: string;
  record?: Quote;
}

const inr = (n: unknown) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

// Customers never see prices for add-ons / customizations — only the team does.
function summaryTable(q: Quote, forTeam: boolean): string {
  const config = [q.book_size, q.binding, q.interior_color, q.paper_type, q.cover_design, q.layout_option]
    .filter(Boolean)
    .join(' · ');
  const rows = [
    ['Quote ID', q.id],
    ['Name', q.name],
    ['Phone', q.phone],
    ['Configuration', config],
    forTeam ? ['Estimated price', inr(q.estimated_price)] : null,
    q.message ? ['Message', q.message] : null,
  ].filter(Boolean) as [string, unknown][];
  return detailsTable(rows);
}

async function sendEmail(opts: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean; detail?: string }> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: opts.from,
      to: [opts.to],
      reply_to: opts.replyTo,
      subject: opts.subject,
      html: opts.html,
    }),
  });
  if (!res.ok) return { ok: false, detail: await res.text() };
  return { ok: true };
}

Deno.serve(async (req: Request) => {
  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const NOTIFY_TO = Deno.env.get('NOTIFY_TO') ?? 'info@cursivepublishing.com';
    const NOTIFY_FROM = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');

    if (WEBHOOK_SECRET && req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: 'RESEND_API_KEY not configured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payload = (await req.json()) as WebhookPayload;
    const quote = payload.record ?? (payload as unknown as Quote);
    const results: Record<string, unknown> = {};

    // 1) Customer confirmation
    if (quote.email) {
      const html = emailHtml({
        preheader: 'Thanks — our team will get back to you with a tailored quote shortly.',
        greeting: `Hi ${quote.name || 'there'},`,
        heading: 'We’ve received your quote request',
        body:
          para('Thanks for your interest in publishing with Cursive. Our team will review your configuration and get back to you with a tailored quote shortly. Here’s what you sent:') +
          summaryTable(quote, false),
        cta: { url: `${SITE}/plans`, label: 'Explore our plans' },
      });
      const r = await sendEmail({
        apiKey: RESEND_API_KEY,
        from: `Cursive <${NOTIFY_FROM}>`,
        to: quote.email,
        replyTo: SUPPORT_EMAIL,
        subject: 'Your Cursive quote request',
        html,
      });
      results.customer = r.ok ? 'sent' : r.detail;
    } else {
      results.customer = 'skipped (no email)';
    }

    // 2) Admin notification
    const adminHtml = emailHtml({
      internal: true,
      preheader: `${quote.name || 'A customer'} asked for a quote`,
      heading: 'New quote request',
      body: summaryTable(quote, true) + para(`Customer email: ${quote.email ? quote.email.replace(/</g, '&lt;') : '—'}`),
      cta: { url: `${SITE}/admin`, label: 'Open Admin → Quotes' },
    });
    const a = await sendEmail({
      apiKey: RESEND_API_KEY,
      from: `Cursive Quotes <${NOTIFY_FROM}>`,
      to: NOTIFY_TO,
      replyTo: quote.email ?? undefined,
      subject: `New quote request — ${quote.name || 'customer'} (est. ${inr(quote.estimated_price)})`,
      html: adminHtml,
    });
    results.admin = a.ok ? 'sent' : a.detail;

    return new Response(JSON.stringify({ ok: true, results }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
