import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { appUrl } from "@/lib/email";
import { PLANS } from "@/lib/cost/rules";
import { billingProvider, createCheckoutSession, createPortalSession } from "@/lib/billing";

export async function billingOverview(ctx) {
  requirePerm(ctx, "billing.manage");
  const provider = billingProvider();
  const [members, invites] = await Promise.all([
    prisma.membership.count({ where: { orgId: ctx.orgId, status: "ACTIVE" } }),
    prisma.invitation.count({ where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  return { provider, plan: ctx.org.plan, planInfo: PLANS[ctx.org.plan] || PLANS.FREE, plans: PLANS, status: ctx.org.billingStatus, renewsAt: ctx.org.planRenewsAt, hasCustomer: !!ctx.org.billingCustomerId, usage: { members, invites } };
}

export async function startCheckout(ctx, plan) {
  requirePerm(ctx, "billing.manage");
  const provider = billingProvider();
  if (!provider.enabled) throw new AppError("Billing is not enabled on this installation.");
  if (!["TEAM", "BUSINESS"].includes(plan)) throw new AppError("Choose a paid plan.");
  const url = await createCheckoutSession({ org: ctx.org, plan, email: ctx.user.email, successUrl: appUrl(`/o/${ctx.org.slug}/settings/billing?checkout=done`), cancelUrl: appUrl(`/o/${ctx.org.slug}/settings/billing`) });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "billing.checkout", entityType: "Organization", entityId: ctx.orgId, summary: `Started checkout for the ${PLANS[plan].name} plan` });
  return { url };
}

export async function openBillingPortal(ctx) {
  requirePerm(ctx, "billing.manage");
  if (!billingProvider().enabled) throw new AppError("Billing is not enabled on this installation.");
  if (!ctx.org.billingCustomerId) throw new AppError("There is no billing account for this organization yet.");
  return { url: await createPortalSession({ customerId: ctx.org.billingCustomerId, returnUrl: appUrl(`/o/${ctx.org.slug}/settings/billing`) }) };
}

/** Apply a verified provider event (called only by the signed webhook route). */
export async function applyPlanChange(change) {
  const org = await prisma.organization.findUnique({ where: { id: change.orgId } });
  if (!org) return false;
  const plan = PLANS[change.plan] ? change.plan : "FREE";
  await prisma.organization.update({ where: { id: org.id }, data: { plan, billingStatus: change.status || null, ...(change.customerId ? { billingCustomerId: change.customerId } : {}), ...("renewsAt" in change ? { planRenewsAt: change.renewsAt } : {}) } });
  if (plan !== org.plan || change.status !== org.billingStatus) {
    await writeAudit(prisma, { orgId: org.id, action: "billing.plan", entityType: "Organization", entityId: org.id, summary: `Plan ${org.plan} → ${plan} (provider status: ${change.status || "n/a"})` });
  }
  return true;
}
