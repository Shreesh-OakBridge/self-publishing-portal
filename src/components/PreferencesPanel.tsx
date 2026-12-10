import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, AlertCircle, ChevronDown, Trash2, Mail, Phone } from 'lucide-react';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import { useContent } from '../content/ContentProvider';
import { normalizeQuestions, describeAnswers } from '../lib/customizerQuestions';
import ExportMenu from './ExportMenu';
import type { Column } from '../lib/exporters';
import DateRangeFilter, { DateRange, emptyRange, filterByRange } from './DateRangeFilter';
import { SearchBox } from './AdminControls';
import { filterBySearch } from '../lib/adminFilter';

// Admin → Book Preferences: every "Submit my preferences" from Design Your
// Book (/customize). Search, filter by status/date, read the full spec and
// questionnaire answers, update status + notes, delete, export.

interface Pref {
  id: string;
  user_id: string | null;
  created_at: string;
  paper_type: string | null;
  interior_color: string | null;
  binding: string | null;
  cover_design: string | null;
  layout_option: string | null;
  book_size: string | null;
  estimated_price: number | null;
  questionnaire_answers: Record<string, string> | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  preferred_plan?: string | null;
  recommended_plan?: string | null;
  timeline_estimate?: string | null;
  status?: string | null;
  admin_notes?: string | null;
}
interface Author {
  id: string;
  email: string;
  full_name: string | null;
}

const STATUSES = ['new', 'contacted', 'converted', 'closed'];
const statusColor: Record<string, string> = {
  new: 'bg-amber-100 text-amber-800',
  contacted: 'bg-blue-100 text-blue-800',
  converted: 'bg-green-100 text-green-800',
  closed: 'bg-gray-100 text-gray-600',
};
const fmt = (d: string) =>
  new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function PreferencesPanel() {
  const { customizer } = useContent();
  const questions = useMemo(() => normalizeQuestions(customizer.questions), [customizer.questions]);
  const [items, setItems] = useState<Pref[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [range, setRange] = useState<DateRange>(emptyRange);
  const [open, setOpen] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const name = (list: { id: string; name: string }[], id: string | null) => list.find((o) => o.id === id)?.name || id || '—';
  const who = (p: Pref) => ({
    name: p.contact_name || (p.user_id && authors[p.user_id]?.full_name) || '—',
    email: p.contact_email || (p.user_id && authors[p.user_id]?.email) || '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    const [c, a] = await Promise.all([
      supabase.from('book_customizations').select('*').order('created_at', { ascending: false }),
      supabase.rpc('admin_authors'),
    ]);
    if (c.error) {
      console.error(c.error);
      setError('Could not load preferences. Make sure the latest SQL migration has been run.');
    } else {
      setItems((c.data as Pref[]) ?? []);
      const map: Record<string, Author> = {};
      ((a.data as Author[]) ?? []).forEach((au) => (map[au.id] = au));
      setAuthors(map);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const update = async (id: string, patch: Partial<Pref>) => {
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    const { error: err } = await supabase.from('book_customizations').update(patch).eq('id', id);
    if (err) {
      console.error(err);
      alert('Could not save. Make sure the latest SQL migration has been run.');
      load();
    }
  };

  const remove = async (id: string) => {
    setConfirmDel(null);
    const { error: err } = await supabase.from('book_customizations').delete().eq('id', id);
    if (err) {
      console.error(err);
      alert('Could not delete.');
      return;
    }
    setItems((prev) => prev.filter((p) => p.id !== id));
  };

  const columns: Column<Pref>[] = [
    { header: 'Date', value: (p) => fmt(p.created_at) },
    { header: 'Name', value: (p) => who(p).name },
    { header: 'Email', value: (p) => who(p).email },
    { header: 'Phone', value: (p) => p.contact_phone || '' },
    { header: 'Preferred plan', value: (p) => p.preferred_plan || '' },
    { header: 'Recommended plan', value: (p) => p.recommended_plan || '' },
    { header: 'Timeline', value: (p) => p.timeline_estimate || '' },
    { header: 'Paper', value: (p) => name(customizer.paperTypes, p.paper_type) },
    { header: 'Interior', value: (p) => name(customizer.colorOptions, p.interior_color) },
    { header: 'Binding', value: (p) => name(customizer.bindingOptions, p.binding) },
    { header: 'Cover', value: (p) => name(customizer.coverDesigns, p.cover_design) },
    { header: 'Layout', value: (p) => name(customizer.layoutOptions, p.layout_option) },
    { header: 'Size', value: (p) => name(customizer.bookSizes, p.book_size) },
    { header: 'Answers', value: (p) => describeAnswers(questions, p.questionnaire_answers).map((q) => `${q.question} ${q.answer}`).join(' | ') },
    { header: 'Status', value: (p) => p.status || 'new' },
    { header: 'Notes', value: (p) => p.admin_notes || '' },
  ];

  const filtered = useMemo(() => {
    const byStatus = status === 'all' ? items : items.filter((p) => (p.status || 'new') === status);
    return filterBySearch(filterByRange(byStatus, range, (p) => p.created_at), columns, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, status, range, search, authors]);

  const counts = STATUSES.reduce<Record<string, number>>((m, s) => {
    m[s] = items.filter((p) => (p.status || 'new') === s).length;
    return m;
  }, {});

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Every “Submit my preferences” from Design Your Book. The same submission is also emailed to the team and listed in Leads.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {['all', ...STATUSES].map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold capitalize ${
              status === s ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {s} {s === 'all' ? `(${items.length})` : `(${counts[s] ?? 0})`}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search name, email, plan, answers…" />
        <DateRangeFilter range={range} onChange={setRange} />
        <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-600 hover:bg-gray-50">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
        <ExportMenu baseName="book-preferences" title="Book Preferences" columns={columns} rows={filtered} />
        <span className="text-sm text-gray-400">{filtered.length} shown</span>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 text-red-800 text-sm">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="text-gray-500 py-10 text-center">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="text-center text-gray-500 py-16 bg-white rounded-2xl border">No book preferences yet.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const w = who(p);
            const st = p.status || 'new';
            const isOpen = open === p.id;
            const answers = describeAnswers(questions, p.questionnaire_answers);
            return (
              <div key={p.id} className="bg-white rounded-2xl border">
                <div className="flex flex-wrap items-center gap-3 p-4">
                  <button onClick={() => setOpen(isOpen ? null : p.id)} className="flex-1 min-w-[220px] text-left">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-900">{w.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${statusColor[st] ?? statusColor.new}`}>{st}</span>
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {fmt(p.created_at)} · Preferred: <strong>{p.preferred_plan || '—'}</strong>
                      {p.recommended_plan && ` · Recommended: ${p.recommended_plan}`}
                      {p.timeline_estimate && ` · ${p.timeline_estimate}`}
                    </div>
                  </button>
                  <div className="flex items-center gap-2 text-sm">
                    {w.email && (
                      <a href={`mailto:${w.email}`} className="inline-flex items-center gap-1 text-amber-700 hover:underline">
                        <Mail className="w-4 h-4" /> {w.email}
                      </a>
                    )}
                    {p.contact_phone && (
                      <a href={`tel:${p.contact_phone}`} className="inline-flex items-center gap-1 text-amber-700 hover:underline">
                        <Phone className="w-4 h-4" /> {p.contact_phone}
                      </a>
                    )}
                  </div>
                  <select
                    value={st}
                    onChange={(e) => update(p.id, { status: e.target.value })}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-sm capitalize focus:border-amber-500 outline-none"
                    aria-label="Status"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => setOpen(isOpen ? null : p.id)} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Details">
                    <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                {isOpen && (
                  <div className="border-t p-4 grid md:grid-cols-3 gap-5 text-sm">
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Book specification</p>
                      <dl className="space-y-1">
                        {([
                          ['Paper', name(customizer.paperTypes, p.paper_type)],
                          ['Interior', name(customizer.colorOptions, p.interior_color)],
                          ['Binding', name(customizer.bindingOptions, p.binding)],
                          ['Cover', name(customizer.coverDesigns, p.cover_design)],
                          ['Layout', name(customizer.layoutOptions, p.layout_option)],
                          ['Size', name(customizer.bookSizes, p.book_size)],
                        ] as [string, string][]).map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3">
                            <dt className="text-gray-500">{k}</dt>
                            <dd className="text-gray-900 font-medium text-right">{v}</dd>
                          </div>
                        ))}
                        {!!p.estimated_price && (
                          <div className="flex justify-between gap-3 pt-1 border-t mt-1">
                            <dt className="text-gray-500">Indicative add-ons (internal)</dt>
                            <dd className="text-gray-900 font-medium">₹{Number(p.estimated_price).toLocaleString('en-IN')}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Questionnaire</p>
                      {answers.length ? (
                        <ul className="space-y-1.5">
                          {answers.map((q) => (
                            <li key={q.question}>
                              <span className="text-gray-500">{q.question}</span>
                              <br />
                              <span className="text-gray-900 font-medium">{q.answer}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-gray-400">No answers.</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Team notes</p>
                      <textarea
                        rows={4}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:border-amber-500 outline-none resize-y"
                        placeholder="Call notes, follow-up date…"
                        value={notes[p.id] ?? p.admin_notes ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                      />
                      <div className="flex items-center justify-between mt-2">
                        <button
                          onClick={() => update(p.id, { admin_notes: notes[p.id] ?? p.admin_notes ?? '' })}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
                        >
                          Save notes
                        </button>
                        {confirmDel === p.id ? (
                          <span className="inline-flex items-center gap-1 text-xs">
                            <span className="text-red-600">Delete?</span>
                            <button onClick={() => remove(p.id)} className="px-2 py-1 rounded bg-red-600 text-white font-semibold">
                              Yes
                            </button>
                            <button onClick={() => setConfirmDel(null)} className="px-2 py-1 rounded border">
                              No
                            </button>
                          </span>
                        ) : (
                          <button onClick={() => setConfirmDel(p.id)} className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-red-600">
                            <Trash2 className="w-4 h-4" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
