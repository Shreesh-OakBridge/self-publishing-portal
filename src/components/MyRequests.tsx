import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, MessagesSquare, Plus } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { go } from '../lib/basePath';
import { listMyRequests, STATUS_META, REQUEST_TYPES, type SupportRequest } from '../lib/supportRequests';
import RequestDialog from './RequestDialog';

const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

// My Account → My Requests: every request with its live status, the team's
// latest update, and a one-tap way back into the conversation.
export default function MyRequests({ orders }: { orders: { id: string; label: string }[] }) {
  const { user } = useAuth();
  const [items, setItems] = useState<SupportRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      setItems(await listMyRequests(user.id));
      setError('');
    } catch (e) {
      console.error(e);
      setError('Could not load your requests.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const typeLabel = (t: string) => REQUEST_TYPES.find((x) => x.key === t)?.label ?? t;

  return (
    <section>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-5 h-5 text-amber-600" />
          <h2 className="text-xl font-bold text-gray-900">My Requests</h2>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 bg-amber-600 text-white px-4 py-2 rounded-full text-sm font-semibold hover:bg-amber-700"
        >
          <Plus className="w-4 h-4" /> New request
        </button>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Upgrades, issues, questions or changes — your relationship manager replies in your project workspace, and you’ll get an
        email when they do.
      </p>

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border p-6 text-gray-500">No requests yet. Need anything? Tap “New request”.</div>
      ) : (
        <div className="space-y-3">
          {items.map((r) => {
            const st = STATUS_META[r.status];
            return (
              <div key={r.id} className="bg-white rounded-2xl border p-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{r.subject}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      #{r.id.slice(0, 8).toUpperCase()} · {typeLabel(r.type)} · {fmt(r.created_at)}
                      {r.resolved_at && ` · resolved ${fmt(r.resolved_at)}`}
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${st.cls}`}>{st.label}</span>
                </div>
                {r.details && <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{r.details}</p>}
                {r.team_note && (
                  <div className="mt-3 rounded-xl bg-amber-50 border border-amber-100 p-3 text-sm text-gray-700">
                    <span className="font-semibold text-amber-800">Update from your team: </span>
                    {r.team_note}
                  </div>
                )}
                {r.order_id && (
                  <button
                    onClick={() => go(`/project?id=${r.order_id}`)}
                    className={`mt-3 inline-flex items-center gap-1.5 text-sm font-semibold ${
                      r.status === 'waiting_on_author'
                        ? 'bg-red-600 text-white px-4 py-2 rounded-full hover:bg-red-700'
                        : 'text-amber-700 hover:underline'
                    }`}
                  >
                    <MessagesSquare className="w-4 h-4" />
                    {r.status === 'waiting_on_author' ? 'Reply now' : 'Open the conversation'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <RequestDialog
        open={open}
        onClose={() => {
          setOpen(false);
          load();
        }}
        orders={orders}
      />
    </section>
  );
}
