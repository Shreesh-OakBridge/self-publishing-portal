import { useState } from 'react';
import { Save, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { defaultContent } from '../content/defaults';
import type { MilestonesContent, MilestoneStep, MilestoneStat } from '../content/defaults';
import { saveContent } from '../lib/contentAdmin';
import ScrudList, { type ScrudField } from './ScrudList';

// Admin → Homepage Milestones: every word, stat and step on the "How it
// works" banner (headings, stats, the step-by-step timeline and its CTA).
const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const statFields: ScrudField<MilestoneStat>[] = [
  { key: 'value', label: 'Big number / value', type: 'text', required: true, placeholder: 'e.g. 30+' },
  { key: 'label', label: 'Caption', type: 'text', required: true, placeholder: 'e.g. years of publishing experience' },
];

const stepFields: ScrudField<MilestoneStep>[] = [
  { key: 'title', label: 'Step title', type: 'text', required: true },
  { key: 'startWeek', label: 'Starts in week', type: 'number', help: '0 = at the start.' },
  { key: 'endWeek', label: 'Ends in week', type: 'number', help: 'Sets the bar length on the timeline graph.' },
  { key: 'icon', label: 'Icon', type: 'icon' },
  { key: 'desc', label: 'Description', type: 'textarea' },
];

const TEXTS: { key: keyof MilestonesContent; label: string; long?: boolean }[] = [
  { key: 'eyebrow', label: 'Small label above the heading' },
  { key: 'heading', label: 'Heading' },
  { key: 'subheading', label: 'Subheading', long: true },
  { key: 'footnote', label: 'Footnote under the timeline', long: true },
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
    const bad = m.steps.find((s) => s.endWeek < s.startWeek);
    if (bad) {
      setStatus({ type: 'err', msg: `“${bad.title}” ends before it starts — check its weeks.` });
      return;
    }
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
        blank={() => ({ value: '', label: '' })}
        onChange={(stats) => upd({ stats })}
      />

      <ScrudList
        title="Steps (timeline graph)"
        description="Each step’s weeks set where its bar sits on the graph."
        items={m.steps}
        fields={stepFields}
        blank={() => {
          const last = m.steps[m.steps.length - 1];
          const start = last ? last.endWeek : 0;
          return { title: '', desc: '', icon: '', startWeek: start, endWeek: start + 1 };
        }}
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
