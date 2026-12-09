import { prisma } from "@/lib/db";
import { D } from "@/lib/calc/money";
import { notify, usersWithPermission } from "@/lib/notify";
import { budgetAlertLevel } from "@/lib/cost/rules";
import { writeAudit } from "@/lib/audit";

const endOfDay = (d) => new Date(d.getTime() + 86400000 - 1);

/**
 * Notify budget holders when a budget crosses a configured threshold (% used).
 * Each threshold alerts once per budget: the highest notified threshold is
 * stored on the budget (`alertedPct`), so repeated job runs never repeat it.
 * Returns the number of alerts sent.
 */
export async function runBudgetAlerts(org, { now = new Date(), thresholds = [75, 90, 100] } = {}) {
  let sent = 0;
  const finance = await usersWithPermission(org.id, "cost.view_all");

  // Department / branch / category budgets for periods that have started.
  const budgets = await prisma.costBudget.findMany({ where: { orgId: org.id, periodStart: { lte: now } } });
  for (const b of budgets) {
    const agg = await prisma.spendTransaction.aggregate({
      where: { orgId: org.id, deletedAt: null, date: { gte: b.periodStart, lte: endOfDay(b.periodEnd) }, ...(b.departmentId ? { departmentId: b.departmentId } : {}), ...(b.branchId ? { branchId: b.branchId } : {}), ...(b.category ? { category: b.category } : {}) },
      _sum: { baseAmount: true },
    });
    const level = budgetAlertLevel({ spent: agg._sum.baseAmount, budget: b.amount, thresholds, alreadyAlertedPct: b.alertedPct });
    if (!level) continue;
    // Claim the threshold first so concurrent runs cannot both alert.
    const claimed = await prisma.costBudget.updateMany({ where: { id: b.id, alertedPct: b.alertedPct }, data: { alertedPct: level.threshold } });
    if (!claimed.count) continue;
    const deptManagers = b.departmentId ? (await prisma.membership.findMany({ where: { orgId: org.id, status: "ACTIVE", departmentId: b.departmentId, role: { permissions: { has: "cost.view" } } }, select: { userId: true } })).map((m) => m.userId) : [];
    const over = level.threshold >= 100;
    await notify(prisma, {
      orgId: org.id, userIds: [...finance, ...deptManagers], type: "BUDGET",
      title: `${over ? "Budget exceeded" : `Budget ${level.threshold}% used`}: ${b.name}`,
      body: `${level.pct}% of ${String(b.amount)} ${org.baseCurrency} used.`,
      link: `/o/${org.slug}/cost/budgets`,
    });
    await writeAudit(prisma, { orgId: org.id, action: "budget.alert", entityType: "CostBudget", entityId: b.id, summary: `Budget alert at ${level.threshold}% for ${b.name} (${level.pct}% used)` });
    sent++;
  }

  // Project budgets: spend charged to the project plus approved expense claims already posted as spend.
  const projects = await prisma.project.findMany({ where: { orgId: org.id, archivedAt: null, budget: { gt: 0 }, status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } } });
  for (const p of projects) {
    const agg = await prisma.spendTransaction.aggregate({ where: { orgId: org.id, projectId: p.id, deletedAt: null }, _sum: { baseAmount: true } });
    const level = budgetAlertLevel({ spent: D(agg._sum.baseAmount || 0), budget: p.budget, thresholds, alreadyAlertedPct: p.alertedPct });
    if (!level) continue;
    const claimed = await prisma.project.updateMany({ where: { id: p.id, alertedPct: p.alertedPct }, data: { alertedPct: level.threshold } });
    if (!claimed.count) continue;
    await notify(prisma, {
      orgId: org.id, userIds: [...finance, p.ownerId], type: "BUDGET",
      title: `${level.threshold >= 100 ? "Project budget exceeded" : `Project budget ${level.threshold}% used`}: ${p.code} ${p.name}`,
      body: `${level.pct}% of ${String(p.budget)} ${org.baseCurrency} used.`,
      link: `/o/${org.slug}/cost/projects/${p.id}`,
    });
    await writeAudit(prisma, { orgId: org.id, action: "budget.alert", entityType: "Project", entityId: p.id, summary: `Project budget alert at ${level.threshold}% for ${p.code} (${level.pct}% used)` });
    sent++;
  }
  return sent;
}
