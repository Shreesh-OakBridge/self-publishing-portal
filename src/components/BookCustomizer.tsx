import { useEffect, useMemo, useState } from 'react';
import {
  Palette, Book, Layout, Ruler, Droplet, Layers, Sparkles, HelpCircle, Clock, Send, Loader2, CheckCircle, X, Lightbulb,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useContent } from '../content/ContentProvider';
import type { CustomizerOption, CustomizerSize, PricingPlan } from '../content/defaults';
import CustomizeQuestionnaire from './CustomizeQuestionnaire';
import { normalizeQuestions, questionnairePriceImpact, describeAnswers } from '../lib/customizerQuestions';
import { estimateTimeline, weeksRange, planTimeline, type ImageLevel } from '../lib/timeline';
import InfoTip from './InfoTip';
import { useCurrentPlan } from '../lib/useCurrentPlan';
import { track } from '../lib/track';

interface CustomizationData {
  paperType: string;
  interiorColor: string;
  binding: string;
  coverDesign: string;
  layoutOption: string;
  bookSize: string;
}

// Words assumed when the author hasn't told us yet (a typical book).
const DEFAULT_WORDS = 60000;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const isQuotePlan = (price: string) => !/[0-9]/.test(price || '');

const sizeDims = (size: CustomizerSize, binding: string) => {
  const d = binding === 'hardback' ? size.hb : size.pb;
  return `${d.w} × ${d.l} mm (${d.win}" × ${d.lin}")`;
};

interface Suggestion {
  id: string;
  text: string;
  ctaLabel?: string;
  field?: keyof CustomizationData;
  value?: string;
}

interface Answers {
  words: number;
  wordsGiven: boolean;
  images: ImageLevel;
  genre: string;
  ebookOnly: boolean;
  reprint: boolean;
}

function readAnswers(a: Record<string, string>): Answers {
  const n = Number(a.wordCount);
  const images = (['none', 'few', 'many'] as const).includes(a.images as ImageLevel) ? (a.images as ImageLevel) : 'none';
  return {
    words: Number.isFinite(n) && n > 0 ? n : DEFAULT_WORDS,
    wordsGiven: Number.isFinite(n) && n > 0,
    images,
    genre: (a.genre || '').toLowerCase(),
    ebookOnly: a.channel === 'ebook',
    reprint: a.printRun === 'reprint',
  };
}

// Rule-based recommendations from the selections and the questionnaire.
// At most one actionable suggestion per field (so rules never ping-pong),
// then short informational tips.
function getSuggestions(c: CustomizationData, ans: Answers): Suggestion[] {
  const out: Suggestion[] = [];
  const isLarge = c.bookSize === 'doubledemy';
  const isColour = c.interiorColor === 'color';
  const premiumCover = ['foil', 'embossed'].includes(c.coverDesign);
  const kids = /child|kid|picture|bedtime/.test(ans.genre);
  const photoBook = /photo|coffee|travel|cook|recipe|art/.test(ans.genre);
  const imageHeavy = ans.images === 'many' || kids || photoBook;

  // Layout
  if ((imageHeavy || isLarge) && c.layoutOption !== 'illustrated')
    out.push({ id: 'layout', text: 'With lots of pictures, an illustrated layout lets text and images work together.', ctaLabel: 'Use Illustrated Layout', field: 'layoutOption', value: 'illustrated' });
  // Interior colour
  if ((imageHeavy || isLarge || c.layoutOption === 'illustrated') && !isColour)
    out.push({ id: 'colour', text: 'Photos and illustrations come alive in full colour.', ctaLabel: 'Switch to Full Colour', field: 'interiorColor', value: 'color' });
  // Paper
  const colourNext = isColour || out.some((s) => s.id === 'colour');
  if (colourNext && c.paperType !== 'art130')
    out.push({ id: 'paper', text: 'Full-colour pages look sharpest on coated 130 GSM art paper.', ctaLabel: 'Use 130 GSM Art Paper', field: 'paperType', value: 'art130' });
  else if (!colourNext && c.binding === 'hardback' && !['cream90', 'art130'].includes(c.paperType))
    out.push({ id: 'paper', text: 'Hardbacks feel best on heavier 90 GSM premium cream paper.', ctaLabel: 'Use 90 GSM Premium Cream', field: 'paperType', value: 'cream90' });
  // Size
  if (ans.words > 120000 && ['demy', 'crown1'].includes(c.bookSize))
    out.push({ id: 'size', text: `At about ${ans.words.toLocaleString('en-IN')} words, a larger trim keeps the page count and spine manageable.`, ctaLabel: 'Use Royal size', field: 'bookSize', value: 'royal' });
  else if (photoBook && !isLarge)
    out.push({ id: 'size', text: 'Photo and coffee-table books shine at a large format.', ctaLabel: 'Use Double Demy', field: 'bookSize', value: 'doubledemy' });
  // Binding
  if ((premiumCover || (isColour && isLarge)) && c.binding !== 'hardback' && !ans.ebookOnly)
    out.push({ id: 'binding', text: 'A premium or large colour book feels and lasts best as a hardback.', ctaLabel: 'Make it Hardback', field: 'binding', value: 'hardback' });

  const actionable = out.slice(0, 4);

  // Tips (no button)
  const tips: Suggestion[] = [];
  if (ans.ebookOnly) tips.push({ id: 'tip-ebook', text: 'Selling mainly as an eBook? Keep the print edition simple (paperback, standard paper) — you keep 100% of eBook royalties.' });
  if (ans.reprint && !ans.ebookOnly) tips.push({ id: 'tip-reprint', text: 'Planning reprints? Paperback on 70 GSM keeps the per-copy cost low, so each reprint earns you more.' });
  if (!ans.wordsGiven) tips.push({ id: 'tip-words', text: 'Add your word count above for a more accurate timeline.' });
  return [...actionable, ...tips.slice(0, 2)];
}

// Typical trade-paperback density, to turn a word count into pages.
const WORDS_PER_PAGE = 300;

// Which plan suits this book: the needs score picks a tier, then the book's
// page count bumps it up to the first plan whose allowance (maxPages) fits.
function recommendPlan(plans: PricingPlan[], c: CustomizationData, ans: Answers): { plan: PricingPlan; reason: string } | null {
  const fixed = plans.filter((p) => !isQuotePlan(p.price));
  if (!fixed.length) return null;
  const pages = ans.wordsGiven ? Math.ceil(ans.words / WORDS_PER_PAGE) : 0;
  let score = 0;
  const why: string[] = [];
  if (ans.words > 100000) { score += 1; why.push('a longer manuscript'); }
  if (ans.images === 'many') { score += 2; why.push('lots of images'); } else if (ans.images === 'few') score += 1;
  if (c.interiorColor === 'color') { score += 1; why.push('a full-colour interior'); }
  if (['illustrated', 'custom'].includes(c.layoutOption)) { score += 1; why.push('a designed layout'); }
  if (c.binding === 'hardback' || ['foil', 'embossed'].includes(c.coverDesign)) { score += 1; why.push('premium finishing'); }
  const idx = Math.min(fixed.length - 1, score <= 1 ? 0 : score <= 3 ? 1 : 2);
  let plan = fixed[idx];
  if (pages && plan.maxPages && pages > plan.maxPages) {
    // Smallest plan at or above the needs tier whose page allowance fits;
    // beyond every allowance, the quote-based plan (if any) fits best.
    const order = plans.indexOf(plan);
    const fits = plans.slice(order).find((p) => !p.maxPages || pages <= p.maxPages);
    plan = fits ?? plans[plans.length - 1];
    why.unshift(`about ${pages} pages`);
  }
  const reason = why.length ? `Best fit for ${why.slice(0, 3).join(', ')}.` : 'Covers everything a straightforward book needs.';
  return { plan, reason };
}

function SectionHelp({ info }: { info?: { subtitle: string; body: string } }) {
  if (!info || (!info.subtitle && !info.body)) return null;
  return (
    <div className="-mt-2 mb-4">
      <p className="text-sm text-gray-600 mb-1">{info.subtitle}</p>
      <details className="group">
        <summary className="inline-flex items-center gap-1 text-sm font-medium text-amber-700 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <HelpCircle className="w-4 h-4" /> New to this? What’s this?
        </summary>
        <p className="mt-2 text-sm text-gray-600 bg-amber-50 border border-amber-100 rounded-xl p-3">{info.body}</p>
      </details>
    </div>
  );
}

// One option group (paper, cover, layout…). No prices are shown here — the
// relationship manager confirms costs with the author.
function OptionGroup({
  icon: Icon,
  title,
  help,
  options,
  value,
  onSelect,
  detail,
}: {
  icon: typeof Palette;
  title: string;
  help?: { subtitle: string; body: string };
  options: CustomizerOption[];
  value: string;
  onSelect: (id: string) => void;
  detail?: (o: CustomizerOption) => string | undefined;
}) {
  return (
    <div>
      <div className="flex items-center space-x-3 mb-4">
        <Icon className="w-6 h-6 text-amber-700" />
        <h3 className="text-2xl font-bold text-gray-900">{title}</h3>
      </div>
      <SectionHelp info={help} />
      <div className="grid grid-cols-2 gap-4">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => onSelect(o.id)}
            aria-pressed={value === o.id}
            className={`p-4 rounded-xl border-2 transition-all text-left ${
              value === o.id ? 'border-amber-500 bg-amber-50' : 'border-gray-300 bg-white hover:border-amber-300'
            }`}
          >
            <h4 className="font-bold text-gray-900">{o.name}</h4>
            <p className="text-sm text-gray-600">{o.desc}</p>
            {detail?.(o) && <p className="text-xs font-semibold text-amber-700 mt-1">{detail(o)}</p>}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function BookCustomizer() {
  const { user } = useAuth();
  const { customizer, pricing } = useContent();
  const { paperTypes, coverDesigns, layoutOptions, bookSizes, colorOptions, bindingOptions } = customizer;

  // Pre-load from query params when an author re-opens a saved design.
  const [customization, setCustomization] = useState<CustomizationData>(() => {
    const p = new URLSearchParams(window.location.search);
    return {
      paperType: p.get('paper') || 'std70',
      interiorColor: p.get('color') || 'bw',
      binding: p.get('binding') || 'paperback',
      coverDesign: p.get('cover') || 'standard',
      layoutOption: p.get('layout') || 'single',
      bookSize: p.get('size') || 'demy',
    };
  });
  const [selectedPlanName, setSelectedPlanName] = useState<string>(
    () => new URLSearchParams(window.location.search).get('plan') || '',
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const meta = user?.user_metadata ?? {};
  const [name, setName] = useState<string>(
    () => (meta.full_name as string) || [meta.first_name, meta.last_name].filter(Boolean).join(' ') || '',
  );
  const [email, setEmail] = useState<string>(user?.email ?? '');
  const [phone, setPhone] = useState<string>((meta.phone as string) || '');
  const [hp, setHp] = useState(''); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const questions = normalizeQuestions(customizer.questions);
  const ans = readAnswers(answers);

  const nameOf = (list: CustomizerOption[], id: string) => list.find((o) => o.id === id)?.name ?? id;

  const schedule = useMemo(
    () =>
      estimateTimeline({
        words: ans.words,
        images: ans.images,
        editing: true,
        illustration: ans.images === 'many' && customization.layoutOption === 'illustrated',
        colour: customization.interiorColor === 'color',
        hardback: customization.binding === 'hardback',
        premiumFinish: ['foil', 'embossed'].includes(customization.coverDesign),
        layout: customization.layoutOption,
        ebookOnly: ans.ebookOnly,
      }),
    [ans.words, ans.images, ans.ebookOnly, customization],
  );

  const suggestions = getSuggestions(customization, ans);
  // A signed-in author who already bought a plan: never recommend a lower
  // plan — recommend their own plan, or the upgrade this book needs.
  const myPlan = useCurrentPlan().plan;
  const rawRec = recommendPlan(pricing.plans, customization, ans);
  const planRec = (() => {
    if (!myPlan || !rawRec) return rawRec;
    const mine = pricing.plans.findIndex((p) => p.name === myPlan.name);
    const rec = pricing.plans.findIndex((p) => p.name === rawRec.plan.name);
    if (rec <= mine) return { plan: myPlan, reason: 'Your current plan covers this book.' };
    return { plan: rawRec.plan, reason: `Upgrade from ${myPlan.name}: ${rawRec.reason}` };
  })();
  // Pre-select the author's own plan once it's known.
  useEffect(() => {
    if (myPlan) setSelectedPlanName((cur) => cur || myPlan.name);
  }, [myPlan]);
  // Timeline follows the chosen plan, else the recommended one (a plan with a
  // fixed turnaround, e.g. Starter = 21 days, overrides the calculation).
  const effectivePlan = pricing.plans.find((p) => p.name === selectedPlanName) ?? planRec?.plan ?? null;
  const tl = planTimeline(effectivePlan, schedule);

  // Internal only: indicative add-on cost saved for the team (never shown).
  const internalAddOnCost = () => {
    const pick = (list: CustomizerOption[], id: string) => list.find((o) => o.id === id)?.price || 0;
    return (
      customizer.baseCost +
      pick(paperTypes, customization.paperType) +
      pick(colorOptions, customization.interiorColor) +
      pick(bindingOptions, customization.binding) +
      pick(coverDesigns, customization.coverDesign) +
      pick(layoutOptions, customization.layoutOption) +
      pick(bookSizes, customization.bookSize) +
      questionnairePriceImpact(questions, answers)
    );
  };

  const submit = async () => {
    if (hp.trim()) {
      setDone(true);
      return;
    }
    if (!name.trim()) return setError('Please enter your name.');
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email so your relationship manager can reach you.');
    setSubmitting(true);
    setError('');

    const planName = selectedPlanName || planRec?.plan.name || '';
    const summary = [
      `Preferred plan: ${selectedPlanName || '—'}${planRec ? ` (recommended: ${planRec.plan.name})` : ''}`,
      `Paper: ${nameOf(paperTypes, customization.paperType)}`,
      `Interior: ${nameOf(colorOptions, customization.interiorColor)}`,
      `Binding: ${nameOf(bindingOptions, customization.binding)}`,
      `Cover: ${nameOf(coverDesigns, customization.coverDesign)}`,
      `Layout: ${nameOf(layoutOptions, customization.layoutOption)}`,
      `Size: ${nameOf(bookSizes, customization.bookSize)}`,
      `Estimated timeline: ${tl.label}${tl.fixed ? ` (${effectivePlan?.name} plan; calculated ${weeksRange(schedule)})` : ''}`,
      ...describeAnswers(questions, answers).map((qa) => `${qa.question} ${qa.answer}`),
    ].join('\n');

    // 1) Save the configuration (authors see it in their account).
    const { error: cErr } = await supabase.from('book_customizations').insert([
      {
        session_id: `session_${Date.now()}`,
        user_id: user?.id ?? null,
        paper_type: customization.paperType,
        interior_color: customization.interiorColor,
        binding: customization.binding,
        cover_design: customization.coverDesign,
        layout_option: customization.layoutOption,
        book_size: customization.bookSize,
        estimated_price: internalAddOnCost(),
        questionnaire_answers: answers,
        contact_name: name.trim(),
        contact_email: email.trim(),
        contact_phone: phone.trim() || null,
        preferred_plan: selectedPlanName || null,
        recommended_plan: planRec?.plan.name ?? null,
        timeline_estimate: tl.label,
        status: 'new',
      },
    ]);
    if (cErr) console.error('Could not save customization:', cErr);

    // 2) Hand off to the team (emails them via the notify-lead webhook).
    const { error: lErr } = await supabase.from('publishing_leads').insert([
      {
        full_name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        genre: answers.genre?.trim() || null,
        manuscript_status: 'book preferences',
        preferred_plan: planName,
        message: `Design Your Book — preferences submitted\n\n${summary}`,
      },
    ]);
    setSubmitting(false);
    if (lErr) {
      console.error(lErr);
      setError('Could not send your preferences. Please try again, or contact us directly.');
      return;
    }
    track('click_event', { label: 'customize_submit', plan: planName || null });
    setDone(true);
  };

  const set = (patch: Partial<CustomizationData>) => setCustomization((c) => ({ ...c, ...patch }));
  const field =
    'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none';

  return (
    <section id="customizer" className="py-20 px-4 bg-gradient-to-br from-slate-50 to-gray-100">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6">{customizer.heading}</h2>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">{customizer.subheading}</p>
          <CustomizeQuestionnaire
            answers={answers}
            onAnswer={(id, v) => setAnswers((prev) => ({ ...prev, [id]: v }))}
            result={
              <div className="h-full bg-white border-2 border-amber-300 rounded-2xl p-5 shadow-sm" aria-live="polite">
                <p className="text-sm font-semibold text-gray-600 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700" /> Your estimated timeline
                </p>
                <p className="text-3xl font-bold text-amber-800 mt-1 inline-flex items-center gap-1.5">
                  {tl.label}
                  {tl.fixed && <InfoTip text={tl.note} tone="light" />}
                </p>
                {tl.fixed ? (
                  <p className="text-xs text-gray-500 mt-1">
                    {effectivePlan?.name} plan turnaround. On other plans, about {weeksRange(schedule)} for{' '}
                    {ans.words.toLocaleString('en-IN')} words.
                  </p>
                ) : (
                  <p className="text-xs text-gray-500 mt-1">
                    For about {ans.words.toLocaleString('en-IN')} words
                    {ans.wordsGiven ? '' : ' (typical book — add your word count)'}. Updates as you answer and choose options below.
                  </p>
                )}
                {!tl.fixed && (
                <details className="mt-2 group">
                  <summary className="text-xs font-semibold text-amber-700 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    See the breakdown
                  </summary>
                  <ul className="text-xs text-gray-600 space-y-1 mt-2">
                    {schedule.stages.map((st) => (
                      <li key={st.label} className="flex justify-between gap-3">
                        <span>{st.label}</span>
                        <span className="font-semibold">
                          {st.weeks} wk{st.weeks === 1 ? '' : 's'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
                )}
              </div>
            }
          />
        </div>

        <div className="grid lg:grid-cols-2 gap-12">
          <div className="space-y-8">
            <OptionGroup icon={Palette} title="Paper Type" help={customizer.explainers.paper} options={paperTypes} value={customization.paperType} onSelect={(id) => set({ paperType: id })} />
            <OptionGroup icon={Book} title="Cover Design" help={customizer.explainers.cover} options={coverDesigns} value={customization.coverDesign} onSelect={(id) => set({ coverDesign: id })} />
            <OptionGroup icon={Layout} title="Layout Style" help={customizer.explainers.layout} options={layoutOptions} value={customization.layoutOption} onSelect={(id) => set({ layoutOption: id })} />
            <div>
              <OptionGroup
                icon={Ruler}
                title="Book Size"
                help={customizer.explainers.size}
                options={bookSizes}
                value={customization.bookSize}
                onSelect={(id) => set({ bookSize: id })}
                detail={(o) => sizeDims(o as CustomizerSize, customization.binding)}
              />
              <p className="text-xs text-gray-500 mt-2">
                Dimensions shown for {customization.binding === 'hardback' ? 'Hardback' : 'Paperback'}. Spine width is calculated from your page count.
              </p>
            </div>
            <OptionGroup icon={Droplet} title="Interior Color" help={customizer.explainers.colour} options={colorOptions} value={customization.interiorColor} onSelect={(id) => set({ interiorColor: id })} />
            <OptionGroup icon={Layers} title="Binding" help={customizer.explainers.binding} options={bindingOptions} value={customization.binding} onSelect={(id) => set({ binding: id })} />
          </div>

          <div className="lg:sticky lg:top-24 h-fit">
            <div className="bg-white rounded-3xl shadow-xl p-6 sm:p-8 space-y-6">
              {/* Plan */}
              <div className="pb-6 border-b border-gray-200">
                <h3 className="text-lg font-bold text-gray-900 mb-1">Preferred plan</h3>
                <p className="text-sm text-gray-500 mb-3">Optional — your relationship manager will confirm the right fit.</p>
                <div className="grid grid-cols-2 gap-2">
                  {pricing.plans.map((pl) => {
                    const sel = selectedPlanName === pl.name;
                    const rec = planRec?.plan.name === pl.name && myPlan?.name !== pl.name;
                    const mine = myPlan?.name === pl.name;
                    return (
                      <button
                        key={pl.name}
                        type="button"
                        onClick={() => setSelectedPlanName(sel ? '' : pl.name)}
                        className={`relative text-left rounded-xl border-2 px-3 py-2 transition-all ${
                          sel ? 'border-amber-500 bg-amber-50' : 'border-gray-200 bg-white hover:border-amber-300'
                        }`}
                      >
                        {mine ? (
                          <span className="absolute -top-2 right-2 bg-stone-800 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                            Your plan
                          </span>
                        ) : (
                          rec && (
                            <span className="absolute -top-2 right-2 bg-amber-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                              {myPlan ? 'Upgrade' : 'Recommended'}
                            </span>
                          )
                        )}
                        <span className="block text-sm font-bold text-gray-900">{pl.name}</span>
                        <span className="block text-xs font-semibold text-amber-700">
                          {isQuotePlan(pl.price) ? pl.price : `${pl.price} + GST`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selection */}
              <div>
                <h3 className="text-xl font-bold text-gray-900 mb-3">Your selection</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {[
                    ['Paper', nameOf(paperTypes, customization.paperType)],
                    ['Interior', nameOf(colorOptions, customization.interiorColor)],
                    ['Binding', nameOf(bindingOptions, customization.binding)],
                    ['Cover', nameOf(coverDesigns, customization.coverDesign)],
                    ['Layout', nameOf(layoutOptions, customization.layoutOption)],
                    ['Size', nameOf(bookSizes, customization.bookSize)],
                  ].map(([k, v]) => (
                    <div key={k} className="min-w-0">
                      <dt className="text-xs text-gray-400">{k}</dt>
                      <dd className="font-semibold text-gray-800 truncate">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Recommendations */}
              <div>
                <h4 className="font-bold text-gray-900 flex items-center gap-2 mb-3">
                  <Sparkles className="w-5 h-5 text-amber-700" /> Recommended for your book
                </h4>
                <div className="space-y-3">
                  {planRec && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <p className="text-sm text-gray-700">
                        <strong>{planRec.plan.name} plan</strong> — {planRec.reason}
                      </p>
                      {selectedPlanName !== planRec.plan.name && (
                        <button
                          onClick={() => setSelectedPlanName(planRec.plan.name)}
                          className="mt-1 text-sm font-semibold text-amber-700 hover:text-amber-900"
                        >
                          Choose {planRec.plan.name} →
                        </button>
                      )}
                    </div>
                  )}
                  {suggestions.map((s) => (
                    <div
                      key={s.id}
                      className={`rounded-xl p-3 border ${s.field ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-200'}`}
                    >
                      <p className="text-sm text-gray-700 flex gap-2">
                        {!s.field && <Lightbulb className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />}
                        {s.text}
                      </p>
                      {s.field && s.value && (
                        <button
                          onClick={() => set({ [s.field as string]: s.value } as Partial<CustomizationData>)}
                          className="mt-1 text-sm font-semibold text-amber-700 hover:text-amber-900"
                        >
                          {s.ctaLabel} →
                        </button>
                      )}
                    </div>
                  ))}
                  {!planRec && suggestions.length === 0 && (
                    <p className="text-sm text-gray-500">Your choices look great for this book.</p>
                  )}
                </div>
              </div>

              {/* Contact + submit */}
              <div className="pt-6 border-t border-gray-200 space-y-3">
                <h4 className="font-bold text-gray-900">Where should we reach you?</h4>
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={hp}
                  onChange={(e) => setHp(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />
                <input className={field} placeholder="Your name *" value={name} onChange={(e) => setName(e.target.value)} />
                <div className="grid sm:grid-cols-2 gap-3">
                  <input className={field} type="email" placeholder="Email *" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <input className={field} type="tel" placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  onClick={submit}
                  disabled={submitting}
                  className="w-full bg-gradient-to-r from-amber-600 to-amber-800 text-white py-4 rounded-xl font-semibold hover:from-amber-700 hover:to-amber-900 transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                  {customizer.submitLabel}
                </button>
                <p className="text-xs text-gray-500 text-center">
                  No payment now. Your relationship manager confirms plan, costs and schedule with you.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {done && (
        <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={() => setDone(false)}>
          <div
            role="dialog"
            aria-modal="true"
            className="modal-panel bg-white rounded-2xl shadow-xl w-full max-w-md p-8 text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={() => setDone(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
            <CheckCircle className="w-14 h-14 text-green-600 mx-auto mb-3" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">{customizer.successTitle}</h3>
            <p className="text-gray-600 mb-6">{customizer.successText}</p>
            <button onClick={() => setDone(false)} className="w-full bg-gray-900 text-white py-2.5 rounded-xl font-semibold hover:bg-gray-800">
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
