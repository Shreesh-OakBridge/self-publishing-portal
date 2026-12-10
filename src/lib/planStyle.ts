import { Zap, Rocket, Crown, Sparkles, type LucideIcon } from 'lucide-react';

// Shared look for plan-tier visuals (plan cards, imprint cards…), by tier index.
export const PLAN_ICONS: LucideIcon[] = [Zap, Rocket, Crown, Sparkles];
// One brand palette — gold through to ink brown.
export const PLAN_COLORS = [
  'from-amber-400 to-amber-600',
  'from-amber-500 to-amber-700',
  'from-amber-600 to-amber-800',
  'from-stone-600 to-stone-800',
];
export const planIcon = (i: number) => PLAN_ICONS[((i % PLAN_ICONS.length) + PLAN_ICONS.length) % PLAN_ICONS.length];
export const planColor = (i: number) => PLAN_COLORS[((i % PLAN_COLORS.length) + PLAN_COLORS.length) % PLAN_COLORS.length];
