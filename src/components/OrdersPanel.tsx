import { useEffect, useState } from 'react';
import { RefreshCw, AlertCircle, X, MessagesSquare } from 'lucide-react';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import ProjectWorkspace from './ProjectWorkspace';
import ExportMenu from './ExportMenu';
import type { Column } from '../lib/exporters';
import DateRangeFilter, { DateRange, emptyRange, filterByRange } from './DateRangeFilter';
import { useContent } from '../content/ContentProvider';
import { stageLabel } from '../lib/productionStages';
import { SearchBox, SortControl } from './AdminControls';
import { filterBySearch, sortRows, noSort, type SortState } from '../lib/adminFilter';
import { downloadInvoice, emailInvoice, invoiceReady } from '../lib/invoice';

interface Order {
  id: string;
  invoice_number: string | null;
  user_id: string;
  plan: string | null;
  customization_id: string | null;
  amount: number | null;
  discount: number | null;
  coupon_code: string | null;
  royalty_rate: number | null;
  publish_path: string | null;
  language: string | null;
  manuscript_status: string | null;
  status: string;
  payment_status?: string | null;
  production_stage: string | null;
  ship_name: string | null;
  ship_city: string | null;
  ship_state: string | null;
  ship_pincode: string | null;
  ship_phone: string | null;
  created_at: string;
}
interface Author {
  id: string;
  email: string;
  full_name: string | null;
}

const STATUSES = ['pending', 'confirmed', 'in_production', 'shipped', 'completed', 'cancelled'];
const inr = (n: number | null) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
const fmt = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

export default function OrdersPanel() {
  const { projectWorkspace } = useContent();
  const stages = projectWorkspace.stages;
  const [items, setItems] = useState<Order[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState<DateRange>(emptyRange);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortState>(noSort);
  const [invoiceBusy, setInvoiceBusy] = useState<string | null>(null);
  const invoiceAction = async (id: string, kind: 'pdf' | 'email') => {
    setInvoiceBusy(id);
    try {
      if (kind === 'pdf') await downloadInvoice(supabase, id);
      else {
        await emailInvoice(supabase, id);
        alert('Invoice emailed to the customer.');
      }
    } catch (e) {
      alert(`Invoice ${kind === 'pdf' ? 'download' : 'email'} failed: ${(e as Error).message}`);
    } finally {
      setInvoiceBusy(null);
    }
  };
  const [openOrder, setOpenOrder] = useState<Order | null>(null);
  // order_id → count of items awaiting the team (unread author msgs + decisions).
  const [awaiting, setAwaiting] = useState<Record<string, number>>({});

  const loadQueue = async () => {
    const { data } = await supabase.rpc('admin_workspace_queue');
    const map: Record<string, number> = {};
    ((data as { order_id: string; unread_msgs: number; pending_decisions: number }[]) ?? []).forEach((r) => {
      const n = (Number(r.unread_msgs) || 0) + (Number(r.pending_decisions) || 0);
      if (n > 0) map[r.order_id] = n;
    });
    setAwaiting(map);
  };

  const load = async () => {
    setLoading(true);
    setError('');
    const [o, a] = await Promise.all([
      supabase.from('orders').select('*').order('created_at', { ascending: false }),
      supabase.rpc('admin_authors'),
    ]);
    if (o.error) {
      console.error(o.error, a.error);
      setError('Could not load orders. Make sure the orders SQL has been run.');
    } else {
      setItems((o.data as Order[]) ?? []);
      const map: Record<string, Author> = {};
      ((a.data as Author[]) ?? []).forEach((au) => (map[au.id] = au));
      setAuthors(map);
    }
    setLoading(false);
    void loadQueue();
  };

  useEffect(() => {
    load();
  }, []);

  const setStatus = async (id: string, status: string) => {
    setItems((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o)));
    const { error: err } = await supabase.from('orders').update({ status }).eq('id', id);
    if (err) {
      console.error(err);
      alert('Could not update status.');
      load();
    }
  };

  const setStage = async (id: string, production_stage: string) => {
    setItems((prev) => prev.map((o) => (o.id === id ? { ...o, production_stage } : o)));
    const { error: err } = await supabase.from('orders').update({ production_stage }).eq('id', id);
    if (err) {
      console.error(err);
      alert('Could not update production stage.');
      load();
    }
  };

  const columns: Column<Order>[] = [
    { header: 'Date', value: (o) => fmt(o.created_at) },
    { header: 'Customer', value: (o) => o.ship_name || authors[o.user_id]?.full_name || '' },
    { header: 'Email', value: (o) => authors[o.user_id]?.email || '' },
    { header: 'Path', value: (o) => (o.publish_path === 'expert' ? 'Expert' : o.publish_path === 'self' ? 'Self' : '') },
    { header: 'Language', value: (o) => o.language || '' },
    { header: 'Manuscript Status', value: (o) => o.manuscript_status || '' },
    { header: 'Plan', value: (o) => o.plan || '' },
    { header: 'Custom Design', value: (o) => (o.customization_id ? 'Yes' : 'No') },
    { header: 'Royalty %', value: (o) => (o.royalty_rate ?? '') },
    { header: 'Coupon', value: (o) => o.coupon_code || '' },
    { header: 'Discount', value: (o) => o.discount ?? 0 },
    { header: 'Amount (INR)', value: (o) => o.amount ?? 0 },
    { header: 'Production Stage', value: (o) => stageLabel(stages, o.production_stage) },
    { header: 'Status', value: (o) => o.status },
    { header: 'Phone', value: (o) => o.ship_phone || '' },
    { header: 'City', value: (o) => o.ship_city || '' },
    { header: 'State', value: (o) => o.ship_state || '' },
    { header: 'Pincode', value: (o) => o.ship_pincode || '' },
  ];

  const filtered = sortRows(
    filterBySearch(
      filterByRange(items, range, (o) => o.created_at),
      columns,
      search,
      (o) => `${o.id} ${o.invoice_number ?? ''} ${o.user_id} ${authors[o.user_id]?.email ?? ''}`,
    ),
    columns,
    sort,
  );

  if (loading) return <div className="text-center text-gray-500 py-16">Loading orders…</div>;
  if (error)
    return (
      <div className="bg-red-50 border-2 border-red-300 text-red-800 p-4 rounded-xl flex items-center space-x-2">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <span>{error}</span>
      </div>
    );

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <p className="text-gray-600">
          {filtered.length} {filtered.length === 1 ? 'order' : 'orders'}
          {(range.from || range.to) && <span className="text-gray-400"> in range</span>}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <SearchBox value={search} onChange={setSearch} placeholder="Search order/invoice no., email…" />
          <SortControl columns={columns} sort={sort} onChange={setSort} />
          <DateRangeFilter range={range} onChange={setRange} />
          <ExportMenu baseName="orders" title="Orders" columns={columns} rows={filtered} />
          <button
            onClick={load}
            className="flex items-center space-x-2 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center text-gray-500 py-16 bg-white rounded-2xl border">
          {items.length === 0 ? 'No orders yet.' : 'No orders in the selected date range.'}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Ship to</th>
                <th className="px-4 py-3 font-semibold">Stage</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Invoice</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const au = authors[o.user_id];
                return (
                  <tr key={o.id} className="border-b last:border-0 align-top hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmt(o.created_at)}</td>
                    <td className="px-4 py-3 text-gray-700">
                      <div className="font-medium text-gray-900">{o.ship_name || au?.full_name || '—'}</div>
                      {au && (
                        <a href={`mailto:${au.email}`} className="text-amber-700 hover:underline text-xs">
                          {au.email}
                        </a>
                      )}
                      {o.ship_phone && <div className="text-xs text-gray-500">{o.ship_phone}</div>}
                      <button
                        onClick={() => setOpenOrder(o)}
                        className="inline-flex items-center gap-1 text-amber-700 text-xs font-semibold mt-1 hover:underline"
                      >
                        <MessagesSquare className="w-3.5 h-3.5" /> Open workspace
                        {awaiting[o.id] > 0 && (
                          <span className="ml-1 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 bg-red-600 text-white text-[10px] font-bold rounded-full">
                            {awaiting[o.id]}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {o.plan || '—'}
                      {o.customization_id && <div className="text-xs text-gray-400">+ custom design</div>}
                    </td>
                    <td className="px-4 py-3 font-semibold">{inr(o.amount)}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {[o.ship_city, o.ship_state, o.ship_pincode].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={o.production_stage ?? stages[0]?.key ?? ''}
                        onChange={(e) => setStage(o.id, e.target.value)}
                        className="border border-gray-300 rounded-lg px-2 py-1 text-sm focus:border-amber-500 outline-none"
                      >
                        {stages.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={o.status}
                        onChange={(e) => setStatus(o.id, e.target.value)}
                        className="border border-gray-300 rounded-lg px-2 py-1 text-sm focus:border-amber-500 outline-none capitalize"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                      {o.payment_status === 'paid' && <div className="text-[11px] text-green-700 mt-1">Paid online</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs">
                      {o.invoice_number && <div className="font-mono text-gray-500 mb-1">{o.invoice_number}</div>}
                      {invoiceReady(o) ? (
                        <div className="flex flex-col gap-1 items-start">
                          <button
                            disabled={invoiceBusy === o.id}
                            onClick={() => invoiceAction(o.id, 'pdf')}
                            className="text-amber-700 font-semibold hover:underline disabled:opacity-50"
                          >
                            Download PDF
                          </button>
                          <button
                            disabled={invoiceBusy === o.id}
                            onClick={() => invoiceAction(o.id, 'email')}
                            className="text-amber-700 font-semibold hover:underline disabled:opacity-50"
                          >
                            {invoiceBusy === o.id ? 'Working…' : 'Email to customer'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-gray-400">After payment</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {openOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => {
            setOpenOrder(null);
            void loadQueue();
          }}
        >
          <div
            className="bg-gray-50 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b bg-white rounded-t-2xl flex-shrink-0">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wide text-gray-400">Project workspace</p>
                <p className="font-bold text-gray-900 truncate">
                  {openOrder.ship_name || authors[openOrder.user_id]?.full_name || openOrder.id.slice(0, 8)}
                  {openOrder.plan ? ` · ${openOrder.plan}` : ''}
                </p>
              </div>
              <button
                onClick={() => {
                  setOpenOrder(null);
                  void loadQueue();
                }}
                className="text-gray-400 hover:text-gray-600 flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <ProjectWorkspace orderId={openOrder.id} client={supabase} role="team" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
