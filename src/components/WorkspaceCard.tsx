import { MessagesSquare, ArrowRight, FileCheck2, Mail } from 'lucide-react';
import { go } from '../lib/basePath';
import { useWorkspaces } from '../lib/notifications';

// Prominent entry point to the Project Workspace — the author's direct line to
// the Cursive team (messages, proofs, progress). Shown at the top of the
// author dashboard whenever they have an order.
export default function WorkspaceCard() {
  const { orders, loaded, totalUnread } = useWorkspaces();
  if (!loaded || orders.length === 0) return null;

  const label = (o: (typeof orders)[number]) =>
    `${o.plan || 'Publishing'} plan${o.invoice_number ? ` · ${o.invoice_number}` : ''}`;

  return (
    <section className="mb-5 rounded-2xl border-2 border-amber-300 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-5 bg-gradient-to-r from-amber-50 to-white">
        <span className="relative w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-amber-800 text-white flex items-center justify-center flex-shrink-0">
          <MessagesSquare className="w-6 h-6" />
          {totalUnread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[1.4rem] h-[1.4rem] px-1 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center ring-2 ring-white">
              {totalUnread > 9 ? '9+' : totalUnread}
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-gray-900">Your Project Workspace</h2>
          <p className="text-sm text-gray-600">
            Message your publishing team, review proofs and track progress — all in one place.
            <span className="inline-flex items-center gap-1 ml-1 text-gray-500">
              <Mail className="w-3.5 h-3.5" /> Replies are emailed to you too.
            </span>
          </p>
        </div>
        {orders.length === 1 && (
          <button
            onClick={() => go(`/project?id=${orders[0].id}`)}
            className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-5 py-3 rounded-full font-semibold hover:from-amber-700 hover:to-amber-900 transition-all flex-shrink-0"
          >
            {totalUnread > 0 ? `Open — ${totalUnread} new` : 'Open workspace'} <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {orders.length > 1 && (
        <ul className="divide-y divide-gray-100">
          {orders.map((o) => (
            <li key={o.id}>
              <button
                onClick={() => go(`/project?id=${o.id}`)}
                className="w-full flex items-center justify-between gap-3 px-5 py-3 text-left hover:bg-amber-50 transition-colors"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-gray-900 truncate">{label(o)}</span>
                  <span className="flex flex-wrap gap-2 mt-0.5 text-xs">
                    {o.unread > 0 && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                        <MessagesSquare className="w-3.5 h-3.5" /> {o.unread} new message{o.unread > 1 ? 's' : ''}
                      </span>
                    )}
                    {o.proofs > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                        <FileCheck2 className="w-3.5 h-3.5" /> {o.proofs} proof{o.proofs > 1 ? 's' : ''} to review
                      </span>
                    )}
                    {o.unread + o.proofs === 0 && <span className="text-gray-400">No new updates</span>}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 text-amber-700 flex-shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
