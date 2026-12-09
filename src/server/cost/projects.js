import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm, assertMember } from "@/lib/context";
import { writeAudit, diff } from "@/lib/audit";
import { D, round2 } from "@/lib/calc/money";
import { requireCostView, resolveDepartment, seesAll } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });

/** Projects visible to the member: all with cost.view_all, otherwise their department's. */
export function projectScope(ctx, extra = {}) {
  requireCostView(ctx);
  const base = { orgId: ctx.orgId, ...extra };
  return seesAll(ctx) ? base : { ...base, departmentId: ctx.membership.departmentId || "__none__" };
}

export async function saveProject(ctx, data) {
  requirePerm(ctx, "project.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  if (data.ownerId) await assertMember(ctx, data.ownerId);
  const code = data.code.toUpperCase();
  const fields = { name: data.name, code, description: data.description, departmentId, ownerId: data.ownerId || null, status: data.status, budget: data.budget, startDate: data.startDate, endDate: data.endDate };
  const clash = await prisma.project.findFirst({ where: { orgId: ctx.orgId, code, ...(data.id ? { NOT: { id: data.id } } : {}) } });
  if (clash) throw new AppError(`Project code ${code} is already used by ${clash.name}.`);
  if (data.id) {
    const before = await prisma.project.findFirst({ where: projectScope(ctx, { id: data.id }) });
    if (!before) throw new NotFoundError("Project not found.");
    // A changed budget re-arms the budget alerts.
    const resetAlerts = !D(before.budget).eq(D(data.budget));
    const p = await prisma.project.update({ where: { id: before.id }, data: { ...fields, ...(resetAlerts ? { alertedPct: 0 } : {}) } });
    const d = diff({ ...before, budget: String(before.budget) }, { ...p, budget: String(p.budget) }, ["name", "code", "status", "budget", "departmentId", "ownerId", "startDate", "endDate"]);
    if (d) await audit(ctx, prisma, { action: "project.update", entityType: "Project", entityId: p.id, summary: `Updated project ${p.code} ${p.name}`, ...d });
    return p;
  }
  const p = await prisma.project.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "project.create", entityType: "Project", entityId: p.id, summary: `Created project ${p.code} ${p.name} with budget ${p.budget} ${ctx.org.baseCurrency}` });
  return p;
}

export async function archiveProject(ctx, id) {
  requirePerm(ctx, "project.manage");
  const p = await prisma.project.findFirst({ where: projectScope(ctx, { id }) });
  if (!p) throw new NotFoundError("Project not found.");
  await prisma.project.update({ where: { id }, data: { archivedAt: p.archivedAt ? null : new Date() } });
  await audit(ctx, prisma, { action: p.archivedAt ? "project.restore" : "project.archive", entityType: "Project", entityId: id, summary: `${p.archivedAt ? "Restored" : "Archived"} project ${p.code}` });
}

/** Budget vs actual for each project. Actual = ledger spend charged to it; committed = open approved POs not yet invoiced as spend. */
export async function projectsWithSpend(ctx, { includeArchived = false } = {}) {
  const projects = await prisma.project.findMany({ where: projectScope(ctx, includeArchived ? {} : { archivedAt: null }), orderBy: [{ status: "asc" }, { name: "asc" }], include: { department: { select: { name: true } }, owner: { select: { name: true } } } });
  if (!projects.length) return [];
  const ids = projects.map((p) => p.id);
  const [spend, claims, pos] = await Promise.all([
    prisma.spendTransaction.groupBy({ by: ["projectId"], where: { orgId: ctx.orgId, projectId: { in: ids }, deletedAt: null }, _sum: { baseAmount: true } }),
    prisma.expenseClaim.groupBy({ by: ["projectId"], where: { orgId: ctx.orgId, projectId: { in: ids }, status: "SUBMITTED" }, _sum: { baseAmount: true } }),
    prisma.purchaseOrder.findMany({ where: { orgId: ctx.orgId, projectId: { in: ids }, status: { in: ["APPROVED", "RECEIVED"] } }, select: { projectId: true, total: true, currency: true } }),
  ]);
  const byId = (rows) => Object.fromEntries(rows.map((r) => [r.projectId, D(r._sum.baseAmount || 0)]));
  const s = byId(spend);
  const pending = byId(claims);
  const base = ctx.org.baseCurrency;
  return projects.map((p) => {
    const actual = s[p.id] || D(0);
    const budget = D(p.budget);
    const openPOs = pos.filter((o) => o.projectId === p.id);
    const committedBase = openPOs.filter((o) => o.currency === base).reduce((a, o) => a.plus(D(o.total)), D(0));
    return {
      ...p,
      actual: round2(actual).toNumber(),
      pendingClaims: round2(pending[p.id] || D(0)).toNumber(),
      openPurchaseOrders: openPOs.length,
      committedPOs: round2(committedBase).toNumber(),
      committedOtherCurrency: openPOs.some((o) => o.currency !== base),
      remaining: round2(budget.minus(actual)).toNumber(),
      utilizationPct: budget.gt(0) ? round2(actual.div(budget).times(100)).toNumber() : null,
    };
  });
}

export async function projectDetail(ctx, id) {
  const p = await prisma.project.findFirst({ where: projectScope(ctx, { id }), include: { department: { select: { name: true } }, owner: { select: { name: true } } } });
  if (!p) throw new NotFoundError("Project not found.");
  const [summary] = (await projectsWithSpend(ctx, { includeArchived: true })).filter((x) => x.id === id);
  const [transactions, purchaseOrders, claims] = await Promise.all([
    prisma.spendTransaction.findMany({ where: { orgId: ctx.orgId, projectId: id, deletedAt: null }, orderBy: { date: "desc" }, take: 200, include: { supplier: { select: { name: true } } } }),
    prisma.purchaseOrder.findMany({ where: { orgId: ctx.orgId, projectId: id }, orderBy: { orderDate: "desc" }, include: { supplier: { select: { name: true } } } }),
    prisma.expenseClaim.findMany({ where: { orgId: ctx.orgId, projectId: id }, orderBy: { expenseDate: "desc" }, take: 100, include: { submittedBy: { select: { name: true } } } }),
  ]);
  const byCategory = {};
  for (const t of transactions) byCategory[t.category] = (byCategory[t.category] || D(0)).plus(D(t.baseAmount));
  return { ...p, ...summary, transactions, purchaseOrders, claims, byCategory: Object.entries(byCategory).map(([category, v]) => ({ category, amount: round2(v).toNumber() })).sort((a, b) => b.amount - a.amount) };
}
