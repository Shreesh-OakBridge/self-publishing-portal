// Supabase Edge Function: notify-order
//
// On a new row in `orders`, emails (1) the customer an order confirmation and
// (2) the OakBridge team a new-order notification. Trigger it with a Database
// Webhook (Database -> Webhooks) on INSERT of `orders`, pointing at this
// function's URL, and add a header `x-webhook-secret: <value>`.
//
// Required secrets (supabase secrets set KEY=value):
//   RESEND_API_KEY   - API key from https://resend.com
//   NOTIFY_TO        - team inbox (e.g. info@cursivepublishing.com)
//   NOTIFY_FROM      - verified sender (e.g. orders@oakbridge.in)
//   WEBHOOK_SECRET   - shared secret matching the webhook header (recommended)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildInvoicePdf, computeTax, invoiceFileName, type InvoiceOrder } from '../_shared/invoice.ts';

// Where customers' replies go (the company inbox).
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') ?? 'info@cursivepublishing.com';

interface Order extends InvoiceOrder {
  id?: string;
  invoice_number?: string | null;
  email?: string;
  author_name?: string | null;
  plan?: string | null;
  customization_id?: string | null;
  publish_path?: string | null;
  language?: string | null;
  manuscript_status?: string | null;
  amount?: number | null;
  discount?: number | null;
  coupon_code?: string | null;
  royalty_rate?: number | null;
  status?: string;
  payment_status?: string | null;
  ship_name?: string | null;
  ship_phone?: string | null;
  ship_address?: string | null;
  ship_city?: string | null;
  ship_state?: string | null;
  ship_pincode?: string | null;
  bill_name?: string | null;
  bill_address?: string | null;
  bill_gst?: string | null;
  created_at?: string;
}

interface WebhookPayload {
  type?: string;
  record?: Order;
}

const esc = (s: unknown) =>
  String(s ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const inr = (n: unknown) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

const row = (label: string, value: unknown) =>
  `<tr><td style="padding:6px 12px;font-weight:600;color:#555">${esc(label)}</td>` +
  `<td style="padding:6px 12px;color:#111">${esc(value)}</td></tr>`;

function summaryTable(o: Order): string {
  const item = o.plan
    ? `Plan: ${o.plan}`
    : o.customization_id
    ? 'Custom book (self-publishing)'
    : '—';
  const path =
    o.publish_path === 'expert' ? 'Expert Publishing' : o.publish_path === 'self' ? 'Self-Publishing' : '';
  const rows = [
    ['Order ID', o.id],
    ['Item', item],
    ['Path', path],
    ['Language', o.language],
    ['Manuscript status', o.manuscript_status],
    o.coupon_code ? ['Coupon', `${o.coupon_code} (−${inr(o.discount)})`] : null,
    ...(() => {
      const t = computeTax(o);
      return [
        ['Taxable value', inr(t.taxable)],
        t.interState ? ['IGST @ 18%', inr(t.igst)] : ['CGST @ 9% + SGST @ 9%', `${inr(t.cgst)} + ${inr(t.sgst)}`],
        ['Total (incl. GST)', inr(o.amount)],
      ] as [string, unknown][];
    })(),
    ['Status', o.status],
    [
      'Ship to',
      [o.ship_name, o.ship_address, o.ship_city, o.ship_state, o.ship_pincode]
        .filter(Boolean)
        .join(', '),
    ],
    o.ship_phone ? ['Phone', o.ship_phone] : null,
  ].filter(Boolean) as [string, unknown][];
  return `<table style="border-collapse:collapse;width:100%">${rows
    .map(([l, v]) => row(l, v))
    .join('')}</table>`;
}

async function sendEmail(opts: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: string }[];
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
      attachments: opts.attachments,
    }),
  });
  if (!res.ok) return { ok: false, detail: await res.text() };
  return { ok: true };
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// Customer confirmation with the PDF tax invoice attached.
async function sendCustomerInvoice(order: Order, apiKey: string, from: string, resend = false) {
  if (!order.email) return 'skipped (no email)';
  let attachments: { filename: string; content: string }[] | undefined;
  try {
    attachments = [{ filename: invoiceFileName(order), content: await buildInvoicePdf(order) }];
  } catch (e) {
    // Never let an invoice failure block the confirmation email.
    console.error('invoice PDF generation failed:', e);
  }
  const html = `
    <div style="font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;max-width:560px">
      <h2 style="color:#b45309">${resend ? 'Your Cursive invoice' : 'Thank you for your order'}</h2>
      <p style="color:#333">Hi ${esc(order.ship_name || 'there')}, ${
        resend ? 'here is a copy of your tax invoice.' : 'we’ve received your order and payment. Our team will be in touch shortly.'
      } Your GST tax invoice is attached as a PDF. Here’s a summary:</p>
      ${summaryTable(order)}
      <p style="color:#888;font-size:12px;margin-top:16px">Cursive — An Imprint of OakBridge · cursivepublishing.com</p>
    </div>`;
  const r = await sendEmail({
    apiKey,
    from: `Cursive <${from}>`,
    to: order.email,
    replyTo: SUPPORT_EMAIL,
    subject: resend
      ? `Your Cursive tax invoice ${order.invoice_number ?? ''}`.trim()
      : 'Your Cursive order is confirmed — invoice attached',
    html,
    attachments,
  });
  if (!r.ok) console.error('customer email failed:', r.detail);
  return r.ok ? 'sent' : r.detail;
}

// Signed-in user (owner of the order, or an admin) asks to download or
// re-email the invoice. Auth is the caller's own Supabase session.
async function handleInvoiceAction(req: Request, body: { action: string; order_id?: string }) {
  const authHeader = req.headers.get('authorization') ?? '';
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData?.user;
  if (!user) return json({ error: 'Please sign in.' }, 401);
  if (!body.order_id) return json({ error: 'order_id is required' }, 400);

  const { data: order } = await admin().from('orders').select('*').eq('id', body.order_id).maybeSingle();
  if (!order) return json({ error: 'Order not found' }, 404);
  const { data: isAdmin } = await userClient.rpc('is_admin');
  if (order.user_id !== user.id && !isAdmin) return json({ error: 'Not allowed' }, 403);
  const confirmed = order.payment_status === 'paid' || ['confirmed', 'in_production', 'shipped', 'completed'].includes(order.status);
  if (!confirmed) return json({ error: 'The tax invoice is available once payment is confirmed.' }, 409);

  if (body.action === 'invoice_pdf') {
    return json({ filename: invoiceFileName(order), pdf: await buildInvoicePdf(order) });
  }
  if (body.action === 'invoice_email') {
    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) return json({ error: 'RESEND_API_KEY not configured' }, 500);
    const result = await sendCustomerInvoice(order, key, Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com', true);
    return json({ ok: result === 'sent', result });
  }
  return json({ error: 'Unknown action' }, 400);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const payload = await req.json();

    // On-demand invoice (download / resend) for a signed-in user.
    if (payload?.action) return await handleInvoiceAction(req, payload);

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const NOTIFY_TO = Deno.env.get('NOTIFY_TO') ?? 'info@cursivepublishing.com';
    const NOTIFY_FROM = Deno.env.get('NOTIFY_FROM') ?? 'info@cursivepublishing.com';
    const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET');

    if (WEBHOOK_SECRET && req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
      return json({ error: 'Unauthorized' }, 401);
    }
    if (!RESEND_API_KEY) {
      console.error('notify-order: RESEND_API_KEY not configured');
      return json({ error: 'RESEND_API_KEY not configured' }, 500);
    }

    const { record } = payload as WebhookPayload;
    const incoming = record ?? (payload as Order);
    if (!incoming?.id) return json({ ok: true, skipped: 'no order id' });

    // Never trust the payload: re-read the order and only email when the
    // database says it is paid (or confirmed by the team).
    const { data: fresh } = await admin().from('orders').select('*').eq('id', incoming.id).maybeSingle();
    const order = (fresh ?? null) as Order | null;
    const paid =
      !!order &&
      (order.payment_status === 'paid' || ['confirmed', 'in_production', 'shipped', 'completed'].includes(order.status ?? ''));
    if (!order || !paid) return json({ ok: true, skipped: 'order not paid yet' });

    // Idempotency: claim the order so the paid email sends only once even if the
    // client verify and the webhook both trigger.
    if (order.id) {
      try {
        const { data: claimed } = await admin()
          .from('orders')
          .update({ invoice_emailed_at: new Date().toISOString() })
          .eq('id', order.id)
          .is('invoice_emailed_at', null)
          .select('id');
        if (!claimed || claimed.length === 0) return json({ ok: true, skipped: 'already emailed' });
      } catch (e) {
        console.error('idempotency claim failed (continuing):', e);
      }
    }

    const results: Record<string, unknown> = {};
    results.customer = await sendCustomerInvoice(order, RESEND_API_KEY, NOTIFY_FROM);

    // If the customer email failed, release the claim so a retry can send it.
    if (results.customer !== 'sent' && order.id) {
      await admin().from('orders').update({ invoice_emailed_at: null }).eq('id', order.id);
    }

    // Team notification
    const a = await sendEmail({
      apiKey: RESEND_API_KEY,
      from: `OakBridge Orders <${NOTIFY_FROM}>`,
      to: NOTIFY_TO,
      replyTo: order.email,
      subject: `New order: ${order.plan || 'Custom book'} — ${inr(order.amount)}`,
      html: `
        <div style="font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;max-width:560px">
          <h2 style="color:#b45309">New order received</h2>
          ${summaryTable(order)}
          <p style="color:#888;font-size:12px;margin-top:16px">Customer: ${esc(order.email)}</p>
        </div>`,
    });
    if (!a.ok) console.error('team email failed:', a.detail);
    results.admin = a.ok ? 'sent' : a.detail;

    console.log('notify-order results', order.id, JSON.stringify(results));
    return json({ ok: true, results });
  } catch (err) {
    console.error('notify-order error:', err);
    return json({ error: String(err) }, 500);
  }
});
