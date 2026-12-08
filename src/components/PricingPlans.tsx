import { useState, useEffect, useRef } from 'react';
import { Check, Crown, Zap, Rocket, Sparkles, ChevronDown, ChevronUp, X, Table2 } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import type { PricingPlan } from '../content/defaults';
import { useAuth } from '../lib/auth';
import { go } from '../lib/basePath';
import { track } from '../lib/track';
import AuthModal from './AuthModal';
import TalkToUsModal from './TalkToUsModal';
import { PlanComparison, PlanAddOns, PlanFaq } from './PlanSections';
import { UpgradeRequestModal } from './UpgradeNudge';
import { useCurrentPlan } from '../lib/useCurrentPlan';

const planIcons = [Zap, Rocket, Crown, Sparkles];
// One brand palette — gold through to ink brown.
const planColors = [
  'from-amber-400 to-amber-600',
  'from-amber-500 to-amber-700',
  'from-amber-600 to-amber-800',
  'from-stone-600 to-stone-800',
];

// Number of features shown before the list collapses (cards carry the 6
// headline deliverables; the full detail lives in the comparison table).
const COLLAPSED_COUNT = 6;

const scrollToId = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

// A plan whose price has no digits (e.g. "Custom") is quote-based: it routes to
// the Request-a-quote flow instead of straight to checkout.
const isQuotePlan = (price: string) => !/[0-9]/.test(price);


function PlanCard({
  plan,
  planIndex,
  isSelected,
  onSelect,
  onCollapse,
  onGetStarted,
  isCurrent = false,
  isUpgrade = false,
  onUpgrade,
}: {
  plan: PricingPlan;
  planIndex: number;
  isSelected: boolean;
  onSelect: (name: string) => void;
  onCollapse: () => void;
  onGetStarted: (name: string) => void;
  // Signed-in author: the plan they bought, and the next one up.
  isCurrent?: boolean;
  isUpgrade?: boolean;
  onUpgrade?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const Icon = planIcons[planIndex % planIcons.length];
  const color = planColors[planIndex % planColors.length];
  const canCollapse = plan.features.length > COLLAPSED_COUNT;
  const quote = isQuotePlan(plan.price);
  // Selected card shows everything; others stay compact.
  const visibleFeatures = isSelected ? plan.features : plan.features.slice(0, COLLAPSED_COUNT);

  // When this card becomes selected, scroll its top just below the fixed nav
  // so the whole plan can be read from the top.
  useEffect(() => {
    if (isSelected && cardRef.current) {
      const y = cardRef.current.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  }, [isSelected]);

  const ringClass = isSelected
    ? 'ring-4 ring-amber-500 shadow-2xl'
    : isCurrent
    ? 'ring-4 ring-stone-700'
    : isUpgrade
    ? 'ring-4 ring-orange-400 shadow-2xl'
    : plan.popular
    ? 'ring-4 ring-amber-400'
    : 'ring-1 ring-transparent';

  return (
    <div
      ref={cardRef}
      onClick={() => onSelect(plan.name)}
      role="button"
      aria-pressed={isSelected}
      className={`relative bg-white rounded-3xl shadow-xl overflow-hidden transition-all cursor-pointer hover:shadow-2xl hover:scale-[1.02] ${
        isSelected ? 'scale-[1.02]' : ''
      } ${ringClass}`}
    >
      {/* Banner strip — SELECTED takes priority over MOST POPULAR; keeps headers aligned */}
      <div
        className={`h-9 flex items-center justify-center text-white font-bold text-sm ${
          isSelected
            ? 'bg-gradient-to-r from-amber-600 to-amber-800'
            : isCurrent
            ? 'bg-stone-800'
            : isUpgrade
            ? 'bg-gradient-to-r from-orange-500 to-red-500'
            : plan.popular
            ? 'bg-gradient-to-r from-amber-500 to-amber-700'
            : ''
        }`}
      >
        {isSelected
          ? '✓ SELECTED'
          : isCurrent
          ? '✓ YOUR PLAN'
          : isUpgrade
          ? '⬆ RECOMMENDED UPGRADE'
          : plan.popular
          ? 'MOST POPULAR'
          : ''}
      </div>

      <div className="p-8">
        <div
          className={`w-16 h-16 bg-gradient-to-br ${color} rounded-2xl flex items-center justify-center mb-4`}
        >
          <Icon className="w-8 h-8 text-white" />
        </div>

        <h3 className="text-3xl font-bold text-gray-900 mb-2">{plan.name}</h3>
        <p className="text-gray-600 mb-4 min-h-[3rem]">{plan.tagline}</p>

        <div className="mb-6 flex items-baseline gap-x-2 whitespace-nowrap">
          <span className={`${quote ? 'text-2xl' : 'text-3xl'} font-bold text-gray-900`}>{plan.price}</span>
          {!quote && <span className="text-sm text-gray-500">+ GST</span>}
        </div>

        {isCurrent ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              go('/account#orders');
            }}
            className="w-full border-2 border-stone-700 text-stone-800 py-3 rounded-xl font-semibold hover:bg-stone-50 transition-all mb-6"
          >
            Your current plan · Manage
          </button>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isUpgrade && onUpgrade) onUpgrade();
              else onGetStarted(plan.name);
            }}
            className={`w-full bg-gradient-to-r ${color} text-white py-3 rounded-xl font-semibold hover:shadow-lg transition-all mb-6`}
          >
            {isUpgrade ? `Upgrade to ${plan.name}` : quote ? 'Request a quote' : 'Get Started'}
          </button>
        )}

        <div className="space-y-4">
          <h4 className="font-bold text-gray-900 text-lg border-b pb-2">What's Included:</h4>
          {visibleFeatures.map((feature, index) => (
            <div key={index} className="flex items-start space-x-3">
              <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
              <span className="text-gray-700 text-sm">{feature}</span>
            </div>
          ))}

          {canCollapse && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (isSelected) onCollapse();
                else onSelect(plan.name);
              }}
              aria-expanded={isSelected}
              className="flex items-center space-x-1 text-sm font-semibold text-amber-700 hover:text-amber-900 pt-1"
            >
              <span>
                {isSelected ? 'Show less' : `View full plan (${plan.features.length} features)`}
              </span>
              {isSelected ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              scrollToId('compare');
            }}
            className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 hover:text-amber-900 pt-1"
          >
            <Table2 className="w-4 h-4" /> Compare all features
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PricingPlans() {
  const { pricing } = useContent();
  const { user } = useAuth();
  const planInfo = useCurrentPlan();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  // Quote-based plan (e.g. Custom) the visitor wants to talk to us about.
  const [quotePlan, setQuotePlan] = useState<string | null>(null);
  // Pre-select a plan when arriving from the homepage teaser (/plans?plan=...).
  const planParam = new URLSearchParams(window.location.search).get('plan');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(planParam);
  const [detailPlan, setDetailPlan] = useState<PricingPlan | null>(null);

  // Funnel step: viewing the plans/pricing (product view).
  useEffect(() => {
    track('view', { page: 'plans' });
  }, []);

  // Deep links like /plans#compare or /plans#add-ons scroll to that block.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) setTimeout(() => scrollToId(id), 150);
  }, []);

  const goToCheckout = (plan: string) => {
    go(`/checkout?plan=${encodeURIComponent(plan)}`);
  };

  // Logged-in users go straight to checkout for the plan; visitors log in /
  // sign up first (an account is needed to pay). Quote-based plans (e.g.
  // Custom) open a public "talk to us" form instead — no login needed.
  const handleGetStarted = (plan: string) => {
    // Signed-in author: their own plan → manage it; the next plan up → an
    // upgrade request to their relationship manager (not a second purchase).
    if (planInfo.plan?.name === plan) {
      go('/account#orders');
      return;
    }
    if (pricing.upgradeNudge.enabled && planInfo.nextPlan?.name === plan) {
      track('click_event', { label: 'upgrade_request', from: planInfo.plan?.name ?? null, to: plan, source: 'plans-page' });
      setUpgradeOpen(true);
      return;
    }
    const p = pricing.plans.find((pl) => pl.name === plan);
    if (p && isQuotePlan(p.price)) {
      track('click_event', { label: 'plan_request_quote', plan });
      setQuotePlan(plan);
      return;
    }
    if (user) {
      goToCheckout(plan);
    } else {
      setPendingPlan(plan);
      setAuthOpen(true);
    }
  };

  return (
    <section id="plans" className="py-20 px-4 bg-gradient-to-br from-gray-50 to-slate-100">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6">{pricing.heading}</h2>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">{pricing.subheading}</p>
          <p className="text-sm text-gray-500 mt-3">{pricing.gstNote}</p>
        </div>

        <>
        {/* Desktop / tablet: full cards */}
        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-4 gap-8 items-start">
          {pricing.plans.map((plan, planIndex) => (
            <PlanCard
              key={plan.name}
              plan={plan}
              planIndex={planIndex}
              isSelected={selectedPlan === plan.name}
              onSelect={(name) => setSelectedPlan(name)}
              onCollapse={() => setSelectedPlan(null)}
              onGetStarted={handleGetStarted}
              isCurrent={planInfo.plan?.name === plan.name}
              isUpgrade={pricing.upgradeNudge.enabled && planInfo.nextPlan?.name === plan.name}
              onUpgrade={() => {
                track('click_event', { label: 'upgrade_request', from: planInfo.plan?.name ?? null, to: plan.name, source: 'plans-page' });
                setUpgradeOpen(true);
              }}
            />
          ))}
        </div>

        {/* Mobile: compact 2×2 grid; tap a tile for full details */}
        <div className="grid grid-cols-2 gap-4 md:hidden">
          {pricing.plans.map((plan, i) => {
            const Icon = planIcons[i % planIcons.length];
            const color = planColors[i % planColors.length];
            return (
              <button
                key={plan.name}
                onClick={() => setDetailPlan(plan)}
                className="relative bg-white rounded-2xl shadow-lg p-4 text-left flex flex-col hover:shadow-xl transition-shadow"
              >
                {planInfo.plan?.name === plan.name ? (
                  <span className="absolute top-2 right-2 bg-stone-800 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                    YOUR PLAN
                  </span>
                ) : pricing.upgradeNudge.enabled && planInfo.nextPlan?.name === plan.name ? (
                  <span className="absolute top-2 right-2 bg-gradient-to-r from-orange-500 to-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                    UPGRADE
                  </span>
                ) : (
                  plan.popular && (
                    <span className="absolute top-2 right-2 bg-amber-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                      POPULAR
                    </span>
                  )
                )}
                <div className={`w-10 h-10 bg-gradient-to-br ${color} rounded-xl flex items-center justify-center mb-3`}>
                  <Icon className="w-5 h-5 text-white" />
                </div>
                <h3 className="text-lg font-bold text-gray-900">{plan.name}</h3>
                <div className="mt-1 flex items-baseline gap-1 flex-wrap">
                  <span className="text-xl font-bold text-gray-900">{plan.price}</span>
                  <span className="text-xs text-gray-500">{isQuotePlan(plan.price) ? '' : '+ GST'}</span>
                </div>
                <span className="mt-3 text-xs font-semibold text-amber-700">View details →</span>
              </button>
            );
          })}
        </div>

        <PlanComparison />
        <PlanAddOns />
        <PlanFaq />

        <div className="mt-16 bg-white rounded-2xl shadow-lg p-6 sm:p-8 max-w-4xl mx-auto">
          <h3 className="text-2xl font-bold text-gray-900 mb-4">{pricing.imprintsHeading}</h3>

          {/* Desktop: full descriptions */}
          <div className="hidden md:block space-y-4 text-gray-700">
            {pricing.imprints.map((im) => (
              <div key={im.name}>
                <h4 className="font-bold text-lg text-amber-600 mb-2">{im.name}</h4>
                <p>{im.desc}</p>
              </div>
            ))}
          </div>

          {/* Mobile: tap-to-expand accordion */}
          <div className="md:hidden divide-y">
            {pricing.imprints.map((im) => (
              <details key={im.name} className="group">
                <summary className="flex items-center justify-between gap-3 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="font-bold text-amber-600">{im.name}</span>
                  <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0 group-open:rotate-180 transition-transform" />
                </summary>
                <p className="pb-3 text-gray-700 text-sm">{im.desc}</p>
              </details>
            ))}
          </div>
        </div>
        <p className="text-center text-sm text-gray-500 mt-10">
          Want to choose paper, cover and size, and see your timeline?{' '}
          <button onClick={() => go('/customize')} className="font-semibold text-amber-700 hover:text-amber-900 underline underline-offset-2">
            Design your book
          </button>
        </p>
        </>
      </div>

      {/* Mobile plan details popup */}
      {detailPlan && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:hidden"
          onClick={() => setDetailPlan(null)}
        >
          <div
            className="bg-white w-full rounded-t-3xl max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`relative px-6 pt-6 pb-5 text-white bg-gradient-to-r ${
                planColors[pricing.plans.indexOf(detailPlan) % planColors.length]
              }`}
            >
              <button
                onClick={() => setDetailPlan(null)}
                className="absolute top-4 right-4 text-white/90 hover:text-white"
                aria-label="Close"
              >
                <X className="w-6 h-6" />
              </button>
              {detailPlan.popular && (
                <span className="inline-block bg-white/25 text-white text-xs font-bold px-2 py-0.5 rounded-full mb-2">
                  MOST POPULAR
                </span>
              )}
              <h3 className="text-2xl font-bold">{detailPlan.name}</h3>
              <p className="text-white/90 text-sm mt-1">{detailPlan.tagline}</p>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-bold">{detailPlan.price}</span>
                <span className="text-sm text-white/80">{isQuotePlan(detailPlan.price) ? '' : '+ GST'}</span>
              </div>
            </div>

            <div className="p-6">
              <h4 className="font-bold text-gray-900 mb-3 border-b pb-2">What’s Included:</h4>
              <div className="space-y-3">
                {detailPlan.features.map((feature, i) => (
                  <div key={i} className="flex items-start space-x-3">
                    <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                    <span className="text-gray-700 text-sm">{feature}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={() => {
                  const name = detailPlan.name;
                  setDetailPlan(null);
                  handleGetStarted(name);
                }}
                className="w-full mt-6 bg-gradient-to-r from-amber-600 to-amber-800 text-white py-3 rounded-xl font-semibold hover:from-amber-700 hover:to-amber-900"
              >
                {isQuotePlan(detailPlan.price) ? 'Request a quote' : 'Get Started'}
              </button>
            </div>
          </div>
        </div>
      )}

      <TalkToUsModal
        open={!!quotePlan}
        onClose={() => setQuotePlan(null)}
        plan={quotePlan}
        context={`Requested a quote for the ${quotePlan ?? ''} plan from the plans page.`}
        name={(user?.user_metadata?.full_name as string) || undefined}
        email={user?.email || undefined}
      />

      <UpgradeRequestModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} info={planInfo} source="plans-page" />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={() => {
          if (pendingPlan) goToCheckout(pendingPlan);
        }}
        heading="Please log in or sign up to continue"
      />
    </section>
  );
}
