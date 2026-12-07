import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown, Search, Check, X, Eye, EyeOff } from 'lucide-react';
import { SERVICE_ICON_NAMES, resolveServiceIcon } from '../lib/serviceIcons';

// Generic admin list editor with full SCRUD: Search, Create, Read (table),
// Update (inline form) and Delete (inline confirm) — plus reorder and a
// show/hide toggle when the item has an `enabled` field. Changes go to the
// parent via onChange; the parent panel owns saving to the database.

export interface ScrudField<T> {
  key: keyof T & string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'boolean' | 'icon' | 'select';
  options?: string[];
  placeholder?: string;
  help?: string;
  required?: boolean;
  // Show as a column in the list (default: text/select fields are shown).
  list?: boolean;
}

interface Props<T> {
  title: string;
  description?: string;
  items: T[];
  fields: ScrudField<T>[];
  blank: () => T;
  onChange: (items: T[]) => void;
  // Field whose value must be unique across items (e.g. a stable key).
  uniqueKey?: keyof T & string;
  // Optional: derive the unique key from another field when left empty.
  autoKeyFrom?: keyof T & string;
}

type Row = Record<string, unknown>;

const input =
  'w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none bg-white';
const iconBtn = 'p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent';

const slugKey = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export default function ScrudList<T extends object>({
  title,
  description,
  items,
  fields,
  blank,
  onChange,
  uniqueKey,
  autoKeyFrom,
}: Props<T>) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ index: number; draft: T; isNew: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [error, setError] = useState('');

  const hasEnabled = fields.some((f) => f.key === 'enabled' && f.type === 'boolean');
  const listFields = fields.filter((f) => (f.list ?? (f.type === 'text' || f.type === 'select' || f.type === 'number')) && f.key !== 'enabled');

  // Search across every text-like field.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .map((it, index) => ({ it, index }))
      .filter(({ it }) =>
        !q
          ? true
          : fields.some((f) => {
              const v = (it as Row)[f.key];
              return typeof v === 'string' && v.toLowerCase().includes(q);
            }),
      );
  }, [items, query, fields]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  const startCreate = () => {
    setError('');
    setConfirmDelete(null);
    setEditing({ index: items.length, draft: blank(), isNew: true });
  };

  const startEdit = (index: number) => {
    setError('');
    setConfirmDelete(null);
    setEditing({ index, draft: JSON.parse(JSON.stringify(items[index])), isNew: false });
  };

  const saveDraft = () => {
    if (!editing) return;
    const draft = { ...(editing.draft as Row) };
    for (const f of fields) {
      if (f.required && !String(draft[f.key] ?? '').trim()) {
        setError(`${f.label} is required.`);
        return;
      }
    }
    if (uniqueKey) {
      if (!String(draft[uniqueKey] ?? '').trim() && autoKeyFrom) {
        draft[uniqueKey] = slugKey(String(draft[autoKeyFrom] ?? ''));
      }
      const k = String(draft[uniqueKey] ?? '').trim();
      if (!k) {
        setError('A key is required.');
        return;
      }
      const clash = items.some((it, i) => i !== editing.index && String((it as Row)[uniqueKey]) === k);
      if (clash) {
        setError(`Another item already uses the key “${k}”. Keys must be unique.`);
        return;
      }
      draft[uniqueKey] = k;
    }
    const next = [...items];
    if (editing.isNew) next.push(draft as T);
    else next[editing.index] = draft as T;
    onChange(next);
    setEditing(null);
    setError('');
  };

  const remove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
    setConfirmDelete(null);
    if (editing && !editing.isNew && editing.index === index) setEditing(null);
  };

  const toggleEnabled = (index: number) => {
    const row = items[index] as Row;
    const next = [...items];
    next[index] = { ...row, enabled: row.enabled === false } as T;
    onChange(next);
  };

  const setDraft = (key: string, value: unknown) =>
    setEditing((e) => (e ? { ...e, draft: { ...(e.draft as Row), [key]: value } as T } : e));

  const form = editing && (
    <div className="border-2 border-amber-300 bg-amber-50/40 rounded-xl p-4 space-y-3">
      <p className="text-sm font-bold text-gray-800">{editing.isNew ? 'Create new item' : 'Edit item'}</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {fields.map((f) => {
          const v = (editing.draft as Row)[f.key];
          const wide = f.type === 'textarea';
          return (
            <label key={f.key} className={`block ${wide ? 'sm:col-span-2' : ''}`}>
              {f.type !== 'boolean' && (
                <span className="block text-xs font-semibold text-gray-500 mb-1">
                  {f.label}
                  {f.required && <span className="text-red-500"> *</span>}
                </span>
              )}
              {f.type === 'text' && (
                <input
                  className={input}
                  value={String(v ?? '')}
                  placeholder={f.placeholder}
                  onChange={(e) => setDraft(f.key, e.target.value)}
                />
              )}
              {f.type === 'number' && (
                <input
                  type="number"
                  className={input}
                  value={Number.isFinite(Number(v)) ? Number(v) : 0}
                  placeholder={f.placeholder}
                  onChange={(e) => setDraft(f.key, Number(e.target.value) || 0)}
                />
              )}
              {f.type === 'textarea' && (
                <textarea
                  className={`${input} resize-y`}
                  rows={2}
                  value={String(v ?? '')}
                  placeholder={f.placeholder}
                  onChange={(e) => setDraft(f.key, e.target.value)}
                />
              )}
              {f.type === 'select' && (
                <select className={input} value={String(v ?? '')} onChange={(e) => setDraft(f.key, e.target.value)}>
                  {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
              {f.type === 'icon' && (
                <div className="flex items-center gap-2">
                  {(() => {
                    const Icon = resolveServiceIcon(String(v ?? ''));
                    return <Icon className="w-5 h-5 text-amber-700 flex-shrink-0" />;
                  })()}
                  <select className={input} value={String(v ?? '')} onChange={(e) => setDraft(f.key, e.target.value)}>
                    <option value="">(none)</option>
                    {SERVICE_ICON_NAMES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {f.type === 'boolean' && (
                <span className="flex items-center gap-2 text-sm text-gray-700 pt-5">
                  <input
                    type="checkbox"
                    checked={f.key === 'enabled' ? v !== false : !!v}
                    onChange={(e) => setDraft(f.key, e.target.checked)}
                    className="w-4 h-4 accent-amber-600"
                  />
                  {f.label}
                </span>
              )}
              {f.help && <span className="block text-[11px] text-gray-400 mt-1">{f.help}</span>}
            </label>
          );
        })}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={saveDraft}
          className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
        >
          <Check className="w-4 h-4" /> {editing.isNew ? 'Create' : 'Update'}
        </button>
        <button
          onClick={() => {
            setEditing(null);
            setError('');
          }}
          className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-gray-300 text-gray-600 text-sm hover:bg-gray-50"
        >
          <X className="w-4 h-4" /> Cancel
        </button>
      </div>
    </div>
  );

  return (
    <section className="border border-gray-200 rounded-2xl p-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h4 className="font-bold text-gray-900">
            {title} <span className="text-xs font-normal text-gray-400">({items.length})</span>
          </h4>
          {description && <p className="text-xs text-gray-500 mt-0.5">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              className={`${input} pl-8 w-44`}
              placeholder="Search…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            onClick={startCreate}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800"
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-400 border-b">
              {hasEnabled && <th className="py-2 pr-2 w-8">Show</th>}
              {listFields.map((f) => (
                <th key={f.key} className="py-2 pr-3 font-semibold">
                  {f.label}
                </th>
              ))}
              <th className="py-2 w-40 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={listFields.length + 2} className="py-6 text-center text-gray-400">
                  {items.length === 0 ? 'Nothing here yet — click Add.' : 'No matches.'}
                </td>
              </tr>
            )}
            {visible.map(({ it, index }) => {
              const row = it as Row;
              const hidden = hasEnabled && row.enabled === false;
              return (
                <tr key={index} className={`border-b last:border-0 align-top ${hidden ? 'opacity-50' : ''}`}>
                  {hasEnabled && (
                    <td className="py-2 pr-2">
                      <button
                        onClick={() => toggleEnabled(index)}
                        className={iconBtn}
                        title={hidden ? 'Hidden — click to show' : 'Visible — click to hide'}
                      >
                        {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4 text-amber-700" />}
                      </button>
                    </td>
                  )}
                  {listFields.map((f) => (
                    <td key={f.key} className="py-2 pr-3 text-gray-700 max-w-[220px] truncate">
                      {String(row[f.key] ?? '') || <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  <td className="py-2 text-right whitespace-nowrap">
                    {confirmDelete === index ? (
                      <span className="inline-flex items-center gap-1">
                        <span className="text-xs text-red-600 mr-1">Delete?</span>
                        <button onClick={() => remove(index)} className="px-2 py-1 rounded bg-red-600 text-white text-xs font-semibold">
                          Yes
                        </button>
                        <button onClick={() => setConfirmDelete(null)} className="px-2 py-1 rounded border text-xs">
                          No
                        </button>
                      </span>
                    ) : (
                      <>
                        <button onClick={() => move(index, index - 1)} disabled={!!query || index === 0} className={iconBtn} title="Move up">
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => move(index, index + 1)}
                          disabled={!!query || index === items.length - 1}
                          className={iconBtn}
                          title="Move down"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button onClick={() => startEdit(index)} className={iconBtn} title="Edit">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete(index)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {form && <div className="mt-3">{form}</div>}
    </section>
  );
}
