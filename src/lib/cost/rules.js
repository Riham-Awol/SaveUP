// Pure business rules for budgets, expense claims, marketing and plans.
// No database access here, so every rule is unit-tested directly.
import { D, round2 } from "@/lib/calc/money";

/**
 * Highest budget-alert threshold newly crossed, or null.
 * `alreadyAlertedPct` is the highest threshold already notified for this budget,
 * so the same threshold never alerts twice.
 */
export function budgetAlertLevel({ spent, budget, thresholds, alreadyAlertedPct = 0 }) {
  const b = D(budget || 0);
  if (b.lte(0)) return null;
  const pct = D(spent || 0).div(b).times(100);
  const crossed = [...new Set((thresholds || []).map(Number))].filter((t) => Number.isFinite(t) && t > 0 && pct.gte(t)).sort((a, b) => b - a);
  const top = crossed[0];
  if (!top || top <= alreadyAlertedPct) return null;
  return { threshold: top, pct: round2(pct).toNumber() };
}

/**
 * Whether an expense claim is approved automatically. Only when the organization
 * set a positive limit and the converted amount is at or below it.
 */
export function autoApproves({ baseAmount, autoApproveBelow }) {
  const limit = Number(autoApproveBelow || 0);
  if (!(limit > 0)) return false;
  return D(baseAmount).gt(0) && D(baseAmount).lte(limit);
}

/** A receipt is required when the converted amount is above the limit (0 = always). */
export function receiptRequired({ baseAmount, receiptRequiredAbove }) {
  const limit = Number(receiptRequiredAbove || 0);
  return D(baseAmount).gt(limit);
}

/**
 * Campaign metrics from recorded spend and recorded results only.
 * Cost per lead/conversion need recorded leads/conversions. Return on spend
 * needs recorded attributed revenue; without it the figure is not computed and
 * the reason says what is missing. Nothing is estimated.
 */
export function campaignMetrics({ spend, budget, results = [] }) {
  const s = D(spend || 0);
  const hasLeads = results.some((r) => r.leads !== null && r.leads !== undefined);
  const hasConv = results.some((r) => r.conversions !== null && r.conversions !== undefined);
  const hasRevenue = results.some((r) => r.revenue !== null && r.revenue !== undefined);
  const leads = results.reduce((a, r) => a + (Number(r.leads) || 0), 0);
  const conversions = results.reduce((a, r) => a + (Number(r.conversions) || 0), 0);
  const revenue = results.reduce((a, r) => a.plus(D(r.revenue || 0)), D(0));
  const out = {
    spend: round2(s).toNumber(),
    budget: budget === null || budget === undefined ? null : round2(D(budget)).toNumber(),
    budgetUsedPct: D(budget || 0).gt(0) ? round2(s.div(D(budget)).times(100)).toNumber() : null,
    leads: hasLeads ? leads : null,
    conversions: hasConv ? conversions : null,
    revenue: hasRevenue ? round2(revenue).toNumber() : null,
    costPerLead: hasLeads && leads > 0 ? round2(s.div(leads)).toNumber() : null,
    costPerConversion: hasConv && conversions > 0 ? round2(s.div(conversions)).toNumber() : null,
    conversionRate: hasLeads && hasConv && leads > 0 ? round2(D(conversions).div(leads).times(100)).toNumber() : null,
    roas: null,
    roi: null,
    roiReason: null,
  };
  if (!hasRevenue) out.roiReason = "No attributed revenue has been recorded for this campaign, so return on spend is not calculated.";
  else if (s.lte(0)) out.roiReason = "No spend is linked to this campaign yet.";
  else {
    out.roas = round2(revenue.div(s)).toNumber();
    out.roi = round2(revenue.minus(s).div(s).times(100)).toNumber();
  }
  return out;
}

// ─────────── plans ───────────
export const PLANS = {
  FREE: { name: "Free", members: 5, priceMonthly: 0, description: "For trying CostIQ with a small team." },
  TEAM: { name: "Team", members: 25, priceMonthly: 99, description: "For finance teams managing spend across departments." },
  BUSINESS: { name: "Business", members: null, priceMonthly: 399, description: "Unlimited members for larger organizations." },
};

/** Member limit check. Limits apply only when a billing provider is enabled. */
export function memberLimitReached({ plan, activeMembers, pendingInvites = 0, billingEnabled }) {
  if (!billingEnabled) return false;
  const p = PLANS[plan] || PLANS.FREE;
  if (p.members === null) return false;
  return activeMembers + pendingInvites >= p.members;
}
