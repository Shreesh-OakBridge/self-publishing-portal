// Supabase Edge Function: notify-manuscript
//
// When an author uploads a manuscript (INSERT on `manuscripts`), send:
//   • a confirmation email to the AUTHOR ("we've received it"), and
//   • a heads-up to the TEAM.
//
// The manuscripts row has no email column, so we look the author up via the
// service role. Trigger with a Database Webhook on INSERT of `manuscripts`,
// with header  x-webhook-secret: <WEBHOOK_SECRET>.
//
// Secrets: RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM, WEBHOOK_SECRET
//          (+ auto SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)
// Deploy:  supabase functions deploy notify-manuscript --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { emailHtml, detailsTable, para, escHtml } from '../_shared/emailLayout.ts';

// Where customers' replies go (the company inbox).
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

const SITE = 'https://cursivepublishing.com';

interface Manuscript {
  id?: string;
  user_id?: string;
  title?: string;
  genre?: string;
  file_name?: string;
  external_url?: string;
  word_count?: number;
}
interface Payload {
  type?: string;
  record?: Manuscript;
}

async function sendEmail(opts: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: opts.from, to: [opts.to], reply_to: opts.replyTo, subject: opts.subject, html: opts.html }),
  });
  return res.ok ? { ok: true } : { ok: false, detail: await res.text() };
}

Deno.serve(async (req: Request) => {
  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const NOTIFY_TO = Deno.env.get('NOTIFY_TO') ?? 'info@cursivepublishing.com';
    const NOTIFY_FROM = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');
    // Trim both sides — a stray space/newline on the pasted header value is the
    // most common cause of a silent 401.
    const gotSecret = (req.headers.get('x-webhook-secret') ?? '').trim();
    if (WEBHOOK_SECRET && gotSecret !== WEBHOOK_SECRET.trim()) {
      console.error(
        `[notify-manuscript] 401: x-webhook-secret ${gotSecret ? 'does not match' : 'header is missing'}. ` +
          `Fix: in the Database Webhook, add header 'x-webhook-secret' with the exact same value as the ` +
          `WEBHOOK_SECRET function secret (no quotes, no trailing spaces).`,
      );
      return new Response(
        JSON.stringify({ error: 'Unauthorized: x-webhook-secret header does not match WEBHOOK_SECRET' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (!RESEND_API_KEY) {
      console.error('[notify-manuscript] RESEND_API_KEY is not set. Fix: supabase secrets set RESEND_API_KEY=...');
      return new Response(JSON.stringify({ error: 'RESEND_API_KEY not configured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payload = (await req.json()) as Payload;
    const rec = payload.record ?? {};
    const title = rec.title || 'your manuscript';

    // Look up the author's email/name via the service role.
    let authorEmail = '';
    let authorName = '';
    if (rec.user_id) {
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data } = await admin.auth.admin.getUserById(rec.user_id);
      authorEmail = data?.user?.email ?? '';
      authorName = (data?.user?.user_metadata?.full_name as string) || '';
    }

    const results: Record<string, unknown> = {};

    // 1) Confirmation to the author.
    if (authorEmail) {
      const html = emailHtml({
        preheader: `Thank you for submitting ${title} — our editorial team will review it soon.`,
        greeting: authorName ? `Hi ${authorName.split(' ')[0]},` : 'Hello,',
        heading: 'We’ve received your manuscript',
        body:
          para(`Thank you for submitting <strong>${escHtml(title)}</strong> to Cursive. Our editorial team will review it and get back to you soon.`) +
          para('You can track its status any time from your account — we’ll also notify you here and under the bell icon when anything changes.'),
        cta: { url: `${SITE}/account`, label: 'Open my account' },
      });
      const r = await sendEmail({
        apiKey: RESEND_API_KEY,
        from: `Cursive <${NOTIFY_FROM}>`,
        to: authorEmail,
        replyTo: SUPPORT_EMAIL,
        subject: 'We’ve received your manuscript',
        html,
      });
      results.author = r.ok ? 'sent' : r.detail;
    }

    // 2) Heads-up to the team.
    const teamHtml = emailHtml({
      internal: true,
      preheader: `${title} — submitted by ${authorName || authorEmail || 'an author'}`,
      heading: 'New manuscript submitted',
      body: detailsTable(
        [
          ['Title', escHtml(title)],
          ['Author', `${escHtml(authorName || '—')}${authorEmail ? ' &lt;' + escHtml(authorEmail) + '&gt;' : ''}`],
          ['Genre', escHtml(rec.genre ?? '—')],
          ['Word count', escHtml(rec.word_count ?? '—')],
          [
            'File',
            rec.file_name
              ? escHtml(rec.file_name)
              : rec.external_url
                ? `<a href="${escHtml(rec.external_url)}" style="color:#b45309">Download link (large file)</a>`
                : '—',
          ],
        ],
        true,
      ),
      cta: { url: `${SITE}/admin`, label: 'Open Admin → Manuscripts' },
    });
    const rt = await sendEmail({
      apiKey: RESEND_API_KEY,
      from: `Cursive <${NOTIFY_FROM}>`,
      to: NOTIFY_TO,
      replyTo: authorEmail || undefined,
      subject: `New manuscript: ${title}`,
      html: teamHtml,
    });
    results.team = rt.ok ? 'sent' : rt.detail;

    // Surface the outcome in the logs so a bad Resend key / unverified sender is obvious.
    if (results.author && results.author !== 'sent') console.error('[notify-manuscript] author email failed:', results.author);
    if (results.team !== 'sent') console.error('[notify-manuscript] team email failed:', results.team);
    console.log('[notify-manuscript] done', { authorEmail: authorEmail || '(none)', results });

    return new Response(JSON.stringify({ ok: true, results }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[notify-manuscript] error:', String(err));
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
