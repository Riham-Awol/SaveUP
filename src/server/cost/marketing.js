import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { D } from "@/lib/calc/money";
import { campaignMetrics } from "@/lib/cost/rules";
import { costScope, resolveDepartment } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });

export async function saveCampaign(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  const fields = { name: data.name, channel: data.channel, departmentId, status: data.status, budget: data.budget, startDate: data.startDate, endDate: data.endDate, notes: data.notes };
  const clash = await prisma.marketingCampaign.findFirst({ where: { orgId: ctx.orgId, name: data.name, ...(data.id ? { NOT: { id: data.id } } : {}) } });
  if (clash) throw new AppError("A campaign with this name already exists.");
  if (data.id) {
    const before = await prisma.marketingCampaign.findFirst({ where: costScope(ctx, { id: data.id }) });
    if (!before) throw new NotFoundError("Campaign not found.");
    const c = await prisma.marketingCampaign.update({ where: { id: before.id }, data: fields });
    await audit(ctx, prisma, { action: "campaign.update", entityType: "MarketingCampaign", entityId: c.id, summary: `Updated campaign ${c.name}`, before: { budget: String(before.budget), status: before.status }, after: { budget: String(c.budget), status: c.status } });
    return c;
  }
  const c = await prisma.marketingCampaign.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "campaign.create", entityType: "MarketingCampaign", entityId: c.id, summary: `Created campaign ${c.name}` });
  return c;
}

/** Results are entered by a person (or imported); revenue here is attributed revenue as reported by the organization. */
export async function recordCampaignResult(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const c = await prisma.marketingCampaign.findFirst({ where: costScope(ctx, { id: data.campaignId }) });
  if (!c) throw new NotFoundError("Campaign not found.");
  const r = await prisma.campaignResult.create({ data: { campaignId: c.id, periodStart: data.periodStart, periodEnd: data.periodEnd, leads: data.leads, conversions: data.conversions, revenue: data.revenue, note: data.note, createdById: ctx.userId } });
  await audit(ctx, prisma, { action: "campaign.result", entityType: "MarketingCampaign", entityId: c.id, summary: `Recorded results for ${c.name}: ${[data.leads !== null && `${data.leads} leads`, data.conversions !== null && `${data.conversions} conversions`, data.revenue !== null && `${data.revenue} ${ctx.org.baseCurrency} revenue`].filter(Boolean).join(", ")}` });
  return r;
}

export async function deleteCampaignResult(ctx, id) {
  requirePerm(ctx, "cost.manage");
  const r = await prisma.campaignResult.findFirst({ where: { id, campaign: costScope(ctx) }, include: { campaign: true } });
  if (!r) throw new NotFoundError("Result not found.");
  await prisma.campaignResult.delete({ where: { id } });
  await audit(ctx, prisma, { action: "campaign.result_delete", entityType: "MarketingCampaign", entityId: r.campaignId, summary: `Deleted a result entry for ${r.campaign.name}`, before: { leads: r.leads, conversions: r.conversions, revenue: r.revenue && String(r.revenue) } });
}

/** Link ledger rows to a campaign so its spend is measured from real transactions. */
export async function linkSpend(ctx, { campaignId, transactionIds }) {
  requirePerm(ctx, "cost.manage");
  const c = await prisma.marketingCampaign.findFirst({ where: costScope(ctx, { id: campaignId }) });
  if (!c) throw new NotFoundError("Campaign not found.");
  const r = await prisma.spendTransaction.updateMany({ where: costScope(ctx, { id: { in: transactionIds }, deletedAt: null }), data: { campaignId } });
  await audit(ctx, prisma, { action: "campaign.link_spend", entityType: "MarketingCampaign", entityId: c.id, summary: `Linked ${r.count} transaction(s) to ${c.name}` });
  return { linked: r.count };
}

export async function unlinkSpend(ctx, transactionId) {
  requirePerm(ctx, "cost.manage");
  const t = await prisma.spendTransaction.findFirst({ where: costScope(ctx, { id: transactionId, campaignId: { not: null } }) });
  if (!t) throw new NotFoundError("Transaction not found.");
  await prisma.spendTransaction.update({ where: { id: t.id }, data: { campaignId: null } });
  await audit(ctx, prisma, { action: "campaign.unlink_spend", entityType: "MarketingCampaign", entityId: t.campaignId, summary: `Unlinked "${t.description}" from its campaign` });
}

export async function listCampaigns(ctx) {
  const campaigns = await prisma.marketingCampaign.findMany({ where: costScope(ctx), orderBy: [{ status: "asc" }, { startDate: "desc" }], include: { results: true, department: { select: { name: true } } } });
  const spend = await prisma.spendTransaction.groupBy({ by: ["campaignId"], where: costScope(ctx, { campaignId: { in: campaigns.map((c) => c.id) }, deletedAt: null }), _sum: { baseAmount: true } });
  const s = Object.fromEntries(spend.map((r) => [r.campaignId, D(r._sum.baseAmount || 0)]));
  return campaigns.map((c) => ({ ...c, metrics: campaignMetrics({ spend: s[c.id] || 0, budget: c.budget, results: c.results }) }));
}

/** Marketing-category spend not linked to any campaign (cannot be attributed). */
export async function unattributedMarketingSpend(ctx) {
  const agg = await prisma.spendTransaction.aggregate({ where: costScope(ctx, { category: "MARKETING", campaignId: null, deletedAt: null }), _sum: { baseAmount: true }, _count: true });
  return { amount: Number(agg._sum.baseAmount || 0), count: agg._count };
}

export async function campaignDetail(ctx, id) {
  const c = await prisma.marketingCampaign.findFirst({ where: costScope(ctx, { id }), include: { results: { orderBy: { periodStart: "desc" } }, department: { select: { name: true } } } });
  if (!c) throw new NotFoundError("Campaign not found.");
  const [spend, candidates] = await Promise.all([
    prisma.spendTransaction.findMany({ where: costScope(ctx, { campaignId: id, deletedAt: null }), orderBy: { date: "desc" }, include: { supplier: { select: { name: true } } } }),
    prisma.spendTransaction.findMany({ where: costScope(ctx, { campaignId: null, deletedAt: null, category: "MARKETING" }), orderBy: { date: "desc" }, take: 100, include: { supplier: { select: { name: true } } } }),
  ]);
  const total = spend.reduce((a, t) => a.plus(D(t.baseAmount)), D(0));
  return { ...c, spend, candidates, metrics: campaignMetrics({ spend: total, budget: c.budget, results: c.results }) };
}
