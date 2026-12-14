import { useEffect, useMemo, useState } from 'react';
import { Send, RefreshCw, AlertTriangle, Mail, CheckCircle2, Clock, XCircle, Eye } from 'lucide-react';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import { SearchBox } from './AdminControls';

// Admin → Notifications: send an update to one author. It appears under their
// bell icon instantly and (optionally) goes to their inbox. "Important" pins it
// to the top in red and always emails it with an "Important:" subject.
// Automatic notifications (messages, proofs, request/order/manuscript updates)
// are listed here too, so the team can see what each author was told.

interface Author {
  id: string;
  email: string | null;
  full_name: string | null;
}
interface Row {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  important: boolean;
  send_email: boolean;
  emailed_at: string | null;
  email_error: string | null;
  read_at: string | null;
  created_at: string;
}

const LINKS = [
  { value: '', label: 'No link (just the message)' },
  { value: 'workspace', label: 'Their Project Workspace (latest order)' },
  { value: '/account', label: 'My Account' },
  { value: '/account#orders', label: 'My Orders' },
  { value: '/account#requests', label: 'My Requests' },
  { value: '/hub', label: 'Author Hub' },
  { value: '/plans', label: 'Plans' },
];

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function NotificationsPanel() {
  const [authors, setAuthors] = useState<Author[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const [find, setFind] = useState('');
  const [to, setTo] = useState<Author | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [important, setImportant] = useState(false);
  const [email, setEmail] = useState(true);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const [a, n] = await Promise.all([
      supabase.rpc('admin_authors'),
      supabase
        .from('notifications')
        .select('id, user_id, kind, title, body, link, important, send_email, emailed_at, email_error, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (a.data) setAuthors(a.data as Author[]);
    if (n.error) setError('Could not load notifications. Make sure the notifications SQL has been run.');
    else setRows((n.data as Row[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const byId = useMemo(() => Object.fromEntries(authors.map((a) => [a.id, a])), [authors]);

  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q || to) return [];
    return authors
      .filter((a) => `${a.full_name ?? ''} ${a.email ?? ''}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [find, authors, to]);

  const send = async () => {
    setError('');
    setOk('');
    if (!to) return setError('Choose an author first.');
    if (!title.trim()) return setError('Add a title.');
    setSending(true);
    try {
      let path: string | null = link || null;
      if (link === 'workspace') {
        const { data } = await supabase
          .from('orders')
          .select('id')
          .eq('user_id', to.id)
          .order('created_at', { ascending: false })
          .limit(1);
        path = data?.[0]?.id ? `/project?id=${data[0].id}` : '/account#orders';
      }
      const { error: err } = await supabase.from('notifications').insert({
        user_id: to.id,
        kind: 'general',
        title: title.trim(),
        body: body.trim() || null,
        link: path,
        important,
        send_email: important || email,
      });
      if (err) throw err;
      setOk(`Sent to ${to.full_name || to.email}${important || email ? ' — in-app and by email' : ' — in-app'}.`);
      setTitle('');
      setBody('');
      setImportant(false);
      setEmail(true);
      load();
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'Could not send.');
    } finally {
      setSending(false);
    }
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const a = byId[r.user_id];
      return `${r.title} ${r.body ?? ''} ${a?.email ?? ''} ${a?.full_name ?? ''} ${r.kind}`.toLowerCase().includes(q);
    });
  }, [rows, search, byId]);

  const field = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none';

  const emailStatus = (r: Row) =>
    !r.send_email ? (
      <span className="text-gray-400">In-app only</span>
    ) : r.emailed_at ? (
      <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> Emailed</span>
    ) : r.email_error ? (
      <span className="inline-flex items-center gap-1 text-red-700" title={r.email_error}><XCircle className="w-3.5 h-3.5" /> Email failed</span>
    ) : (
      <span className="inline-flex items-center gap-1 text-amber-700"><Clock className="w-3.5 h-3.5" /> Sending…</span>
    );

  return (
    <div className="space-y-6">
      <div className="bg-white border rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="font-bold text-gray-900">Send a notification</h3>
          <p className="text-sm text-gray-500">
            Appears under the author’s bell icon instantly. Tick “Important” for anything they must not miss — it’s pinned in red
            and always emailed.
          </p>
        </div>

        <div className="relative">
          <label className="block text-sm font-semibold text-gray-700 mb-1">Author</label>
          {to ? (
            <div className="flex items-center justify-between gap-3 border border-amber-300 bg-amber-50 rounded-lg px-3 py-2">
              <span className="text-sm min-w-0 truncate">
                <strong>{to.full_name || 'Author'}</strong> <span className="text-gray-500">{to.email}</span>
              </span>
              <button onClick={() => { setTo(null); setFind(''); }} className="text-xs font-semibold text-amber-700 hover:underline">Change</button>
            </div>
          ) : (
            <>
              <input className={field} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search by name or email…" />
              {matches.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-64 overflow-auto">
                  {matches.map((a) => (
                    <li key={a.id}>
                      <button onClick={() => setTo(a)} className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50">
                        <strong>{a.full_name || 'Author'}</strong> <span className="text-gray-500">{a.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Title</label>
            <input className={field} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Your cover drafts are ready" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Button opens</label>
            <select className={field} value={link} onChange={(e) => setLink(e.target.value)}>
              {LINKS.map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Message</label>
          <textarea className={field} rows={4} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write the update…" />
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-red-700">
            <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} className="w-4 h-4 accent-red-600" />
            <AlertTriangle className="w-4 h-4" /> Important
          </label>
          <label className={`inline-flex items-center gap-2 text-sm font-semibold ${important ? 'text-gray-400' : 'text-gray-700'}`}>
            <input type="checkbox" checked={important || email} disabled={important} onChange={(e) => setEmail(e.target.checked)} className="w-4 h-4 accent-amber-600" />
            <Mail className="w-4 h-4" /> Also email it
          </label>
          <button
            onClick={send}
            disabled={sending}
            className="ml-auto inline-flex items-center gap-2 bg-gradient-to-r from-amber-600 to-amber-800 text-white px-5 py-2.5 rounded-full font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-60"
          >
            <Send className="w-4 h-4" /> {sending ? 'Sending…' : 'Send notification'}
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {ok && <p className="text-sm text-green-700">{ok}</p>}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-bold text-gray-900 mr-auto">Recent notifications</h3>
          <SearchBox value={search} onChange={setSearch} placeholder="Search author, title…" />
          <button onClick={load} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-amber-700">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-left">
              <tr>
                <th className="px-4 py-2 font-semibold">When</th>
                <th className="px-4 py-2 font-semibold">Author</th>
                <th className="px-4 py-2 font-semibold">Notification</th>
                <th className="px-4 py-2 font-semibold">Email</th>
                <th className="px-4 py-2 font-semibold">Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">{loading ? 'Loading…' : 'No notifications yet.'}</td></tr>
              ) : (
                shown.map((r) => {
                  const a = byId[r.user_id];
                  return (
                    <tr key={r.id} className={r.important ? 'bg-red-50/50' : ''}>
                      <td className="px-4 py-2 whitespace-nowrap text-gray-500">{when(r.created_at)}</td>
                      <td className="px-4 py-2 min-w-[10rem]">
                        <div className="font-medium text-gray-900">{a?.full_name || '—'}</div>
                        <div className="text-xs text-gray-500">{a?.email}</div>
                      </td>
                      <td className="px-4 py-2 min-w-[16rem]">
                        <div className="font-medium text-gray-900">
                          {r.important && <span className="mr-1.5 text-[10px] font-bold uppercase bg-red-600 text-white px-1.5 py-0.5 rounded">Important</span>}
                          {r.title}
                        </div>
                        <div className="text-xs text-gray-500 capitalize">{r.kind === 'general' ? 'Sent by team' : `Automatic · ${r.kind}`}</div>
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-xs">{emailStatus(r)}</td>
                      <td className="px-4 py-2 whitespace-nowrap text-xs">
                        {r.read_at ? (
                          <span className="inline-flex items-center gap-1 text-green-700"><Eye className="w-3.5 h-3.5" /> {when(r.read_at)}</span>
                        ) : (
                          <span className="text-gray-400">Not yet</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
