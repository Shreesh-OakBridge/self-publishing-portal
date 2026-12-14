// Supabase Edge Function: notify-user
//
// Emails an author about a notification row (bell icon) when send_email = true.
// Trigger with a Database Webhook (header x-webhook-secret: <WEBHOOK_SECRET>):
//   - notifications : INSERT
//
// Secrets: RESEND_API_KEY, NOTIFY_FROM, WEBHOOK_SECRET, (optional) SUPPORT_EMAIL
//          (+ auto SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)
// Deploy: supabase functions deploy notify-user --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { emailHtml, para, quote, textBlock, SITE } from '../_shared/emailLayout.ts';
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  try {
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');
    if (WEBHOOK_SECRET && req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const key = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    if (!key) return json({ error: 'RESEND_API_KEY missing' }, 500);

    const payload = await req.json();
    const n = payload?.record as Record<string, unknown> | undefined;
    if (payload?.type !== 'INSERT' || payload?.table !== 'notifications' || !n) return json({ ok: true, skipped: 'not a new notification' });
    if (!n.send_email) return json({ ok: true, skipped: 'in-app only' });

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: u } = await admin.auth.admin.getUserById(String(n.user_id));
    const to = u?.user?.email || (u?.user?.user_metadata?.email as string | undefined);
    if (!to) {
      await admin.from('notifications').update({ email_error: 'No email on account' }).eq('id', n.id);
      return json({ ok: false, error: 'no email' });
    }
    const name = (u?.user?.user_metadata?.first_name as string | undefined) || '';
    const important = !!n.important;
    const link = typeof n.link === 'string' && n.link.startsWith('/') ? `${SITE}${n.link}` : `${SITE}/account`;
    const html = emailHtml({
      preheader: String(n.body ?? n.title).slice(0, 140),
      important,
      greeting: name ? `Hi ${name},` : 'Hello,',
      heading: String(n.title),
      body: n.body ? (important ? quote(n.body) : para(textBlock(n.body))) : '',
      cta: { url: link, label: 'Open in your account' },
      footnote: 'You’ll also find this under the bell icon when you log in.',
    });

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `Cursive <${from}>`,
        to: [to],
        reply_to: SUPPORT_EMAIL,
        subject: `${important ? 'Important: ' : ''}${String(n.title)}`,
        html,
        ...(important ? { headers: { 'X-Priority': '1', Importance: 'high' } } : {}),
      }),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      await admin.from('notifications').update({ email_error: detail }).eq('id', n.id);
      return json({ ok: false, error: detail });
    }
    await admin.from('notifications').update({ emailed_at: new Date().toISOString(), email_error: null }).eq('id', n.id);
    return json({ ok: true, sent: to });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
