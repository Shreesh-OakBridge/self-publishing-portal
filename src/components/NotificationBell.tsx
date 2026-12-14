import { useEffect, useRef, useState } from 'react';
import { Bell, MessagesSquare, FileCheck2, LifeBuoy, Package, BookText, IndianRupee, Megaphone, CheckCheck, AlertTriangle } from 'lucide-react';
import { useNotifications, timeAgo, type AppNotification, type NotificationKind } from '../lib/notifications';

const ICONS: Record<NotificationKind, typeof Bell> = {
  general: Megaphone,
  message: MessagesSquare,
  proof: FileCheck2,
  request: LifeBuoy,
  order: Package,
  manuscript: BookText,
  payment: IndianRupee,
};

// Header bell for signed-in authors: unread badge, live list, click → open.
export default function NotificationBell({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { items, unread, enabled, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!enabled) return null;

  const openItem = (n: AppNotification) => {
    if (!n.read_at) markRead([n.id]);
    setOpen(false);
    if (n.link) onNavigate(n.link);
  };

  // Unread important ones float to the top.
  const pin = (n: AppNotification) => (!n.read_at && n.important ? 1 : 0);
  const sorted = [...items].sort((a, b) => pin(b) - pin(a) || b.created_at.localeCompare(a.created_at));

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        className="relative p-2 rounded-full text-gray-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
      >
        <Bell className="w-6 h-6" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[1.25rem] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-[min(24rem,calc(100vw-1.5rem))] bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <p className="font-bold text-gray-900">Notifications</p>
            {unread > 0 && (
              <button onClick={() => markRead()} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline">
                <CheckCheck className="w-4 h-4" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {sorted.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-gray-500">
                <Bell className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                You’re all caught up. Updates from the Cursive team will appear here.
              </div>
            ) : (
              sorted.map((n) => {
                const Icon = n.important ? AlertTriangle : ICONS[n.kind] ?? Bell;
                const unreadItem = !n.read_at;
                return (
                  <button
                    key={n.id}
                    onClick={() => openItem(n)}
                    className={`w-full text-left flex gap-3 px-4 py-3 border-b border-gray-50 last:border-0 transition-colors ${
                      n.important && unreadItem ? 'bg-red-50 hover:bg-red-100' : unreadItem ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                        n.important ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className={`text-sm ${unreadItem ? 'font-bold text-gray-900' : 'font-medium text-gray-700'} break-words`}>
                          {n.important && (
                            <span className="mr-1.5 inline-block align-middle text-[10px] font-bold uppercase tracking-wide bg-red-600 text-white px-1.5 py-0.5 rounded">
                              Important
                            </span>
                          )}
                          {n.title}
                        </span>
                        {unreadItem && <span className="mt-1.5 w-2 h-2 rounded-full bg-amber-600 flex-shrink-0" aria-label="unread" />}
                      </span>
                      {n.body && <span className="block text-xs text-gray-600 mt-0.5 max-h-10 overflow-hidden whitespace-pre-line">{n.body}</span>}
                      <span className="block text-[11px] text-gray-400 mt-1">{timeAgo(n.created_at)}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
