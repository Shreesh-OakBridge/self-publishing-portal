import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { useContent } from '../content/ContentProvider';
import type { PricingPlan } from '../content/defaults';
import { stageIndex } from './productionStages';

// The plan a signed-in author has actually bought, plus the next plan up.
// "Bought" = paid online, or confirmed by the team (offline payment).
// One request per user, shared by the header, homepage and /plans.

export interface PlanOrder {
  id: string;
  plan: string;
  status: string;
  payment_status: string | null;
  production_stage: string | null;
}

const BOUGHT_STATUSES = ['confirmed', 'in_production', 'shipped', 'completed'];
const cache = new Map<string, Promise<PlanOrder | null>>();

function fetchBoughtOrder(userId: string): Promise<PlanOrder | null> {
  if (!cache.has(userId)) {
    cache.set(
      userId,
      (async () => {
        const { data, error } = await supabase
          .from('orders')
          .select('id, plan, status, payment_status, production_stage, created_at')
          .eq('user_id', userId)
          .not('plan', 'is', null)
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .limit(10);
        if (error || !data) return null;
        const rows = data as PlanOrder[];
        return rows.find((o) => o.payment_status === 'paid' || BOUGHT_STATUSES.includes(o.status)) ?? null;
      })().catch(() => null),
    );
  }
  return cache.get(userId)!;
}

export interface CurrentPlanInfo {
  loading: boolean;
  order: PlanOrder | null;
  plan: PricingPlan | null;
  nextPlan: PricingPlan | null;
  // True while the book hasn't reached the design stage yet.
  earlyStage: boolean;
}

export function useCurrentPlan(): CurrentPlanInfo {
  const { user, isAdmin } = useAuth();
  const { pricing, projectWorkspace } = useContent();
  const [order, setOrder] = useState<PlanOrder | null>(null);
  const [loading, setLoading] = useState(!!user && !isAdmin);

  useEffect(() => {
    let alive = true;
    if (!user || isAdmin) {
      setOrder(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchBoughtOrder(user.id).then((o) => {
      if (!alive) return;
      setOrder(o);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [user, isAdmin]);

  const idx = order ? pricing.plans.findIndex((p) => p.name === order.plan) : -1;
  const plan = idx >= 0 ? pricing.plans[idx] : null;
  const nextPlan = idx >= 0 && idx < pricing.plans.length - 1 ? pricing.plans[idx + 1] : null;
  const stages = projectWorkspace.stages;
  const at = stageIndex(stages, order?.production_stage);
  const design = stageIndex(stages, 'design');
  const earlyStage = !!order && (at < 0 || design < 0 || at < design);

  return { loading, order, plan, nextPlan, earlyStage };
}

// Features of `next` that `current` doesn't list word-for-word (the plans
// describe each tier's inclusions, so these read as "what you'd gain").
export function upgradeGains(current: PricingPlan, next: PricingPlan, max = 3): string[] {
  const have = new Set(current.features.map((f) => f.trim().toLowerCase()));
  return next.features.filter((f) => !have.has(f.trim().toLowerCase())).slice(0, max);
}

export const fillPlanNames = (text: string, plan?: string, next?: string) =>
  text.replace(/\{plan\}/g, plan ?? '').replace(/\{next\}/g, next ?? '');
