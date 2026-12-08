import { useEffect, useMemo, useState } from 'react';
import { Clock, Tag, ArrowRight, ArrowLeft, RotateCcw, CheckCircle, ListChecks } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import type { PlannerOption } from '../content/defaults';
import { resolveServiceIcon } from '../lib/serviceIcons';
import { estimateTimeline, weeksRange, planTimeline } from '../lib/timeline';
import InfoTip from './InfoTip';
import { useAuth } from '../lib/auth';
import { go } from '../lib/basePath';
import { track } from '../lib/track';
import TalkToUsModal from './TalkToUsModal';

const priceToNumber = (p: string) => Number((p || '').replace(/[^0-9.]/g, '')) || 0;
const isQuote = (p: string) => !/[0-9]/.test(p || '');
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

// Authors think in words; printing is priced per page. Convert with a typical
// trade-paperback density (~300 words/page). Clearly an estimate either way.
const WORDS_PER_PAGE = 300;

// Indicative per-copy printing rates (₹). Deliberately conservative and clearly
// labelled as an estimate — the final quote is always confirmed by the team.
// Referenced against typical Indian print-on-demand pricing.
const PRINT = {
  bwPerPage: 0.6,
  colourPerPage: 4,
  hardbackPerCopy: 120,
  handlingPerCopy: 15,
};

// Share of pages printed in colour for a "mixed" interior.
const MIXED_COLOUR_SHARE = 0.25;

const visible = (opts: PlannerOption[]) => opts.filter((o) => o.enabled !== false);

const LAST_STEP = 6; // 1–5 = questions, 6 = estimate

export default function Planner() {
  const { journeys, pricing, planner } = useContent();
  const HAVE = visible(planner.haveOptions);
  const HELP = visible(planner.helpOptions);
  const COLOURS = visible(planner.colourOptions);
  const BINDINGS = visible(planner.bindingOptions);
  const TIMELINES = visible(planner.timelineOptions);
  const params = new URLSearchParams(window.location.search);
  const journeySlug = params.get('journey');
  const journey = journeys.items.find((j) => j.slug === journeySlug);

  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [have, setHave] = useState<string[]>([]);
  const [help, setHelp] = useState<string[]>([]);
  const [words, setWords] = useState(60000);
  const [colour, setColour] = useState(COLOURS[0]?.key ?? 'bw');
  const [binding, setBinding] = useState(BINDINGS[0]?.key ?? 'paperback');
  const [copies, setCopies] = useState(100);
  const [timeline, setTimeline] = useState(TIMELINES[TIMELINES.length - 1]?.key ?? '');
  const [talkOpen, setTalkOpen] = useState(false);

  useEffect(() => {
    track('view', { page: 'planner', journey: journeySlug ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Multi-select with exclusive options (e.g. "Just an idea" clears the rest)
  // and an "All of the above" chip that selects every non-exclusive option.
  const toggle = (opts: PlannerOption[], list: string[], set: (v: string[]) => void, key: string) => {
    if (list.includes(key)) return set(list.filter((k) => k !== key));
    const opt = opts.find((o) => o.key === key);
    if (opt?.exclusive) return set([key]);
    const exclusive = new Set(opts.filter((o) => o.exclusive).map((o) => o.key));
    set([...list.filter((k) => !exclusive.has(k)), key]);
  };
  const allKeys = (opts: PlannerOption[]) => opts.filter((o) => !o.exclusive).map((o) => o.key);
  const allSelected = (opts: PlannerOption[], list: string[]) => {
    const keys = allKeys(opts);
    return keys.length > 0 && keys.every((k) => list.includes(k));
  };
  const toggleAll = (opts: PlannerOption[], list: string[], set: (v: string[]) => void) =>
    set(allSelected(opts, list) ? [] : allKeys(opts));
  const labelOf = (opts: PlannerOption[], key: string) => opts.find((o) => o.key === key)?.label ?? key;
  const isColour = colour === 'colour';
  const isMixed = colour === 'mixed';
  const hasHardback = binding === 'hardback' || binding === 'both';

  // ── estimate model (heuristic; final price always confirmed by our team) ──
  const estimate = useMemo(() => {
    const plans = pricing.plans;
    // More services needed → higher-tier plan.
    const idx = Math.min(help.length <= 1 ? 0 : help.length === 2 ? 1 : help.length <= 4 ? 2 : 3, plans.length - 1);
    const plan = plans[Math.max(0, idx)];
    const planIsQuote = !plan || isQuote(plan.price);
    const base = planIsQuote ? 0 : priceToNumber(plan.price);

    // Word count → approximate printed pages → printing cost.
    const pages = Math.max(1, Math.ceil(words / WORDS_PER_PAGE));
    const wantsPrint = help.includes('printing');
    const perPage = isColour
      ? PRINT.colourPerPage
      : isMixed
      ? PRINT.bwPerPage + (PRINT.colourPerPage - PRINT.bwPerPage) * MIXED_COLOUR_SHARE
      : PRINT.bwPerPage;
    // "Both" editions: assume an even split between paperback and hardback.
    const hardbackShare = binding === 'hardback' ? 1 : binding === 'both' ? 0.5 : 0;
    const perCopy = pages * perPage + PRINT.hardbackPerCopy * hardbackShare + PRINT.handlingPerCopy;
    const printing = wantsPrint && copies > 0 ? Math.round(copies * perCopy) : 0;

    const subtotal = base + printing;
    const low = subtotal;
    const high = Math.round(subtotal * 1.2);

    // Production schedule, calculated from the book itself.
    const schedule = estimateTimeline({
      words,
      images: have.includes('photos') ? 'few' : 'none',
      editing: help.includes('editing'),
      illustration: help.includes('illustration'),
      colour: isColour || isMixed,
      hardback: hasHardback,
      premiumFinish: false,
      layout: help.includes('illustration') ? 'illustrated' : 'single',
      ebookOnly: false,
    });
    // Plans with a fixed turnaround (e.g. Starter = 21 days) override it.
    const planTl = planTimeline(plan, schedule);
    const tl = planTl.fixed ? `${planTl.label} turnaround` : `${planTl.label} production`;
    return { plan, planIsQuote, base, printing, low, high, tl, planTl, schedule, wantsPrint, pages };
  }, [help, have, copies, words, isColour, isMixed, binding, hasHardback, pricing.plans]);

  const next = () => setStep((s) => Math.min(LAST_STEP, s + 1));
  const back = () => setStep((s) => Math.max(1, s - 1));
  const reset = () => {
    setHave([]); setHelp([]); setWords(60000); setColour(COLOURS[0]?.key ?? 'bw');
    setBinding(BINDINGS[0]?.key ?? 'paperback'); setCopies(100);
    setTimeline(TIMELINES[TIMELINES.length - 1]?.key ?? ''); setStep(1);
  };

  const seeEstimate = () => {
    track('planner_complete', {
      journey: journeySlug ?? null,
      help: help.join(','),
      words,
      colour,
      binding,
      copies,
      timeline,
      plan: estimate.plan?.name ?? null,
    });
    setStep(LAST_STEP);
  };

  const startPlan = () => {
    track('get_started', { source: 'planner', plan: estimate.plan?.name ?? null, journey: journeySlug ?? null });
    if (estimate.planIsQuote) {
      go(`/quote?plan=${encodeURIComponent(estimate.plan?.name || '')}`);
    } else {
      go(`/checkout?plan=${encodeURIComponent(estimate.plan?.name || '')}`);
    }
  };

  const chip = (active: boolean) =>
    `flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium text-left transition-all ${
      active ? 'border-amber-500 bg-amber-50 text-amber-800 ring-1 ring-amber-300' : 'border-gray-300 text-gray-700 hover:border-amber-300'
    }`;

  const field = 'w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all';

  return (
    <section className="py-10 md:py-16 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">{planner.heading}</h1>
          <p className="text-gray-600">
            {journey ? `For your ${journey.title.toLowerCase()}: ` : ''}
            {planner.subheading}
          </p>
        </div>

        {step < LAST_STEP && (
          <>
            {/* progress */}
            <div className="flex items-center gap-2 mb-8">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? 'bg-amber-500' : 'bg-gray-200'}`} />
              ))}
            </div>

            <div className="bg-white rounded-2xl border p-6 md:p-8 min-h-[280px]">
              {step === 1 && (
                <MultiStep
                  title={planner.haveTitle}
                  hint={planner.haveHint}
                  options={HAVE}
                  selected={have}
                  allLabel={planner.allOfAboveLabel}
                  allSelected={allSelected(HAVE, have)}
                  onToggle={(k) => toggle(HAVE, have, setHave, k)}
                  onToggleAll={() => toggleAll(HAVE, have, setHave)}
                  chip={chip}
                />
              )}

              {step === 2 && (
                <MultiStep
                  title={planner.helpTitle}
                  hint={planner.helpHint}
                  options={HELP}
                  selected={help}
                  allLabel={planner.allOfAboveLabel}
                  allSelected={allSelected(HELP, help)}
                  onToggle={(k) => toggle(HELP, help, setHelp, k)}
                  onToggleAll={() => toggleAll(HELP, help, setHelp)}
                  chip={chip}
                />
              )}

              {step === 3 && (
                <>
                  <h2 className="text-xl font-bold text-gray-900 mb-1">{planner.detailsTitle}</h2>
                  <p className="text-gray-500 text-sm mb-5">{planner.detailsHint}</p>
                  <div className="space-y-5">
                    <div>
                      <label className="block text-gray-700 font-semibold mb-2 text-sm">Approximate word count</label>
                      <input
                        type="number"
                        min={1}
                        step={1000}
                        value={words}
                        onChange={(e) => setWords(Math.max(1, Number(e.target.value) || 0))}
                        className={field}
                        placeholder="60000"
                      />
                      <p className="text-xs text-gray-400 mt-1">≈ {estimate.pages.toLocaleString()} printed pages</p>
                    </div>
                    <div>
                      <label className="block text-gray-700 font-semibold mb-2 text-sm">Interior colour</label>
                      <div className="grid sm:grid-cols-3 gap-3">
                        {COLOURS.map((o) => (
                          <button key={o.key} onClick={() => setColour(o.key)} className={`${chip(colour === o.key)} flex-col items-start`} title={o.note}>
                            <span>{o.label}</span>
                            {o.note && <span className="text-xs font-normal text-gray-500">{o.note}</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-gray-700 font-semibold mb-2 text-sm">Binding</label>
                      <div className="grid sm:grid-cols-3 gap-3">
                        {BINDINGS.map((o) => (
                          <button key={o.key} onClick={() => setBinding(o.key)} className={`${chip(binding === o.key)} flex-col items-start`} title={o.note}>
                            <span>{o.label}</span>
                            {o.note && <span className="text-xs font-normal text-gray-500">{o.note}</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {step === 4 && (
                <>
                  <h2 className="text-xl font-bold text-gray-900 mb-1">{planner.copiesTitle}</h2>
                  <p className="text-gray-500 text-sm mb-6">Drag the slider or type an exact number — you can change it later.</p>
                  <div className="flex items-center justify-center gap-3 mb-6">
                    <input
                      type="number"
                      min={1}
                      value={copies}
                      onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 0))}
                      className="w-32 text-center text-2xl font-bold text-amber-700 border-2 border-amber-200 rounded-xl py-2 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none"
                    />
                    <span className="text-gray-500">copies</span>
                  </div>
                  <input
                    type="range" min={1} max={5000} step={1} value={Math.min(copies, 5000)}
                    onChange={(e) => setCopies(Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                  <div className="flex justify-between text-xs text-gray-400 mt-2"><span>1</span><span>5000+</span></div>
                  <p className="text-xs text-gray-400 mt-3 text-center">Larger print runs lower the per-copy cost.</p>
                </>
              )}

              {step === 5 && (
                <>
                  <h2 className="text-xl font-bold text-gray-900 mb-1">{planner.timelineTitle}</h2>
                  <p className="text-gray-500 text-sm mb-5">{planner.timelineHint}</p>
                  <div className="space-y-3">
                    {TIMELINES.map(({ key, label, note, icon }, i) => {
                      const Icon = icon ? resolveServiceIcon(icon, i) : Clock;
                      return (
                        <button key={key} onClick={() => setTimeline(key)} className={`${chip(timeline === key)} w-full justify-between`}>
                          <span className="flex items-center gap-2"><Icon className="w-4 h-4" /> {label}</span>
                          <span className="text-xs text-gray-500">{note}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-gray-500 mt-4 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Estimated production time for your book: <strong>{estimate.planTl.label}</strong>
                    {estimate.planTl.fixed && <InfoTip text={estimate.planTl.note} tone="light" />}
                  </p>
                </>
              )}
            </div>

            <div className="flex items-center justify-between mt-6">
              <button
                onClick={back}
                disabled={step === 1}
                className="inline-flex items-center gap-1 px-4 py-2 text-gray-600 disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              {step < 5 ? (
                <button
                  onClick={next}
                  className="inline-flex items-center gap-2 bg-amber-600 text-white px-6 py-3 rounded-full font-semibold hover:bg-amber-700"
                >
                  Next <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={seeEstimate}
                  className="inline-flex items-center gap-2 bg-amber-600 text-white px-6 py-3 rounded-full font-semibold hover:bg-amber-700"
                >
                  See my estimate <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </>
        )}

        {step === LAST_STEP && (
          <div className="space-y-5">
            <div className="bg-gradient-to-br from-amber-600 to-amber-800 text-white rounded-3xl p-8 text-center">
              <p className="uppercase tracking-wide text-white/80 text-xs mb-2">Indicative estimate</p>
              {estimate.planIsQuote ? (
                <>
                  <p className="text-4xl md:text-5xl font-bold mb-2">Custom quote</p>
                  {estimate.printing > 0 && (
                    <p className="text-white/90 text-sm mb-1">
                      Printing alone ≈ {inr(estimate.printing)} for {copies >= 5000 ? '5000+' : copies} copies
                    </p>
                  )}
                </>
              ) : (
                <p className="text-4xl md:text-5xl font-bold mb-2">
                  {inr(estimate.low)} – {inr(estimate.high)}
                </p>
              )}
              <p className="text-white/90 flex items-center justify-center gap-2">
                <Clock className="w-4 h-4" /> {estimate.tl}
                {estimate.planTl.fixed && <InfoTip text={estimate.planTl.note} />}
              </p>
            </div>

            <div className="bg-white rounded-2xl border p-6">
              <div className="flex items-center gap-2 mb-3">
                <Tag className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-bold text-gray-900">Recommended plan: {estimate.plan?.name}</h2>
              </div>
              <p className="text-gray-600 mb-4">
                Based on your selections, the <strong>{estimate.plan?.name}</strong> plan ({estimate.plan?.price}) is the best fit.
                {estimate.printing > 0 && ` A print run of ${copies >= 5000 ? '5000+' : copies} copies (${words.toLocaleString()} words ≈ ${estimate.pages} pages, ${labelOf(COLOURS, colour).toLowerCase()}, ${labelOf(BINDINGS, binding).toLowerCase()}) is included in the figures above.`}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
                <div className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-2">
                  <div className="text-gray-400 text-xs">Words</div>
                  <div className="font-semibold text-gray-800">{words.toLocaleString()}</div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-2">
                  <div className="text-gray-400 text-xs">Interior</div>
                  <div className="font-semibold text-gray-800">{labelOf(COLOURS, colour)}</div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-2">
                  <div className="text-gray-400 text-xs">Binding</div>
                  <div className="font-semibold text-gray-800">{labelOf(BINDINGS, binding)}</div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-2">
                  <div className="text-gray-400 text-xs">Copies</div>
                  <div className="font-semibold text-gray-800">{copies >= 5000 ? '5000+' : copies}</div>
                </div>
              </div>

              {help.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {help.map((k) => {
                    return (
                      <span key={k} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">
                        <CheckCircle className="w-3.5 h-3.5" /> {labelOf(HELP, k)}
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50/50 p-4">
                <p className="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700" /> Production schedule: {estimate.planTl.label}
                  {estimate.planTl.fixed && <InfoTip text={estimate.planTl.note} tone="light" />}
                </p>
                {estimate.planTl.fixed ? (
                  <p className="text-xs text-gray-600">
                    {estimate.plan?.name} plan turnaround. On other plans, about {weeksRange(estimate.schedule)} for this book.
                  </p>
                ) : (
                <ul className="text-xs text-gray-600 space-y-1">
                  {estimate.schedule.stages.map((st) => (
                    <li key={st.label} className="flex justify-between gap-3">
                      <span>{st.label}</span>
                      <span className="font-semibold">{st.weeks} wk{st.weeks === 1 ? '' : 's'}</span>
                    </li>
                  ))}
                </ul>
                )}
                {timeline && <p className="text-xs text-gray-500 mt-2">Your preference: {labelOf(TIMELINES, timeline)}</p>}
              </div>
              <p className="text-xs text-gray-400 mt-3">
                This is an indicative estimate. Your final quote is confirmed by our team after we review your project.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <button onClick={startPlan} className="bg-amber-600 text-white px-5 py-3 rounded-xl font-semibold hover:bg-amber-700">
                {estimate.planIsQuote ? `Request ${estimate.plan?.name} quote` : `Start with ${estimate.plan?.name}`}
              </button>
              <button onClick={() => go('/quote')} className="border border-gray-300 text-gray-700 px-5 py-3 rounded-xl font-semibold hover:bg-gray-50">
                Get a detailed quote
              </button>
              <button onClick={() => setTalkOpen(true)} className="border border-gray-300 text-gray-700 px-5 py-3 rounded-xl font-semibold hover:bg-gray-50">
                Talk to us
              </button>
            </div>

            <div className="text-center">
              <button onClick={reset} className="inline-flex items-center gap-1 text-gray-500 text-sm hover:text-gray-700">
                <RotateCcw className="w-4 h-4" /> Start over
              </button>
            </div>
          </div>
        )}
      </div>

      <TalkToUsModal
        open={talkOpen}
        onClose={() => setTalkOpen(false)}
        plan={estimate.plan?.name ?? null}
        name={(user?.user_metadata?.full_name as string) || ''}
        email={user?.email ?? ''}
        context={[
          journey ? `Journey: ${journey.title}` : '',
          `Already has: ${have.map((k) => labelOf(HAVE, k)).join(', ') || '—'}`,
          `Help needed: ${help.map((k) => labelOf(HELP, k)).join(', ') || '—'}`,
          `Book: ${words.toLocaleString()} words (≈ ${estimate.pages} pages), ${labelOf(COLOURS, colour)}, ${labelOf(BINDINGS, binding)}`,
          `Copies: ${copies >= 5000 ? '5000+' : copies}`,
          `Timeline preference: ${labelOf(TIMELINES, timeline) || '—'} · ${estimate.tl}`,
          estimate.plan ? `Recommended plan: ${estimate.plan.name} (${estimate.plan.price})` : '',
          estimate.planIsQuote
            ? `Indicative: Custom quote${estimate.printing > 0 ? ` + printing ≈ ${inr(estimate.printing)}` : ''}`
            : `Indicative estimate: ${inr(estimate.low)} – ${inr(estimate.high)}`,
        ]
          .filter(Boolean)
          .join('\n')}
      />
    </section>
  );
}

// One multi-select step: options from the CMS + an "All of the above" chip.
function MultiStep({
  title,
  hint,
  options,
  selected,
  allLabel,
  allSelected,
  onToggle,
  onToggleAll,
  chip,
}: {
  title: string;
  hint: string;
  options: PlannerOption[];
  selected: string[];
  allLabel: string;
  allSelected: boolean;
  onToggle: (key: string) => void;
  onToggleAll: () => void;
  chip: (active: boolean) => string;
}) {
  const showAll = options.filter((o) => !o.exclusive).length > 1;
  return (
    <>
      <h2 className="text-xl font-bold text-gray-900 mb-1">{title}</h2>
      <p className="text-gray-500 text-sm mb-5">{hint}</p>
      <div className="grid grid-cols-2 gap-3">
        {options.map((o, i) => {
          const Icon = resolveServiceIcon(o.icon, i);
          return (
            <button key={o.key} onClick={() => onToggle(o.key)} className={chip(selected.includes(o.key))} title={o.note}>
              <Icon className="w-4 h-4 flex-shrink-0" /> {o.label}
            </button>
          );
        })}
        {showAll && (
          <button onClick={onToggleAll} className={`${chip(allSelected)} col-span-2 justify-center`}>
            <ListChecks className="w-4 h-4 flex-shrink-0" /> {allLabel}
          </button>
        )}
      </div>
    </>
  );
}
