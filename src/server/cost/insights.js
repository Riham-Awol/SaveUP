import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { D, round2 } from "@/lib/calc/money";
import { costScope, seesAll, requireCostView, canSeeDepartment } from "./common";
import { budgetsWithSpend } from "./spend";

const r = (x) => round2(D(x)).toNumber();
const monthKey = (d) => new Date(d).toISOString().slice(0, 7);
const sorted = (o) => Object.entries(o).map(([name, v]) => ({ name, value: r(v) })).sort((a, b) => b.value - a.value);
const add = (o, k, v) => { o[k] = (o[k] || D(0)).plus(v); };

export const OPERATIONS_CATEGORIES = ["UTILITIES", "RENT", "TRANSPORT", "FUEL", "MAINTENANCE", "EQUIPMENT"];
export const WORKFORCE_CATEGORIES = ["PAYROLL", "OVERTIME", "CONTRACTOR", "BENEFITS"];

/** Month keys for the last `n` COMPLETE months before `now`, oldest first. */
export function completeMonths(now, n) {
  const out = [];
  for (let i = n; i >= 1; i--) out.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
  return out;
}

/**
 * Category movement: last complete month vs. the average of the three complete
 * months before it. Only categories with history in the comparison window are
 * given a change percentage; a new category is labelled as new, not as +∞%.
 */
export function categoryMovement(rows, now) {
  const [m3, m2, m1, last] = completeMonths(now, 4);
  const per = {};
  for (const t of rows) {
    const k = monthKey(t.date);
    if (![m3, m2, m1, last].includes(k)) continue;
    per[t.category] ||= { [m3]: D(0), [m2]: D(0), [m1]: D(0), [last]: D(0) };
    per[t.category][k] = per[t.category][k].plus(D(t.baseAmount));
  }
  return Object.entries(per).map(([category, m]) => {
    const avg = m[m3].plus(m[m2]).plus(m[m1]).div(3);
    const lastV = m[last];
    return { category, lastMonth: r(lastV), priorAverage: r(avg), change: r(lastV.minus(avg)), changePct: avg.gt(0) ? r(lastV.minus(avg).div(avg).times(100)) : null, isNew: avg.eq(0) && lastV.gt(0) };
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

/** Cost intelligence: concentration, movement, currency exposure and recurring vs one-off spend (12 months). */
export async function costIntelligence(ctx, { now = new Date() } = {}) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  const txs = await prisma.spendTransaction.findMany({ where: costScope(ctx, { deletedAt: null, date: { gte: start, lte: now } }), select: { date: true, baseAmount: true, amount: true, currency: true, category: true, isOneTime: true, supplier: { select: { id: true, name: true } }, department: { select: { name: true } } } });
  let total = D(0);
  const bySupplier = {}, byCurrency = {}, byCurrencyOriginal = {}, byDept = {}, byCategory = {};
  let oneTime = D(0);
  for (const t of txs) {
    const a = D(t.baseAmount);
    total = total.plus(a);
    if (t.supplier) add(bySupplier, t.supplier.name, a);
    add(byCurrency, t.currency, a);
    add(byCurrencyOriginal, t.currency, D(t.amount));
    add(byDept, t.department?.name || "Unassigned", a);
    add(byCategory, t.category, a);
    if (t.isOneTime) oneTime = oneTime.plus(a);
  }
  const suppliers = sorted(bySupplier);
  const top5 = suppliers.slice(0, 5).reduce((s, x) => s + x.value, 0);
  return {
    currency: ctx.org.baseCurrency,
    scope: seesAll(ctx) ? "organization" : "department",
    period: { start, end: now },
    total: r(total),
    transactions: txs.length,
    supplierCount: suppliers.length,
    topSuppliers: suppliers.slice(0, 10).map((s) => ({ ...s, sharePct: total.gt(0) ? r(D(s.value).div(total).times(100)) : 0 })),
    top5SharePct: total.gt(0) ? r(D(top5).div(total).times(100)) : null,
    byCategory: sorted(byCategory),
    byDepartment: sorted(byDept),
    currencies: Object.keys(byCurrency).map((c) => ({ currency: c, original: r(byCurrencyOriginal[c]), base: r(byCurrency[c]), sharePct: total.gt(0) ? r(byCurrency[c].div(total).times(100)) : 0 })).sort((a, b) => b.base - a.base),
    oneTime: r(oneTime),
    recurringOrRegular: r(total.minus(oneTime)),
    movement: categoryMovement(txs, now),
  };
}

/** Departments with spend (last 12 months), budgets, headcount and open findings. */
export async function departmentsSummary(ctx, { now = new Date() } = {}) {
  requireCostView(ctx);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  const depts = await prisma.department.findMany({ where: { orgId: ctx.orgId, ...(seesAll(ctx) ? {} : { id: ctx.membership.departmentId || "__none__" }) }, orderBy: { name: "asc" }, include: { _count: { select: { memberships: true, employees: { where: { status: "ACTIVE" } }, subscriptions: { where: { status: "ACTIVE" } } } } } });
  const ids = depts.map((d) => d.id);
  const [spend, findings, budgets] = await Promise.all([
    prisma.spendTransaction.groupBy({ by: ["departmentId"], where: { orgId: ctx.orgId, departmentId: { in: ids }, deletedAt: null, date: { gte: start, lte: now } }, _sum: { baseAmount: true } }),
    prisma.costFinding.groupBy({ by: ["departmentId"], where: { orgId: ctx.orgId, departmentId: { in: ids }, status: "OPEN" }, _count: true }),
    budgetsWithSpend(ctx),
  ]);
  const active = budgets.filter((b) => b.departmentId && b.periodStart <= now && b.periodEnd >= now);
  return depts.map((d) => {
    const s = spend.find((x) => x.departmentId === d.id);
    const bs = active.filter((b) => b.departmentId === d.id);
    const budget = bs.reduce((a, b) => a.plus(D(b.amount)), D(0));
    const used = bs.reduce((a, b) => a.plus(D(b.spent)), D(0));
    return {
      id: d.id, name: d.name, members: d._count.memberships, employees: d._count.employees, subscriptions: d._count.subscriptions,
      spend12m: r(s?._sum.baseAmount || 0), openFindings: findings.find((f) => f.departmentId === d.id)?._count || 0,
      currentBudget: bs.length ? r(budget) : null, currentBudgetUsed: bs.length ? r(used) : null,
      currentBudgetPct: bs.length && budget.gt(0) ? r(used.div(budget).times(100)) : null,
    };
  });
}

export async function departmentDetail(ctx, id, { now = new Date() } = {}) {
  requireCostView(ctx);
  if (!canSeeDepartment(ctx, id)) throw new NotFoundError("Department not found.");
  const dept = await prisma.department.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!dept) throw new NotFoundError("Department not found.");
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const [txs, subs, findings, opps, budgets, managers, projects] = await Promise.all([
    prisma.spendTransaction.findMany({ where: { orgId: ctx.orgId, departmentId: id, deletedAt: null, date: { gte: start, lte: now } }, select: { date: true, baseAmount: true, category: true, supplier: { select: { name: true } } } }),
    prisma.subscription.findMany({ where: { orgId: ctx.orgId, departmentId: id, status: "ACTIVE" }, select: { id: true, name: true, vendor: true, cost: true, currency: true, billingCycle: true, seatsPurchased: true } }),
    prisma.costFinding.findMany({ where: { orgId: ctx.orgId, departmentId: id, status: "OPEN" }, orderBy: { impactAmount: "desc" }, take: 10, select: { id: true, title: true, type: true, impactAmount: true, confidence: true } }),
    prisma.savingsOpportunity.findMany({ where: { orgId: ctx.orgId, departmentId: id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, title: true, status: true, estimatedMonthlySavings: true } }),
    budgetsWithSpend(ctx).then((b) => b.filter((x) => x.departmentId === id)),
    prisma.membership.findMany({ where: { orgId: ctx.orgId, departmentId: id, status: "ACTIVE" }, include: { user: { select: { name: true } }, role: { select: { name: true } } }, orderBy: { user: { name: "asc" } } }),
    prisma.project.findMany({ where: { orgId: ctx.orgId, departmentId: id, archivedAt: null }, select: { id: true, code: true, name: true, budget: true, status: true } }),
  ]);
  const months = {};
  for (let i = 0; i < 12; i++) months[monthKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)))] = D(0);
  const byCategory = {}, bySupplier = {};
  let total = D(0);
  for (const t of txs) {
    const a = D(t.baseAmount);
    total = total.plus(a);
    const k = monthKey(t.date);
    if (k in months) months[k] = months[k].plus(a);
    add(byCategory, t.category, a);
    if (t.supplier) add(bySupplier, t.supplier.name, a);
  }
  return {
    ...dept, currency: ctx.org.baseCurrency, total: r(total),
    monthly: Object.entries(months).map(([month, v]) => ({ month, value: r(v) })),
    byCategory: sorted(byCategory), topSuppliers: sorted(bySupplier).slice(0, 8),
    subscriptions: subs, findings, opportunities: opps, budgets, members: managers, projects,
  };
}

/** Operations: facility, logistics and utility spend by branch and per square metre where the area is recorded. */
export async function operationsSummary(ctx, { now = new Date() } = {}) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  const [txs, branches] = await Promise.all([
    prisma.spendTransaction.findMany({ where: costScope(ctx, { deletedAt: null, date: { gte: start, lte: now }, category: { in: OPERATIONS_CATEGORIES } }), select: { date: true, baseAmount: true, category: true, branchId: true } }),
    prisma.branch.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, include: { _count: { select: { employees: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" } }),
  ]);
  const byBranch = {}, byCategory = {};
  let total = D(0), unassigned = D(0);
  for (const t of txs) {
    const a = D(t.baseAmount);
    total = total.plus(a);
    add(byCategory, t.category, a);
    if (t.branchId) { byBranch[t.branchId] ||= {}; add(byBranch[t.branchId], t.category, a); } else unassigned = unassigned.plus(a);
  }
  const rows = branches.map((b) => {
    const cats = byBranch[b.id] || {};
    const sum = Object.values(cats).reduce((a, v) => a.plus(v), D(0));
    return {
      id: b.id, name: b.name, city: b.city, areaSqm: b.areaSqm ? Number(b.areaSqm) : null, employees: b._count.employees, total: r(sum),
      byCategory: Object.fromEntries(OPERATIONS_CATEGORIES.map((c) => [c, r(cats[c] || 0)])),
      perSqm: b.areaSqm && D(b.areaSqm).gt(0) ? r(sum.div(D(b.areaSqm))) : null,
      utilitiesPerSqm: b.areaSqm && D(b.areaSqm).gt(0) ? r(D(cats.UTILITIES || 0).div(D(b.areaSqm))) : null,
    };
  });
  return { currency: ctx.org.baseCurrency, period: { start, end: now }, total: r(total), unassigned: r(unassigned), byCategory: sorted(byCategory), branches: rows, movement: categoryMovement(txs, now) };
}

/**
 * Workforce cost aggregates by department. Deliberately aggregate-only: there are
 * no per-person scores, rankings or employment recommendations.
 */
export async function workforceSummary(ctx, { now = new Date() } = {}) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12, 1));
  const [txs, employees, depts] = await Promise.all([
    prisma.spendTransaction.findMany({ where: costScope(ctx, { deletedAt: null, date: { gte: start, lte: now }, category: { in: WORKFORCE_CATEGORIES } }), select: { date: true, baseAmount: true, category: true, departmentId: true } }),
    prisma.employee.groupBy({ by: ["departmentId", "employmentType"], where: costScope(ctx, { status: "ACTIVE" }), _count: true }),
    prisma.department.findMany({ where: { orgId: ctx.orgId }, select: { id: true, name: true } }),
  ]);
  const names = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const per = {};
  let total = D(0);
  const byCategory = {};
  for (const t of txs) {
    const a = D(t.baseAmount);
    total = total.plus(a);
    add(byCategory, t.category, a);
    const k = t.departmentId || "_none";
    per[k] ||= {};
    add(per[k], t.category, a);
  }
  const keys = new Set([...Object.keys(per), ...employees.map((e) => e.departmentId || "_none")]);
  const rows = [...keys].map((k) => {
    const cats = per[k] || {};
    const sum = Object.values(cats).reduce((a, v) => a.plus(v), D(0));
    const emp = employees.filter((e) => (e.departmentId || "_none") === k);
    const staff = emp.filter((e) => e.employmentType === "EMPLOYEE").reduce((a, e) => a + e._count, 0);
    const contractors = emp.filter((e) => e.employmentType === "CONTRACTOR").reduce((a, e) => a + e._count, 0);
    return {
      department: k === "_none" ? "Unassigned" : names[k] || "Unknown", total: r(sum), employees: staff, contractors,
      byCategory: Object.fromEntries(WORKFORCE_CATEGORIES.map((c) => [c, r(cats[c] || 0)])),
      overtimeSharePct: sum.gt(0) ? r(D(cats.OVERTIME || 0).div(sum).times(100)) : null,
      contractorSharePct: sum.gt(0) ? r(D(cats.CONTRACTOR || 0).div(sum).times(100)) : null,
      costPerHead: staff + contractors > 0 ? r(sum.div(staff + contractors)) : null,
    };
  }).sort((a, b) => b.total - a.total);
  return { currency: ctx.org.baseCurrency, period: { start, end: now }, total: r(total), byCategory: sorted(byCategory), departments: rows };
}
