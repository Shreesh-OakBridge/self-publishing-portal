// Supabase Edge Function: notify-workspace
//
// Emails the other party when a project message or proof event happens.
// Trigger with Database Webhooks (with header x-webhook-secret: <WEBHOOK_SECRET>):
//   - project_messages : INSERT
//   - project_proofs   : INSERT, UPDATE
//
// Secrets: RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM, WEBHOOK_SECRET
//          (+ auto SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)
// Deploy: supabase functions deploy notify-workspace --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { emailHtml, para, quote } from '../_shared/emailLayout.ts';

// Where customers' replies go (the company inbox).
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

const SITE = 'https://cursivepublishing.com';

interface Payload {
  type?: 'INSERT' | 'UPDATE' | 'DELETE';
  table?: string;
  record?: Record<string, unknown>;
  old_record?: Record<string, unknown> | null;
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function sendEmail(opts: { apiKey: string; from: string; to: string; subject: string; html: string; replyTo?: string }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: opts.from, to: [opts.to], reply_to: opts.replyTo, subject: opts.subject, html: opts.html }),
  });
  return res.ok ? { ok: true } : { ok: false, detail: await res.text() };
}

// Same branded layout as every Cursive email (see _shared/emailLayout.ts).
const wrap = (title: string, bodyHtml: string, ctaUrl: string, ctaLabel: string, internal = false) =>
  emailHtml({
    heading: title,
    body: bodyHtml,
    cta: { url: ctaUrl, label: ctaLabel },
    internal,
    footnote: internal ? undefined : 'Reply inside your Project Workspace so your whole team sees it — you’ll get an email whenever we respond.',
  });

Deno.serve(async (req: Request) => {
  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const NOTIFY_TO = Deno.env.get('NOTIFY_TO') ?? 'info@cursivepublishing.com';
    const NOTIFY_FROM = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');
    if (WEBHOOK_SECRET && req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    if (!RESEND_API_KEY) return new Response(JSON.stringify({ error: 'RESEND_API_KEY missing' }), { status: 500 });

    const payload = (await req.json()) as Payload;
    const rec = payload.record ?? {};
    const orderId = rec.order_id as string | undefined;
    if (!orderId) return new Response(JSON.stringify({ ok: true, skipped: 'no order_id' }), { status: 200 });

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order } = await admin
      .from('orders')
      .select('email, invoice_number, plan, ship_name')
      .eq('id', orderId)
      .single();

    const authorEmail = (order?.email as string) || '';
    const projectLabel = (order?.plan as string) || 'your project';
    const authorLink = `${SITE}/project?id=${orderId}`;
    const adminLink = `${SITE}/admin`;

    let result: unknown = 'no-op';

    if (payload.table === 'project_messages' && payload.type === 'INSERT') {
      const role = rec.sender_role as string;
      const body = quote(rec.body);
      if (role === 'team' && authorEmail) {
        const r = await sendEmail({
          apiKey: RESEND_API_KEY, from: `Cursive <${NOTIFY_FROM}>`, to: authorEmail, replyTo: SUPPORT_EMAIL,
          subject: 'New message about your Cursive project',
          html: wrap(`A message from the Cursive team`, body, authorLink, 'Open your project'),
        });
        result = r.ok ? 'sent to author' : r.detail;
      } else if (role === 'author') {
        const r = await sendEmail({
          apiKey: RESEND_API_KEY, from: `Cursive Workspace <${NOTIFY_FROM}>`, to: NOTIFY_TO, replyTo: authorEmail || undefined,
          subject: `New author message — ${order?.invoice_number || projectLabel}`,
          html: wrap(`New message from ${order?.ship_name || 'an author'}`, body, adminLink, 'Open Admin → Workspace', true),
        });
        result = r.ok ? 'sent to team' : r.detail;
      }
    } else if (payload.table === 'project_proofs') {
      if (payload.type === 'INSERT' && authorEmail) {
        const r = await sendEmail({
          apiKey: RESEND_API_KEY, from: `Cursive <${NOTIFY_FROM}>`, to: authorEmail, replyTo: SUPPORT_EMAIL,
          subject: 'A new proof is ready for your review',
          html: wrap(
            'A new proof is ready',
            para(`We’ve shared a new proof for your review: <strong>${esc(rec.title)}</strong>.`) +
              para('Please open your project to approve it or request changes.'),
            authorLink, 'Review the proof',
          ),
        });
        result = r.ok ? 'proof -> author' : r.detail;
      } else if (payload.type === 'UPDATE') {
        const oldStatus = (payload.old_record?.status as string) ?? '';
        const newStatus = (rec.status as string) ?? '';
        if (oldStatus !== newStatus && (newStatus === 'approved' || newStatus === 'changes_requested')) {
          const verb = newStatus === 'approved' ? 'approved' : 'requested changes on';
          const comment = rec.author_comment ? quote(rec.author_comment) : '';
          const r = await sendEmail({
            apiKey: RESEND_API_KEY, from: `Cursive Workspace <${NOTIFY_FROM}>`, to: NOTIFY_TO, replyTo: authorEmail || undefined,
            subject: `Author ${verb} a proof — ${order?.invoice_number || projectLabel}`,
            html: wrap(`Author ${verb}: ${String(rec.title ?? '')}`, comment, adminLink, 'Open Admin → Workspace', true),
          });
          result = r.ok ? 'decision -> team' : r.detail;
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
