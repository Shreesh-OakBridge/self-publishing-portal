import { useState } from 'react';
import { Save, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { defaultContent } from '../content/defaults';
import type { AddOnGroup } from '../content/defaults';
import { patchContent } from '../lib/contentAdmin';
import ScrudList, { type ScrudField } from './ScrudList';

// Admin → Add-ons: show/hide the public add-ons list and manage every item.
// Saves only the add-on fields into the `pricing` override, so plans and the
// rest of the pricing content are never touched from here.

interface FlatAddOn {
  group: string;
  name: string;
  desc: string;
  price: string;
  enabled: boolean;
}

const flatten = (groups: AddOnGroup[]): FlatAddOn[] =>
  groups.flatMap((g) => g.items.map((it) => ({ group: g.group, name: it.name, desc: it.desc, price: it.price, enabled: it.enabled !== false })));

const group = (items: FlatAddOn[]): AddOnGroup[] => {
  const out: AddOnGroup[] = [];
  for (const it of items) {
    const name = it.group.trim() || 'Other';
    let g = out.find((x) => x.group === name);
    if (!g) {
      g = { group: name, items: [] };
      out.push(g);
    }
    g.items.push({ name: it.name, desc: it.desc, price: it.price, enabled: it.enabled });
  }
  return out;
};

const fields: ScrudField<FlatAddOn>[] = [
  { key: 'name', label: 'Add-on', type: 'text', required: true },
  { key: 'group', label: 'Group', type: 'text', required: true, help: 'Items with the same group are listed together.' },
  { key: 'price', label: 'Price', type: 'text', required: true, placeholder: 'e.g. ₹3,000 flat' },
  { key: 'desc', label: 'Description', type: 'textarea' },
  { key: 'enabled', label: 'Visible on the site', type: 'boolean' },
];

export default function AddOnsManagement() {
  const { pricing } = useContent();
  const [show, setShow] = useState(pricing.showAddOns);
  const [heading, setHeading] = useState(pricing.addOnsHeading);
  const [note, setNote] = useState(pricing.addOnsNote);
  const [items, setItems] = useState<FlatAddOn[]>(() => flatten(pricing.addOns));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const save = async () => {
    setSaving(true);
    const error = await patchContent('pricing', {
      showAddOns: show,
      addOnsHeading: heading,
      addOnsNote: note,
      addOns: group(items),
    });
    setSaving(false);
    setStatus(error ? { type: 'err', msg: 'Could not save. Please try again.' } : { type: 'ok', msg: 'Saved. Refresh the site to see the changes.' });
  };

  const input =
    'w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none';

  return (
    <div className="max-w-4xl space-y-6">
      {status && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${status.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
          {status.type === 'ok' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{status.msg}</span>
        </div>
      )}

      <section className="border border-gray-200 rounded-2xl p-4 bg-white space-y-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
          <input
            type="checkbox"
            checked={show}
            onChange={(e) => {
              setShow(e.target.checked);
              setStatus(null);
            }}
            className="w-4 h-4 accent-amber-600"
          />
          Show add-ons on the website (Plans page and the “See add-ons” button)
        </label>
        <p className="text-xs text-gray-500">
          Currently {show ? 'visible' : 'hidden'}. Add-on prices are never shown on Design Your Book.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-semibold text-gray-500 mb-1">Heading</span>
            <input className={input} value={heading} onChange={(e) => setHeading(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-500 mb-1">Note under the heading</span>
            <input className={input} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      </section>

      <ScrudList
        title="Add-ons we offer"
        description="Search, add, edit, hide, reorder or delete add-ons."
        items={items}
        fields={fields}
        blank={() => ({ group: items[items.length - 1]?.group ?? '', name: '', desc: '', price: '', enabled: true })}
        onChange={(next) => {
          setItems(next);
          setStatus(null);
        }}
      />

      <div className="flex items-center gap-2 sticky bottom-0 bg-white/80 backdrop-blur py-3">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-amber-600 to-amber-800 text-white text-sm font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save add-ons'}
        </button>
        <button
          onClick={() => {
            const d = defaultContent.pricing;
            setShow(d.showAddOns);
            setHeading(d.addOnsHeading);
            setNote(d.addOnsNote);
            setItems(flatten(d.addOns));
            setStatus({ type: 'ok', msg: 'Reset to defaults — remember to Save.' });
          }}
          className="inline-flex items-center gap-1 px-4 py-2.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm"
        >
          <RotateCcw className="w-4 h-4" /> Reset to defaults
        </button>
      </div>
    </div>
  );
}
