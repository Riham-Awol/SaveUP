"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import { id } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import * as v from "@/lib/cost/validation";
import * as exp from "@/server/cost/expenses";
import * as proj from "@/server/cost/projects";
import * as mkt from "@/server/cost/marketing";
import * as billing from "@/server/billing";
import { completeOnboarding } from "@/server/org";

// ── expense claims — submitted as FormData so a receipt can be attached ──
export async function submitExpenseAction(orgSlug, formData) {
  const run = orgAction(null, async (ctx, fd) => {
    if (!(fd instanceof FormData)) throw new AppError("Invalid request.");
    const fields = Object.fromEntries(["title", "merchant", "category", "expenseDate", "amount", "currency", "projectId", "notes"].map((k) => [k, fd.get(k) ?? undefined]));
    const data = v.expenseClaimSchema.parse(fields);
    const file = fd.get("receipt");
    const receipt = file && typeof file !== "string" && file.size > 0 ? { name: file.name, type: file.type, buffer: Buffer.from(await file.arrayBuffer()) } : null;
    const c = await exp.submitExpense(ctx, data, receipt);
    return { id: c.id, status: c.status };
  });
  return run(orgSlug, formData);
}
export const decideExpenseAction = orgAction(z.object({ id, decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(1000).nullish().transform((x) => x || null) }), (ctx, d) => exp.decideExpense(ctx, d));
export const withdrawExpenseAction = orgAction(id, (ctx, x) => exp.withdrawExpense(ctx, x));

// ── project budgets ──
export const saveProjectAction = orgAction(v.projectSchema, (ctx, d) => proj.saveProject(ctx, d).then((p) => ({ id: p.id })));
export const archiveProjectAction = orgAction(id, (ctx, x) => proj.archiveProject(ctx, x));

// ── marketing ──
export const saveCampaignAction = orgAction(v.campaignSchema, (ctx, d) => mkt.saveCampaign(ctx, d).then((c) => ({ id: c.id })));
export const recordCampaignResultAction = orgAction(v.campaignResultSchema, (ctx, d) => mkt.recordCampaignResult(ctx, d).then(() => null));
export const deleteCampaignResultAction = orgAction(id, (ctx, x) => mkt.deleteCampaignResult(ctx, x));
export const linkSpendAction = orgAction(v.linkSpendSchema, (ctx, d) => mkt.linkSpend(ctx, d));
export const unlinkSpendAction = orgAction(id, (ctx, x) => mkt.unlinkSpend(ctx, x));

// ── billing & onboarding ──
export const startCheckoutAction = orgAction(z.enum(["TEAM", "BUSINESS"]), (ctx, plan) => billing.startCheckout(ctx, plan));
export const openBillingPortalAction = orgAction(null, (ctx) => billing.openBillingPortal(ctx));
export const completeOnboardingAction = orgAction(null, (ctx) => completeOnboarding(ctx));
