// Supabase Edge Function: assessment
//
// Free manuscript assessment with email verification:
//   1. action "send"       → (bot check) emails a 6-digit code to the visitor
//   2. action "verify"     → checks the code, returns a short-lived signed token
//   3. action "upload-url" → token required: returns a one-time signed upload URL
//                            for the private sample-chapters bucket
//   4. action "submit"     → token required: records the lead (emails the team via
//                            the existing notify-lead webhook)
//
// Anti-abuse: optional Cloudflare Turnstile check on "send" (TURNSTILE_SECRET_KEY),
// rate limits per email and per IP, max 5 tries per code, 10-minute expiry.
//
// Secrets: RESEND_API_KEY, NOTIFY_FROM (sender), optional TURNSTILE_SECRET_KEY,
//          optional ASSESSMENT_SECRET (token signing; defaults to the service key).
// Deploy:  supabase functions deploy assessment
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const CODE_TTL_MIN = 10;
const TOKEN_TTL_MIN = 30;
const ALLOWED_EXT = ['pdf', 'doc', 'docx', 'rtf', 'txt'];

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function sha256(msg: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(msg)));
}
const timingSafeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

async function makeToken(secret: string, email: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ e: email, x: Date.now() + TOKEN_TTL_MIN * 60_000 })));
  return `${payload}.${await hmac(secret, payload)}`;
}
async function readToken(secret: string, token: string): Promise<string | null> {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  if (!timingSafeEqual(sig, await hmac(secret, payload))) return null;
  try {
    const { e, x } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof e === 'string' && Date.now() < x ? e : null;
  } catch {
    return null;
  }
}

async function turnstileOk(token: string | undefined, ip: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY');
  if (!secret) return true; // bot check not configured yet
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  });
  const data = await res.json().catch(() => ({}));
  return !!data.success;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const SECRET = Deno.env.get('ASSESSMENT_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    // ── 1. Send a code ────────────────────────────────────────────────
    if (action === 'send') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return json({ error: 'Please enter a valid email address.' }, 400);
      if (!(await turnstileOk(body.captchaToken, ip))) return json({ error: 'Please complete the “I’m human” check.' }, 400);

      const since15 = new Date(Date.now() - 15 * 60_000).toISOString();
      const sinceHour = new Date(Date.now() - 60 * 60_000).toISOString();
      const { count: perEmail } = await admin.from('email_otps').select('id', { count: 'exact', head: true })
        .ilike('email', email).gte('created_at', since15);
      const { count: perIp } = await admin.from('email_otps').select('id', { count: 'exact', head: true })
        .eq('ip', ip).gte('created_at', sinceHour);
      if ((perEmail ?? 0) >= 3) return json({ error: 'Too many codes requested. Please wait 15 minutes and try again.' }, 429);
      if ((perIp ?? 0) >= 10) return json({ error: 'Too many requests from your network. Please try again later.' }, 429);

      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
      await admin.from('email_otps').insert({
        email,
        purpose: 'assessment',
        code_hash: await sha256(`${SECRET}|${email}|${code}`),
        ip,
        expires_at: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
      });

      const key = Deno.env.get('RESEND_API_KEY');
      if (!key) return json({ error: 'Email is not configured.' }, 500);
      const from = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `Cursive <${from}>`,
          to: [email],
          reply_to: Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com',
          subject: `Your Cursive verification code: ${code}`,
          html: `<div style="font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;max-width:480px">
            <h2 style="color:#b45309;margin:0 0 8px">Verify your email</h2>
            <p style="color:#333">Use this code to send your sample chapter for a free assessment:</p>
            <p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#111;margin:16px 0">${code}</p>
            <p style="color:#666;font-size:13px">It expires in ${CODE_TTL_MIN} minutes. If you didn’t request it, you can ignore this email.</p>
            <p style="color:#888;font-size:12px;margin-top:16px">Cursive — An Imprint of OakBridge · cursivepublishing.com</p></div>`,
        }),
      });
      if (!r.ok) {
        console.error('OTP email failed:', await r.text());
        return json({ error: 'Could not send the code. Please try again.' }, 502);
      }
      return json({ ok: true });
    }

    // ── 2. Verify the code ────────────────────────────────────────────
    if (action === 'verify') {
      const email = String(body.email || '').trim().toLowerCase();
      const code = String(body.code || '').replace(/\D/g, '');
      if (!EMAIL_RE.test(email) || code.length !== 6) return json({ error: 'Enter the 6-digit code from the email.' }, 400);
      const { data: row } = await admin.from('email_otps').select('*')
        .ilike('email', email).eq('purpose', 'assessment').is('consumed_at', null)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!row || new Date(row.expires_at) < new Date()) return json({ error: 'That code has expired. Please request a new one.' }, 400);
      if (row.attempts >= 5) return json({ error: 'Too many wrong attempts. Please request a new code.' }, 429);
      const ok = timingSafeEqual(row.code_hash, await sha256(`${SECRET}|${email}|${code}`));
      if (!ok) {
        await admin.from('email_otps').update({ attempts: row.attempts + 1 }).eq('id', row.id);
        return json({ error: 'That code isn’t right. Please check the email and try again.' }, 400);
      }
      await admin.from('email_otps').update({ consumed_at: new Date().toISOString() }).eq('id', row.id);
      return json({ ok: true, token: await makeToken(SECRET, email) });
    }

    // Everything below needs a verified-email token.
    const verifiedEmail = await readToken(SECRET, body.token);
    if (!verifiedEmail) return json({ error: 'Your email verification has expired. Please verify again.' }, 401);

    // ── 3. Signed upload URL ──────────────────────────────────────────
    if (action === 'upload-url') {
      const ext = String(body.ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!ALLOWED_EXT.includes(ext)) return json({ error: 'Please attach a PDF or Word file.' }, 400);
      const path = `incoming/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const { data, error } = await admin.storage.from('sample-chapters').createSignedUploadUrl(path);
      if (error || !data) return json({ error: 'Could not prepare the upload.' }, 500);
      return json({ path, token: data.token });
    }

    // ── 4. Record the request ─────────────────────────────────────────
    if (action === 'submit') {
      const path = String(body.path || '');
      if (!/^incoming\/[\w.-]+$/.test(path)) return json({ error: 'Missing file.' }, 400);
      const folder = await admin.storage.from('sample-chapters').list('incoming', { search: path.slice('incoming/'.length), limit: 1 });
      if (!folder.data?.length) return json({ error: 'The file did not upload. Please try again.' }, 400);
      const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n) || null;
      const { error } = await admin.from('publishing_leads').insert([
        {
          full_name: clip(body.name, 120) || 'Website visitor',
          email: verifiedEmail,
          phone: clip(body.phone, 30),
          manuscript_title: clip(body.title, 200),
          genre: clip(body.genre, 80),
          manuscript_status: 'sample chapter',
          preferred_plan: '',
          message: `Free manuscript assessment request (email verified) — sample file: ${clip(body.fileName, 200) ?? ''}`,
          sample_path: path,
        },
      ]);
      if (error) {
        console.error('lead insert failed:', error);
        return json({ error: error.message.includes('Too many') ? error.message : 'Could not send your request.' }, 400);
      }
      return json({ ok: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (err) {
    console.error('assessment error:', err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
