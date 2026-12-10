import { Fragment } from 'react';
import { Check, ChevronDown, ArrowRight } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { planIcon, planColor } from '../lib/planStyle';

// Plans-page sections, all driven by Admin → Site Content → Pricing Plans.

const isQuote = (price: string) => !/[0-9]/.test(price);

function Cell({ value }: { value: string | undefined }) {
  if (value === '✓') return <Check className="w-5 h-5 text-green-600 mx-auto" aria-label="Included" />;
  if (!value || value === '—') return <span className="text-gray-300">—</span>;
  return <span className={/^add-on/i.test(value) ? 'text-gray-500 italic' : 'text-gray-800'}>{value}</span>;
}

// "Compare all features" — a side-by-side table built from pricing.comparison.
export function PlanComparison() {
  const { pricing } = useContent();
  const plans = pricing.plans;
  if (!pricing.comparison.length) return null;
  return (
    <section id="compare" className="scroll-mt-28 mt-16">
      <h3 className="text-2xl md:text-3xl font-bold text-gray-900 text-center mb-2">{pricing.compareHeading}</h3>
      <p className="text-center text-sm text-gray-500 mb-6">{pricing.gstNote}</p>
      <div className="bg-white rounded-2xl shadow-lg overflow-x-auto">
        <table className="w-full min-w-[780px] text-sm">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="sticky left-0 z-10 bg-white text-left px-4 py-4 w-56 font-semibold text-gray-500">
                What you get
              </th>
              {plans.map((p) => (
                <th key={p.name} className="px-4 py-4 text-center align-bottom">
                  <div className="font-bold text-gray-900 text-base">{p.name}</div>
                  <div className="text-xs text-amber-700 font-semibold mt-0.5">
                    {p.price}
                    {isQuote(p.price) ? '' : ' + GST'}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pricing.comparison.map((g) => (
              <Fragment key={g.group}>
                <tr className="bg-amber-50/70">
                  <td colSpan={plans.length + 1} className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-amber-800">
                    {g.group}
                  </td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.label} className="border-b border-gray-100 align-top">
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-4 py-3 font-medium text-gray-700">
                      {r.label}
                    </th>
                    {plans.map((p, i) => (
                      <td key={p.name} className="px-4 py-3 text-center leading-snug">
                        <Cell value={r.values[i]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-center text-xs text-gray-400 mt-3 md:hidden">Swipe sideways to see every plan →</p>
    </section>
  );
}

// Add-ons price list, grouped. Hidden unless switched on in Admin → Add-ons;
// individual items (and empty groups) can be hidden too.
export function PlanAddOns() {
  const { pricing } = useContent();
  const groups = pricing.addOns
    .map((g) => ({ ...g, items: g.items.filter((it) => it.enabled !== false) }))
    .filter((g) => g.items.length > 0);
  if (!pricing.showAddOns || !groups.length) return null;
  return (
    <section id="add-ons" className="scroll-mt-28 mt-16">
      <h3 className="text-2xl md:text-3xl font-bold text-gray-900 text-center mb-2">{pricing.addOnsHeading}</h3>
      <p className="text-center text-sm text-gray-500 mb-6 max-w-2xl mx-auto">{pricing.addOnsNote}</p>
      <div className="grid md:grid-cols-2 gap-6">
        {groups.map((g) => (
          <div key={g.group} className="bg-white rounded-2xl shadow-lg p-6">
            <h4 className="font-bold text-gray-900 mb-2">{g.group}</h4>
            <ul className="divide-y divide-gray-100">
              {g.items.map((it) => (
                <li key={it.name} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 text-sm">{it.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{it.desc}</p>
                  </div>
                  <span className="flex-shrink-0 max-w-[45%] text-right text-sm font-semibold text-amber-700">
                    {it.price}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// Plans / payment / policy FAQ.
export function PlanFaq() {
  const { pricing } = useContent();
  if (!pricing.faqs.length) return null;
  return (
    <section id="plan-faq" className="scroll-mt-28 mt-16 max-w-3xl mx-auto">
      <h3 className="text-2xl md:text-3xl font-bold text-gray-900 text-center mb-6">{pricing.faqHeading}</h3>
      <div className="space-y-3">
        {pricing.faqs.map((f, i) => (
          <details key={i} className="group bg-white rounded-2xl border border-gray-200 p-5">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span className="font-semibold text-gray-900 text-[18px] leading-snug">{f.question}</span>
              <ChevronDown className="w-5 h-5 text-amber-700 flex-shrink-0 group-open:rotate-180 transition-transform" />
            </summary>
            <p className="text-gray-600 mt-3 leading-relaxed">{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

// "About our imprints" — one card per imprint, tied to its plan: same tier
// colour/icon as the plan card, the plan's price, and a jump to that plan.
// Signed-in authors see their own imprint marked.
export function PlanImprints({ onViewPlan, currentPlan }: { onViewPlan?: (plan: string) => void; currentPlan?: string | null }) {
  const { pricing } = useContent();
  const cards = pricing.imprints
    .filter((im) => im.enabled !== false)
    .map((im) => {
      // Older content: "Cursive Classics (Starter Plan)" → name + plan.
      const m = im.name.match(/^(.*?)\s*\(([^)]+?)\s*plan\)\s*$/i);
      const title = m ? m[1] : im.name;
      const planName = im.plan || (m ? m[2] : '');
      const idx = pricing.plans.findIndex((p) => p.name.toLowerCase() === planName.toLowerCase());
      return { title, planName, desc: im.desc, idx, plan: idx >= 0 ? pricing.plans[idx] : null };
    });
  if (!cards.length) return null;

  return (
    <section id="imprints" className="scroll-mt-28 mt-16">
      <h3 className="text-2xl md:text-3xl font-bold text-gray-900 text-center mb-2">{pricing.imprintsHeading}</h3>
      <p className="text-center text-sm text-gray-500 mb-8 max-w-2xl mx-auto">
        Every plan publishes under its own Cursive imprint — the name printed on your book’s spine and copyright page.
      </p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {cards.map((c, i) => {
          const tier = c.idx >= 0 ? c.idx : i;
          const Icon = planIcon(tier);
          const mine = !!currentPlan && c.plan?.name === currentPlan;
          return (
            <article
              key={`${c.title}-${i}`}
              className={`relative flex flex-col bg-white rounded-2xl shadow-lg overflow-hidden ${mine ? 'ring-4 ring-stone-700' : 'ring-1 ring-gray-100'}`}
            >
              <div className={`h-1.5 bg-gradient-to-r ${planColor(tier)}`} />
              <div className="p-6 flex flex-col flex-1">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className={`w-11 h-11 rounded-xl bg-gradient-to-br ${planColor(tier)} flex items-center justify-center`}>
                    <Icon className="w-5 h-5 text-white" />
                  </span>
                  {mine ? (
                    <span className="text-[11px] font-bold bg-stone-800 text-white px-2 py-0.5 rounded-full">YOUR IMPRINT</span>
                  ) : (
                    c.planName && (
                      <span className="text-[11px] font-bold uppercase tracking-wide bg-amber-50 text-amber-800 px-2 py-0.5 rounded-full">
                        {c.planName} plan
                      </span>
                    )
                  )}
                </div>
                <h4 className="text-xl font-bold text-gray-900 leading-tight">{c.title}</h4>
                {c.plan && (
                  <p className="text-sm font-semibold text-amber-700 mt-1">
                    {isQuote(c.plan.price) ? c.plan.price : `${c.plan.price} + GST`}
                  </p>
                )}
                <p className="text-sm text-gray-600 leading-relaxed mt-3 flex-1">{c.desc}</p>
                {c.plan && onViewPlan && (
                  <button
                    onClick={() => onViewPlan(c.plan!.name)}
                    className="mt-5 self-start inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-900"
                  >
                    View {c.plan.name} plan <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
