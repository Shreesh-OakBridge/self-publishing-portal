import { useState } from 'react';
import { Save, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { defaultContent } from '../content/defaults';
import type { PlannerContent, PlannerOption } from '../content/defaults';
import { saveContent } from '../lib/contentAdmin';
import ScrudList, { type ScrudField } from './ScrudList';

// Admin → Quick Estimate: every question, option and label on /planner.
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const blankOption = (): PlannerOption => ({ key: '', label: '', note: '', icon: '', enabled: true, exclusive: false });

const baseFields: ScrudField<PlannerOption>[] = [
  { key: 'label', label: 'Label', type: 'text', required: true },
  {
    key: 'key',
    label: 'Key',
    type: 'text',
    help: 'Stable id saved with each estimate. Leave blank to create it from the label. Avoid changing it later.',
  },
  { key: 'note', label: 'Note', type: 'text', list: true, help: 'Optional helper text shown with the option.' },
  { key: 'enabled', label: 'Visible on the site', type: 'boolean' },
];
const withIcon: ScrudField<PlannerOption>[] = [
  ...baseFields.slice(0, 3),
  { key: 'icon', label: 'Icon', type: 'icon' },
  ...baseFields.slice(3),
];
const multiFields: ScrudField<PlannerOption>[] = [
  ...withIcon,
  { key: 'exclusive', label: 'Exclusive (clears other picks, skipped by “All of the above”)', type: 'boolean' },
];

const TEXTS: { key: keyof PlannerContent; label: string }[] = [
  { key: 'heading', label: 'Page heading' },
  { key: 'subheading', label: 'Page subheading' },
  { key: 'allOfAboveLabel', label: '“All of the above” label' },
  { key: 'haveTitle', label: 'Step 1 title' },
  { key: 'haveHint', label: 'Step 1 hint' },
  { key: 'helpTitle', label: 'Step 2 title' },
  { key: 'helpHint', label: 'Step 2 hint' },
  { key: 'detailsTitle', label: 'Step 3 title' },
  { key: 'detailsHint', label: 'Step 3 hint' },
  { key: 'copiesTitle', label: 'Step 4 title' },
  { key: 'timelineTitle', label: 'Step 5 title' },
  { key: 'timelineHint', label: 'Step 5 hint' },
];

export default function PlannerManagement() {
  const { planner } = useContent();
  const [p, setP] = useState<PlannerContent>(() => clone(planner));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const upd = (patch: Partial<PlannerContent>) => {
    setP((x) => ({ ...x, ...patch }));
    setStatus(null);
  };

  const save = async () => {
    setSaving(true);
    const error = await saveContent('planner', p);
    setSaving(false);
    setStatus(error ? { type: 'err', msg: 'Could not save. Please try again.' } : { type: 'ok', msg: 'Saved. Refresh the site to see the changes.' });
  };

  const input =
    'w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none';

  return (
    <div className="max-w-4xl space-y-6">
      <p className="text-sm text-gray-500">
        Everything on the Quick Estimate page (<code>/planner</code>). Search, add, edit, hide, reorder or delete any option,
        then press <strong>Save</strong>.
      </p>
      {status && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${status.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
          {status.type === 'ok' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{status.msg}</span>
        </div>
      )}

      <section className="border border-gray-200 rounded-2xl p-4 bg-white">
        <h4 className="font-bold text-gray-900 mb-3">Headings &amp; labels</h4>
        <div className="grid sm:grid-cols-2 gap-3">
          {TEXTS.map((t) => (
            <label key={t.key} className="block">
              <span className="block text-xs font-semibold text-gray-500 mb-1">{t.label}</span>
              <input className={input} value={String(p[t.key] ?? '')} onChange={(e) => upd({ [t.key]: e.target.value } as Partial<PlannerContent>)} />
            </label>
          ))}
        </div>
      </section>

      <ScrudList
        title="Step 1 — What do you already have?"
        description="Multi-select. “All of the above” is added automatically."
        items={p.haveOptions}
        fields={multiFields}
        blank={blankOption}
        uniqueKey="key"
        autoKeyFrom="label"
        onChange={(haveOptions) => upd({ haveOptions })}
      />
      <ScrudList
        title="Step 2 — What help do you need?"
        description="Multi-select. Keys editing, illustration and printing also feed the estimate and timeline."
        items={p.helpOptions}
        fields={multiFields}
        blank={blankOption}
        uniqueKey="key"
        autoKeyFrom="label"
        onChange={(helpOptions) => upd({ helpOptions })}
      />
      <ScrudList
        title="Step 3 — Interior colour"
        description="Keys bw, colour and mixed drive the printing estimate."
        items={p.colourOptions}
        fields={baseFields}
        blank={blankOption}
        uniqueKey="key"
        autoKeyFrom="label"
        onChange={(colourOptions) => upd({ colourOptions })}
      />
      <ScrudList
        title="Step 3 — Binding"
        description="Keys paperback, hardback and both drive the printing estimate."
        items={p.bindingOptions}
        fields={baseFields}
        blank={blankOption}
        uniqueKey="key"
        autoKeyFrom="label"
        onChange={(bindingOptions) => upd({ bindingOptions })}
      />
      <ScrudList
        title="Step 5 — Timeline"
        description="The author’s preference. The production schedule itself is calculated from the book."
        items={p.timelineOptions}
        fields={withIcon}
        blank={blankOption}
        uniqueKey="key"
        autoKeyFrom="label"
        onChange={(timelineOptions) => upd({ timelineOptions })}
      />

      <div className="flex items-center gap-2 sticky bottom-0 bg-white/80 backdrop-blur py-3">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-amber-600 to-amber-800 text-white text-sm font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Quick Estimate'}
        </button>
        <button
          onClick={() => {
            setP(clone(defaultContent.planner));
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
