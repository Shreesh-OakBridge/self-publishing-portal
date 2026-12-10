import type { SupabaseClient } from '@supabase/supabase-js';

// Tax invoice helpers. The PDF is built server-side (notify-order function)
// so the downloaded copy is identical to the one emailed after payment.

export const invoiceReady = (o: { status: string; payment_status?: string | null }) =>
  o.payment_status === 'paid' || ['confirmed', 'in_production', 'shipped', 'completed'].includes(o.status);

async function call(client: SupabaseClient, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke('notify-order', { body });
  if (error) {
    // Surface the function's own message when there is one.
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) msg = (await ctx.json())?.error || msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function downloadInvoice(client: SupabaseClient, orderId: string): Promise<void> {
  const data = (await call(client, { action: 'invoice_pdf', order_id: orderId })) as { pdf: string; filename: string };
  const bytes = Uint8Array.from(atob(data.pdf), (ch) => ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = data.filename || 'invoice.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function emailInvoice(client: SupabaseClient, orderId: string): Promise<void> {
  const data = (await call(client, { action: 'invoice_email', order_id: orderId })) as { ok: boolean; result?: string };
  if (!data.ok) throw new Error(data.result || 'Email could not be sent');
}
