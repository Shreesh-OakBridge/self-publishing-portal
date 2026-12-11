import { useEffect, useState } from 'react';
import { CheckCircle, Loader2, Send, X, MessagesSquare, ListChecks } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { go } from '../lib/basePath';
import { track } from '../lib/track';
import {
  REQUEST_TYPES,
  STATUS_META,
  createRequest,
  isOpenStatus,
  listMyRequests,
  type RequestType,
  type SupportRequest,
} from '../lib/supportRequests';

// One-step request for a signed-in author. Their name, email, plan and order
// are already known, so they only add an optional note. Used for plan
// upgrades (pre-filled) and for general issues / questions / changes.
export default function RequestDialog({
  open,
  onClose,
  orders = [],
  defaultOrderId,
  upgrade,
}: {
  open: boolean;
  onClose: () => void;
  // Orders the author can pick from (general requests).
  orders?: { id: string; label: string }[];
  defaultOrderId?: string | null;
  // Pre-filled plan upgrade.
  upgrade?: { from: string; to: string; orderId: string | null } | null;
}) {
  const { user } = useAuth();
  const [type, setType] = useState<RequestType>(upgrade ? 'upgrade' : 'issue');
  const [orderId, setOrderId] = useState<string>(upgrade?.orderId ?? defaultOrderId ?? orders[0]?.id ?? '');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<SupportRequest | null>(null);
  const [existing, setExisting] = useState<SupportRequest | null>(null);

  // Reset each time it opens; for upgrades, spot an already-open request.
  useEffect(() => {
    if (!open) return;
    setType(upgrade ? 'upgrade' : 'issue');
    setOrderId(upgrade?.orderId ?? defaultOrderId ?? orders[0]?.id ?? '');
    setSubject('');
    setDetails('');
    setError('');
    setDone(null);
    setExisting(null);
    if (upgrade && user) {
      listMyRequests(user.id)
        .then((rs) => setExisting(rs.find((r) => r.type === 'upgrade' && r.to_plan === upgrade.to && isOpenStatus(r.status)) ?? null))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open || !user) return null;

  const fullName =
    (user.user_metadata?.full_name as string) ||
    [user.user_metadata?.first_name, user.user_metadata?.last_name].filter(Boolean).join(' ') ||
    '';

  const submit = async () => {
    const subj = upgrade ? `Upgrade request: ${upgrade.from} → ${upgrade.to}` : subject.trim();
    if (!subj) return setError('Please add a short subject.');
    if (!upgrade && type !== 'question' && !details.trim()) return setError('Please describe what you need, so we can sort it in one go.');
    setBusy(true);
    setError('');
    try {
      const req = await createRequest({
        userId: user.id,
        email: user.email,
        name: fullName,
        orderId: orderId || null,
        type: upgrade ? 'upgrade' : type,
        subject: subj,
        details,
        fromPlan: upgrade?.from ?? null,
        toPlan: upgrade?.to ?? null,
      });
      track('click_event', { label: 'support_request', type: req.type });
      setDone(req);
    } catch (e) {
      console.error(e);
      setError('Could not send your request. Please try again, or message us on WhatsApp.');
    } finally {
      setBusy(false);
    }
  };

  const field =
    'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none';

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="modal-panel bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600" aria-label="Close">
          <X className="w-5 h-5" />
        </button>

        {done ? (
          <div className="text-center py-2">
            <CheckCircle className="w-14 h-14 text-green-600 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-gray-900 mb-1">Request sent</h2>
            <p className="text-xs text-gray-400 mb-3">Request #{done.id.slice(0, 8).toUpperCase()}</p>
            <p className="text-gray-600 mb-5">
              Your relationship manager has it and will reply
              {done.order_id ? ' in your project workspace' : ' by email'} — usually within one working day. You’ll get an email
              when they do.
            </p>
            <div className="grid gap-2">
              {done.order_id && (
                <button
                  onClick={() => go(`/project?id=${done.order_id}`)}
                  className="inline-flex items-center justify-center gap-2 bg-amber-600 text-white py-2.5 rounded-xl font-semibold hover:bg-amber-700"
                >
                  <MessagesSquare className="w-4 h-4" /> Open the conversation
                </button>
              )}
              <button
                onClick={() => go('/account#requests')}
                className="inline-flex items-center justify-center gap-2 border border-gray-300 text-gray-700 py-2.5 rounded-xl font-semibold hover:bg-gray-50"
              >
                <ListChecks className="w-4 h-4" /> Track my requests
              </button>
            </div>
          </div>
        ) : existing ? (
          <div className="text-center py-2">
            <ListChecks className="w-12 h-12 text-amber-600 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-gray-900 mb-2">Already requested</h2>
            <p className="text-gray-600 mb-2">
              You asked to upgrade to <strong>{existing.to_plan}</strong> on{' '}
              {new Date(existing.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}.
            </p>
            <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_META[existing.status].cls}`}>
              {STATUS_META[existing.status].label}
            </span>
            <div className="grid gap-2 mt-5">
              {existing.order_id && (
                <button
                  onClick={() => go(`/project?id=${existing.order_id}`)}
                  className="inline-flex items-center justify-center gap-2 bg-amber-600 text-white py-2.5 rounded-xl font-semibold hover:bg-amber-700"
                >
                  <MessagesSquare className="w-4 h-4" /> Follow up in the conversation
                </button>
              )}
              <button onClick={() => setExisting(null)} className="text-sm text-gray-500 hover:text-gray-700 py-1">
                Send another request anyway
              </button>
            </div>
          </div>
        ) : (
          <>
            <h2 className="text-xl font-bold text-gray-900 mb-1">{upgrade ? `Upgrade to ${upgrade.to}` : 'How can we help?'}</h2>
            <p className="text-sm text-gray-500 mb-4">
              {upgrade
                ? `From ${upgrade.from}. Your relationship manager will confirm what changes and any difference to pay — nothing is charged now.`
                : 'Goes straight to your relationship manager. We already have your details.'}
            </p>

            <div className="space-y-3">
              {!upgrade && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {REQUEST_TYPES.filter((t) => t.key !== 'upgrade').map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setType(t.key)}
                        className={`text-left text-sm px-3 py-2 rounded-xl border-2 ${
                          type === t.key ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-gray-200 text-gray-700 hover:border-amber-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {orders.length > 0 && (
                    <select className={field} value={orderId} onChange={(e) => setOrderId(e.target.value)} aria-label="Which order">
                      {orders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                      <option value="">Not about a specific order</option>
                    </select>
                  )}
                  <input className={field} placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} />
                </>
              )}
              <textarea
                className={`${field} resize-y`}
                rows={4}
                placeholder={upgrade ? 'Anything we should know? (optional)' : 'What happened, and what do you need?'}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            </div>

            {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
            <button
              onClick={submit}
              disabled={busy}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white py-3 rounded-xl font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              {upgrade ? 'Send upgrade request' : 'Send request'}
            </button>
            <p className="text-xs text-gray-400 text-center mt-2">Signed in as {user.email}</p>
          </>
        )}
      </div>
    </div>
  );
}
