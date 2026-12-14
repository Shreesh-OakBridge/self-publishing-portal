// Supabase Edge Function: notify-lead
//
// Sends an email to the OakBridge team whenever a new row is inserted into
// `publishing_leads`. Trigger it with a Database Webhook (Database -> Webhooks)
// on INSERT of publishing_leads, pointing at this function's URL.
//
// Required secrets (set via: supabase secrets set KEY=value):
//   RESEND_API_KEY   - API key from https://resend.com
//   NOTIFY_TO        - recipient address (e.g. info@cursivepublishing.com)
//   NOTIFY_FROM      - verified sender (e.g. leads@oakbridge.in)
//
// Resend's free tier covers low volume. Any transactional email provider with
// an HTTP API works — only the fetch() call below would change.

import { emailHtml, detailsTable, para, SITE } from '../_shared/emailLayout.ts';

interface Lead {
  full_name?: string;
  email?: string;
  phone?: string;
  manuscript_title?: string;
  genre?: string;
  manuscript_status?: string;
  preferred_plan?: string;
  message?: string;
  sample_path?: string | null;
  created_at?: string;
}

interface WebhookPayload {
  type?: string;
  record?: Lead;
}

Deno.serve(async (req: Request) => {
  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const NOTIFY_TO = Deno.env.get('NOTIFY_TO') ?? 'info@cursivepublishing.com';
    const NOTIFY_FROM = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');

    // Reject callers that don't present the shared secret, so a stranger who
    // discovers this URL can't trigger emails. Configure the Database Webhook
    // to send header `x-webhook-secret: <value>` and set the function secret
    // WEBHOOK_SECRET to the same value.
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
    const lead = payload.record ?? (payload as unknown as Lead);

    const rows: [string, unknown][] = [
      ['Name', lead.full_name],
      ['Email', lead.email],
      ['Phone', lead.phone],
      ['Manuscript', lead.manuscript_title],
      ['Genre', lead.genre],
      ['Status', lead.manuscript_status],
      ['Preferred plan', lead.preferred_plan],
      ['Message', lead.message],
      ['Sample chapter', lead.sample_path ? 'Attached — download from Admin → Leads' : null],
    ];

    const html = emailHtml({
      internal: true,
      preheader: `${lead.full_name ?? 'Someone'} just reached out on cursivepublishing.com`,
      heading: lead.sample_path ? 'New free assessment request' : 'New publishing lead',
      body: para('A new enquiry came in from the website. Reply to this email to answer them directly.') + detailsTable(rows),
      cta: { url: `${SITE}/admin`, label: 'Open Admin → Leads' },
    });

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `Cursive Leads <${NOTIFY_FROM}>`,
        to: [NOTIFY_TO],
        reply_to: lead.email,
        subject: `${lead.sample_path ? 'Free assessment request' : 'New lead'}: ${lead.full_name ?? 'Unknown'}`,
        html,
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      return new Response(JSON.stringify({ error: 'Email send failed', detail }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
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
