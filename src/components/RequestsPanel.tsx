import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, AlertCircle, MessagesSquare, X, Mail, ArrowUpRight, Send } from 'lucide-react';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import ProjectWorkspace from './ProjectWorkspace';
import { SearchBox } from './AdminControls';
import { STATUS_META, REQUEST_TYPES, type SupportRequest, type RequestStatus } from '../lib/supportRequests';

// Admin → Requests: plan upgrades, issues, questions and changes from signed-in
// authors. Triage by status/type, reply in one place (posts to the order's
// workspace thread, which emails the author), update the status the author
// sees, and open the full workspace when needed.

interface Author {
  id: string;
  email: string;
  full_name: string | null;
}
interface OrderLite {
  id: string;
  plan: string | null;
  invoice_number: string | null;
}

const STATUSES: RequestStatus[] = ['open', 'in_progress', 'waiting_on_author', 'resolved', 'closed'];
const TEAM_LABEL: Record<RequestStatus, string> = {
  open: 'New',
  in_progress: 'In progress',
  waiting_on_author: 'Waiting on author',
  resolved: 'Resolved',
  closed: 'Closed',
};
const ago = (d: string) => {
  const h = Math.round((Date.now() - new Date(d).getTime()) / 36e5);
  return h < 1 ? 'just now' : h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export default function RequestsPanel() {
  const [items, setItems] = useState<SupportRequest[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [orders, setOrders] = useState<Record<string, OrderLite>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<'active' | RequestStatus | 'all'>('active');
  const [type, setType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    const [r, a, o] = await Promise.all([
      supabase.from('support_requests').select('*').order('created_at', { ascending: false }),
      supabase.rpc('admin_authors'),
      supabase.from('orders').select('id, plan, invoice_number'),
    ]);
    if (r.error) {
      console.error(r.error);
      setError('Could not load requests. Make sure the support_requests SQL has been run.');
    } else {
      setItems((r.data as SupportRequest[]) ?? []);
      const am: Record<string, Author> = {};
      ((a.data as Author[]) ?? []).forEach((x) => (am[x.id] = x));
      setAuthors(am);
      const om: Record<string, OrderLite> = {};
      ((o.data as OrderLite[]) ?? []).forEach((x) => (om[x.id] = x));
      setOrders(om);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const patch = async (id: string, p: Partial<SupportRequest>) => {
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error: err } = await supabase.from('support_requests').update(p).eq('id', id);
    if (err) {
      console.error(err);
      alert('Could not save.');
      load();
    }
  };

  // Reply: post into the order's workspace (emails the author) and show it as
  // the latest update on their request; move the status along.
  const sendReply = async (r: SupportRequest, nextStatus: RequestStatus) => {
    const text = (reply[r.id] ?? '').trim();
    if (!text) return;
    setBusy(r.id);
    try {
      if (r.order_id) {
        const { data: s } = await supabase.auth.getSession();
        const { error: mErr } = await supabase.from('project_messages').insert({
          order_id: r.order_id,
          sender_role: 'team',
          sender_id: s.session?.user.id,
          body: `Re: ${r.subject}\n\n${text}`,
        });
        if (mErr) throw mErr;
      }
      await patch(r.id, { team_note: text, status: nextStatus });
      setReply((x) => ({ ...x, [r.id]: '' }));
    } catch (e) {
      console.error(e);
      alert('Could not send the reply.');
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => {
    const m: Record<string, number> = { active: 0, all: items.length };
    for (const s of STATUSES) m[s] = 0;
    for (const r of items) {
      m[r.status] += 1;
      if (r.status !== 'resolved' && r.status !== 'closed') m.active += 1;
    }
    return m;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (view === 'active' && (r.status === 'resolved' || r.status === 'closed')) return false;
      if (view !== 'active' && view !== 'all' && r.status !== view) return false;
      if (type !== 'all' && r.type !== type) return false;
      if (!q) return true;
      const au = authors[r.user_id];
      return [r.subject, r.details, r.from_plan, r.to_plan, au?.email, au?.full_name, r.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [items, view, type, search, authors]);

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-sm font-semibold ${active ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'}`;

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Requests from signed-in authors. Replying posts into the order’s workspace (the author gets an email) and updates what
        they see in My Account → My Requests.
      </p>

      <div className="flex flex-wrap gap-2">
        {(['active', ...STATUSES, 'all'] as const).map((s) => (
          <button key={s} onClick={() => setView(s)} className={chip(view === s)}>
            {s === 'active' ? 'Needs action' : s === 'all' ? 'All' : TEAM_LABEL[s]} ({counts[s] ?? 0})
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search author, subject, plan, #id…" />
        <select value={type} onChange={(e) => setType(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="all">All types</option>
          {REQUEST_TYPES.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-600 hover:bg-gray-50">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 text-red-800 text-sm">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="text-gray-500 py-10 text-center">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="text-center text-gray-500 py-16 bg-white rounded-2xl border">Nothing here — all caught up.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => {
            const au = authors[r.user_id];
            const ord = r.order_id ? orders[r.order_id] : null;
            const isUpgrade = r.type === 'upgrade';
            return (
              <div key={r.id} className={`bg-white rounded-2xl border p-4 ${r.priority === 'high' && r.status === 'open' ? 'border-red-300' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {isUpgrade && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-gradient-to-r from-orange-500 to-red-500 text-white">
                          <ArrowUpRight className="w-3 h-3" /> UPGRADE {r.from_plan} → {r.to_plan}
                        </span>
                      )}
                      {r.priority === 'high' && !isUpgrade && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">ISSUE</span>
                      )}
                      <span className="font-semibold text-gray-900">{r.subject}</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      #{r.id.slice(0, 8).toUpperCase()} · {au?.full_name || au?.email || 'Author'}
                      {au?.email && (
                        <>
                          {' · '}
                          <a href={`mailto:${au.email}`} className="text-amber-700 hover:underline inline-flex items-center gap-0.5">
                            <Mail className="w-3 h-3" /> {au.email}
                          </a>
                        </>
                      )}
                      {ord && ` · ${ord.plan ?? 'Order'}${ord.invoice_number ? ` (${ord.invoice_number})` : ''}`} · {ago(r.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_META[r.status].cls}`}>Author sees: {STATUS_META[r.status].label}</span>
                    <select
                      value={r.status}
                      onChange={(e) => patch(r.id, { status: e.target.value as RequestStatus })}
                      className="border border-gray-300 rounded-lg px-2 py-1 text-sm"
                      aria-label="Status"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {TEAM_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {r.details && <p className="text-sm text-gray-700 mt-2 whitespace-pre-line">{r.details}</p>}
                {r.team_note && (
                  <p className="text-xs text-gray-500 mt-2">
                    <span className="font-semibold">Last update sent:</span> {r.team_note}
                  </p>
                )}

                {r.status !== 'closed' && (
                  <div className="mt-3 flex flex-col sm:flex-row gap-2">
                    <textarea
                      rows={2}
                      value={reply[r.id] ?? ''}
                      onChange={(e) => setReply((x) => ({ ...x, [r.id]: e.target.value }))}
                      placeholder={
                        isUpgrade
                          ? 'e.g. Happy to upgrade you — the difference is ₹X + GST. Shall I send the payment link?'
                          : 'Reply to the author…'
                      }
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 outline-none resize-y"
                    />
                    <div className="flex sm:flex-col gap-2">
                      <button
                        disabled={busy === r.id || !(reply[r.id] ?? '').trim()}
                        onClick={() => sendReply(r, 'waiting_on_author')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-40"
                        title="Send and mark as waiting for the author"
                      >
                        <Send className="w-4 h-4" /> Reply
                      </button>
                      <button
                        disabled={busy === r.id || !(reply[r.id] ?? '').trim()}
                        onClick={() => sendReply(r, 'resolved')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-green-600 text-green-700 text-sm font-semibold hover:bg-green-50 disabled:opacity-40"
                      >
                        Reply &amp; resolve
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-2 flex gap-4 text-sm">
                  {r.order_id && (
                    <button onClick={() => setWorkspace(r.order_id)} className="inline-flex items-center gap-1 text-amber-700 font-semibold hover:underline">
                      <MessagesSquare className="w-4 h-4" /> Open workspace
                    </button>
                  )}
                  {!r.order_id && <span className="text-xs text-gray-400">No order linked — your reply is saved as their update; email them for anything longer.</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {workspace && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setWorkspace(null)}>
          <div className="bg-gray-50 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b bg-white">
              <h3 className="font-bold text-gray-900">Project workspace</h3>
              <button onClick={() => setWorkspace(null)} className="text-gray-400 hover:text-gray-600" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              <ProjectWorkspace orderId={workspace} client={supabase} role="team" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
