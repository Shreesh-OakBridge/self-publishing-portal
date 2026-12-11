// Supabase Edge Function: create-razorpay-order
//
// Called from Checkout (signed-in author) to create a Razorpay order for one
// of THEIR orders. The amount is never taken from the browser: it is worked
// out here from the plan price (CMS override in site_content.pricing, else the
// built-in defaults below), any design add-ons, the coupon (re-checked against
// the coupons table) and 18% GST — and must match the saved order total.
//
// Secrets (supabase secrets set KEY=value): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
// Deploy: supabase functions deploy create-razorpay-order
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Fallback plan prices (₹, before GST) — used only when no pricing override
// has been saved in Admin. Keep in line with src/content/defaults.ts.
const DEFAULT_PLAN_PRICES: Record<string, number> = { Starter: 29999, Elevate: 59999, Professional: 84999 };
const GST_RATE = 0.18;
const num = (p: unknown) => Number(String(p ?? '').replace(/[^0-9.]/g, '')) || 0;
const isQuote = (p: unknown) => !/[0-9]/.test(String(p ?? ''));

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const KEY_ID = Deno.env.get('RAZORPAY_KEY_ID');
    const KEY_SECRET = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!KEY_ID || !KEY_SECRET) return json({ error: 'Razorpay keys not configured' }, 500);

    const { order_id } = await req.json();
    if (!order_id) return json({ error: 'order_id is required' }, 400);

    // Who is asking?
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('authorization') ?? '' } },
    });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: 'Please sign in to pay.' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order } = await admin.from('orders').select('*').eq('id', order_id).maybeSingle();
    if (!order) return json({ error: 'Order not found' }, 404);
    if (order.user_id !== u.user.id) return json({ error: 'Not your order' }, 403);
    if (order.payment_status === 'paid') return json({ error: 'This order is already paid.' }, 409);

    // ── Price the order on the server ──────────────────────────────────
    let planPrice = 0;
    if (order.plan) {
      const { data: pc } = await admin.from('site_content').select('value').eq('key', 'pricing').maybeSingle();
      const plans = (pc?.value as { plans?: { name: string; price: string }[] } | null)?.plans;
      const fromCms = plans?.find((p) => p.name === order.plan);
      if (fromCms && isQuote(fromCms.price)) return json({ error: 'This plan is priced by quote — our team will contact you.' }, 400);
      planPrice = fromCms ? num(fromCms.price) : DEFAULT_PLAN_PRICES[order.plan] ?? 0;
      if (!planPrice) return json({ error: 'Unknown plan price.' }, 400);
    }
    let addOns = 0;
    if (order.customization_id) {
      const { data: c } = await admin.from('book_customizations').select('estimated_price').eq('id', order.customization_id).maybeSingle();
      addOns = Number(c?.estimated_price ?? 0) || 0;
    }
    const subtotal = planPrice + addOns;
    if (subtotal <= 0) return json({ error: 'Nothing to pay for this order.' }, 400);

    let discount = 0;
    if (order.coupon_code) {
      const { data: cp } = await admin.from('coupons').select('*').ilike('code', order.coupon_code).maybeSingle();
      const ok =
        cp &&
        cp.active &&
        (!cp.expires_at || new Date(cp.expires_at) > new Date()) &&
        (!cp.restrict_email || String(cp.restrict_email).toLowerCase() === String(order.email ?? '').toLowerCase()) &&
        !(Number(cp.min_order ?? 0) > 0 && subtotal < Number(cp.min_order));
      if (ok) discount = cp.type === 'amount' ? Math.min(Number(cp.value), subtotal) : Math.round(subtotal * Number(cp.value)) / 100;
    }
    const taxable = Math.max(0, subtotal - discount);
    const total = taxable + Math.round(taxable * GST_RATE);

    // The saved order must agree (to the rupee) with the server's price.
    if (Math.abs(Number(order.amount ?? 0) - total) > 1) {
      console.error('Amount mismatch', { order_id, saved: order.amount, expected: total });
      return json({ error: 'The order total does not match our prices. Please refresh and try again.' }, 409);
    }

    const amt = Math.round(total * 100); // rupees → paise
    const auth = btoa(`${KEY_ID}:${KEY_SECRET}`);
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amt,
        currency: 'INR',
        receipt: order.invoice_number || order_id,
        notes: { order_id, email: order.email ?? '' },
      }),
    });
    const data = await res.json();
    if (!res.ok) return json({ error: data?.error?.description || 'Razorpay order failed' }, 502);

    await admin.from('orders').update({ razorpay_order_id: data.id }).eq('id', order_id);
    return json({ id: data.id, amount: data.amount, currency: data.currency, key_id: KEY_ID });
  } catch (err) {
    console.error('create-razorpay-order error:', err);
    return json({ error: String(err) }, 500);
  }
});
