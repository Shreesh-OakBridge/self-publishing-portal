import { useState } from 'react';
import { ArrowUpRight, Check, Clock, Crown, Sparkles, Table2 } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useContent } from '../content/ContentProvider';
import { go } from '../lib/basePath';
import { track } from '../lib/track';
import { fillPlanNames, upgradeGains, type CurrentPlanInfo } from '../lib/useCurrentPlan';
import TalkToUsModal from './TalkToUsModal';

const isQuote = (price: string) => !/[0-9]/.test(price || '');

// "Your plan" summary + nudge to the next plan. Used in the header dropdown,
// the mobile menu and the homepage plan card. The upgrade request goes to the
// team as a lead (no charge here) — the relationship manager handles it.
export default function UpgradeNudge({
  info,
  compact = false,
  source,
  onRequestUpgrade,
  hidePlan = false,
}: {
  info: CurrentPlanInfo;
  compact?: boolean;
  source: string;
  // Skip the "Your plan" header where the plan is already shown.
  hidePlan?: boolean;
  // When the nudge lives inside a menu that closes (the header dropdown),
  // the parent owns the request form so it isn't unmounted with the menu.
  onRequestUpgrade?: () => void;
}) {
  const { pricing } = useContent();
  const [talkOpen, setTalkOpen] = useState(false);
  const n = pricing.upgradeNudge;
  const { plan, nextPlan, earlyStage } = info;
  if (!plan) return null;

  const gains = nextPlan ? upgradeGains(plan, nextPlan) : [];

  const request = () => {
    track('click_event', { label: 'upgrade_request', from: plan.name, to: nextPlan?.name ?? null, source });
    if (onRequestUpgrade) onRequestUpgrade();
    else setTalkOpen(true);
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {!hidePlan && (
      <div className="flex items-center gap-3">
        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center flex-shrink-0">
          <Crown className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">Your plan</p>
          <p className="font-bold text-gray-900 leading-tight">
            {plan.name} <span className="text-xs font-normal text-gray-500">· {plan.royaltyRate}% print royalty</span>
          </p>
        </div>
      </div>
      )}

      {n.enabled && nextPlan ? (
        <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-3.5">
          <p className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
            <Sparkles className="w-4 h-4 text-amber-600" />
            {fillPlanNames(n.title, plan.name, nextPlan.name)}
          </p>
          {!compact && <p className="text-xs text-gray-600 mt-1">{fillPlanNames(n.text, plan.name, nextPlan.name)}</p>}
          {gains.length > 0 && (
            <ul className="mt-2 space-y-1">
              {gains.map((g) => (
                <li key={g} className="flex items-start gap-1.5 text-xs text-gray-700">
                  <Check className="w-3.5 h-3.5 text-green-600 flex-shrink-0 mt-0.5" /> {g}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-gray-500 mt-2">
            {isQuote(nextPlan.price) ? 'Custom pricing' : `${nextPlan.price} + GST`} · {nextPlan.royaltyRate}% print royalty
          </p>
          {earlyStage && n.urgencyText && (
            <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-red-700">
              <Clock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> {fillPlanNames(n.urgencyText, plan.name, nextPlan.name)}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={request}
              className="inline-flex items-center gap-1 bg-gradient-to-r from-amber-600 to-amber-800 text-white text-xs font-semibold px-3.5 py-2 rounded-full hover:from-amber-700 hover:to-amber-900"
            >
              {n.ctaLabel} <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => go('/plans#compare')}
              className="inline-flex items-center gap-1 border border-amber-300 text-amber-800 text-xs font-semibold px-3.5 py-2 rounded-full hover:bg-amber-100"
            >
              <Table2 className="w-3.5 h-3.5" /> {n.compareLabel}
            </button>
          </div>
        </div>
      ) : (
        !nextPlan && n.topPlanText && <p className="text-xs text-gray-600">{n.topPlanText}</p>
      )}

      {!onRequestUpgrade && (
        <UpgradeRequestModal open={talkOpen} onClose={() => setTalkOpen(false)} info={info} source={source} />
      )}
    </div>
  );
}

// The "request an upgrade" form (a lead to the team with the order context).
export function UpgradeRequestModal({
  open,
  onClose,
  info,
  source,
}: {
  open: boolean;
  onClose: () => void;
  info: CurrentPlanInfo;
  source: string;
}) {
  const { user } = useAuth();
  const { plan, nextPlan, order } = info;
  if (!plan) return null;
  const name =
    (user?.user_metadata?.full_name as string) ||
    [user?.user_metadata?.first_name, user?.user_metadata?.last_name].filter(Boolean).join(' ') ||
    '';
  return (
    <TalkToUsModal
      open={open}
      onClose={onClose}
      plan={nextPlan?.name ?? plan.name}
      name={name}
      email={user?.email ?? ''}
      context={[
        `Upgrade request: ${plan.name} → ${nextPlan?.name ?? '—'}`,
        order ? `Order: ${order.id} · stage: ${order.production_stage ?? '—'} · status: ${order.status}` : '',
        `Requested from: ${source}`,
      ]
        .filter(Boolean)
        .join('\n')}
    />
  );
}
