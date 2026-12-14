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

const SITE = 'https://cursivepublishing.com';
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
    const body = esc(n.body).replace(/\n/g, '<br>');

    const html = `
      <div style="margin:0;padding:24px;background:#faf7f2;font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;color:#1f2937">
        <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid ${important ? '#fca5a5' : '#f1e4cf'};border-radius:16px;padding:28px">
          ${important ? '<p style="margin:0 0 14px;display:inline-block;background:#dc2626;color:#fff;font-size:12px;font-weight:700;letter-spacing:.5px;padding:4px 10px;border-radius:999px">IMPORTANT</p>' : ''}
          <p style="margin:0 0 6px;color:#6b7280;font-size:14px">${name ? `Hi ${esc(name)},` : 'Hello,'}</p>
          <h2 style="margin:0 0 12px;color:#92400e;font-size:20px">${esc(n.title)}</h2>
          ${body ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#374151">${body}</p>` : ''}
          <p style="margin:0 0 8px">
            <a href="${link}" style="display:inline-block;background:#b45309;color:#fff;padding:11px 22px;border-radius:999px;text-decoration:none;font-weight:700">Open in your account</a>
          </p>
          <p style="margin:18px 0 0;color:#9ca3af;font-size:12px">You can also see this under the bell icon when you log in. Reply to this email or write to ${esc(SUPPORT_EMAIL)} with any questions.<br>Cursive — An Imprint of OakBridge · cursivepublishing.com</p>
        </div>
      </div>`;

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
