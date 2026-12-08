import { useState } from 'react';
import { Save, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { defaultContent } from '../content/defaults';
import type { MilestonesContent, MilestoneStep, MilestoneStat } from '../content/defaults';
import { saveContent } from '../lib/contentAdmin';
import ScrudList, { type ScrudField } from './ScrudList';

// Admin → Homepage Milestones: every word, stat and step on the "How it
// works" banner (headings, info tooltips, stats, the stepper and its CTA).
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const statFields: ScrudField<MilestoneStat>[] = [
  { key: 'value', label: 'Big number / value', type: 'text', required: true, placeholder: 'e.g. 30+' },
  { key: 'label', label: 'Caption', type: 'text', required: true, placeholder: 'e.g. years of publishing experience' },
  { key: 'info', label: 'Info tooltip (optional)', type: 'text', list: true, help: 'Shows an (i) next to the value, e.g. “Applicable in case of the Starter plan.”' },
];

const stepFields: ScrudField<MilestoneStep>[] = [
  { key: 'title', label: 'Step title', type: 'text', required: true },
  { key: 'icon', label: 'Icon (shown on the final step)', type: 'icon' },
  { key: 'desc', label: 'Description', type: 'textarea' },
];

const TEXTS: { key: keyof MilestonesContent; label: string; long?: boolean }[] = [
  { key: 'eyebrow', label: 'Small label above the heading' },
  { key: 'heading', label: 'Heading' },
  { key: 'headingInfo', label: 'Heading info tooltip (optional)' },
  { key: 'subheading', label: 'Subheading', long: true },
  { key: 'ctaLabel', label: 'Button text' },
  { key: 'ctaUrl', label: 'Button link (e.g. /customize)' },
];

export default function MilestonesManagement() {
  const { milestones } = useContent();
  const [m, setM] = useState<MilestonesContent>(() => clone(milestones));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const upd = (patch: Partial<MilestonesContent>) => {
    setM((x) => ({ ...x, ...patch }));
    setStatus(null);
  };

  const save = async () => {
    setSaving(true);
    const error = await saveContent('milestones', m);
    setSaving(false);
    setStatus(error ? { type: 'err', msg: 'Could not save. Please try again.' } : { type: 'ok', msg: 'Saved. Refresh the site to see the changes.' });
  };

  const input =
    'w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-300 outline-none';

  return (
    <div className="max-w-4xl space-y-6">
      <p className="text-sm text-gray-500">
        The dark “How it works” banner on the homepage. Show, hide or move it in <strong>Layout</strong>.
      </p>
      {status && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${status.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
          {status.type === 'ok' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{status.msg}</span>
        </div>
      )}

      <section className="border border-gray-200 rounded-2xl p-4 bg-white">
        <h4 className="font-bold text-gray-900 mb-3">Text</h4>
        <div className="grid sm:grid-cols-2 gap-3">
          {TEXTS.map((t) => (
            <label key={t.key} className={`block ${t.long ? 'sm:col-span-2' : ''}`}>
              <span className="block text-xs font-semibold text-gray-500 mb-1">{t.label}</span>
              {t.long ? (
                <textarea
                  rows={2}
                  className={`${input} resize-y`}
                  value={String(m[t.key] ?? '')}
                  onChange={(e) => upd({ [t.key]: e.target.value } as Partial<MilestonesContent>)}
                />
              ) : (
                <input
                  className={input}
                  value={String(m[t.key] ?? '')}
                  onChange={(e) => upd({ [t.key]: e.target.value } as Partial<MilestonesContent>)}
                />
              )}
            </label>
          ))}
        </div>
      </section>

      <ScrudList
        title="Stats (the four boxes)"
        description="Works best with 2–4 stats."
        items={m.stats}
        fields={statFields}
        blank={() => ({ value: '', label: '', info: '' })}
        onChange={(stats) => upd({ stats })}
      />

      <ScrudList
        title="Steps (numbered stepper)"
        description="Shown left to right in this order; 4–6 steps read best."
        items={m.steps}
        fields={stepFields}
        blank={() => ({ title: '', desc: '', icon: '' })}
        onChange={(steps) => upd({ steps })}
      />

      <div className="flex items-center gap-2 sticky bottom-0 bg-white/80 backdrop-blur py-3">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-amber-600 to-amber-800 text-white text-sm font-semibold hover:from-amber-700 hover:to-amber-900 disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save milestones'}
        </button>
        <button
          onClick={() => {
            setM(clone(defaultContent.milestones));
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
