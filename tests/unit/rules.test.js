import crypto from "node:crypto";
import { describe, it, expect, afterEach } from "vitest";
import { budgetAlertLevel, autoApproves, receiptRequired, campaignMetrics, memberLimitReached } from "@/lib/cost/rules";
import { verifyStripeSignature, planChangeFromEvent, billingProvider, formEncode } from "@/lib/billing";
import { categoryMovement } from "@/server/cost/insights";

describe("budget alert levels", () => {
  it("returns the highest crossed threshold only once", () => {
    expect(budgetAlertLevel({ spent: 700, budget: 1000, thresholds: [75, 90, 100] })).toBeNull();
    expect(budgetAlertLevel({ spent: 920, budget: 1000, thresholds: [75, 90, 100] })).toEqual({ threshold: 90, pct: 92 });
    expect(budgetAlertLevel({ spent: 920, budget: 1000, thresholds: [75, 90, 100], alreadyAlertedPct: 90 })).toBeNull();
    expect(budgetAlertLevel({ spent: 1200, budget: 1000, thresholds: [75, 90, 100], alreadyAlertedPct: 90 })).toEqual({ threshold: 100, pct: 120 });
  });
  it("ignores empty budgets and bad thresholds", () => {
    expect(budgetAlertLevel({ spent: 10, budget: 0, thresholds: [50] })).toBeNull();
    expect(budgetAlertLevel({ spent: 10, budget: 10, thresholds: ["x", -5] })).toBeNull();
  });
});

describe("expense rules", () => {
  it("auto-approves only at or below a positive limit", () => {
    expect(autoApproves({ baseAmount: "10", autoApproveBelow: 0 })).toBe(false);
    expect(autoApproves({ baseAmount: "10", autoApproveBelow: 10 })).toBe(true);
    expect(autoApproves({ baseAmount: "10.01", autoApproveBelow: 10 })).toBe(false);
  });
  it("requires receipts above the limit (0 means always)", () => {
    expect(receiptRequired({ baseAmount: "1", receiptRequiredAbove: 0 })).toBe(true);
    expect(receiptRequired({ baseAmount: "50", receiptRequiredAbove: 50 })).toBe(false);
    expect(receiptRequired({ baseAmount: "50.01", receiptRequiredAbove: 50 })).toBe(true);
  });
});

describe("campaign metrics", () => {
  it("does not compute ROI without recorded revenue", () => {
    const m = campaignMetrics({ spend: 1000, budget: 2000, results: [{ leads: 100, conversions: 10, revenue: null }] });
    expect(m).toMatchObject({ costPerLead: 10, costPerConversion: 100, conversionRate: 10, budgetUsedPct: 50, roi: null, roas: null });
    expect(m.roiReason).toMatch(/No attributed revenue/);
  });
  it("computes ROI and ROAS from recorded revenue", () => {
    const m = campaignMetrics({ spend: 1000, budget: null, results: [{ leads: null, conversions: null, revenue: "3000" }] });
    expect(m).toMatchObject({ roi: 200, roas: 3, costPerLead: null, budgetUsedPct: null });
  });
});

describe("plans and billing", () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; });

  it("applies member limits only when billing is enabled", () => {
    expect(memberLimitReached({ plan: "FREE", activeMembers: 50, billingEnabled: false })).toBe(false);
    expect(memberLimitReached({ plan: "FREE", activeMembers: 4, pendingInvites: 1, billingEnabled: true })).toBe(true);
    expect(memberLimitReached({ plan: "BUSINESS", activeMembers: 900, billingEnabled: true })).toBe(false);
  });

  it("is disabled unless every Stripe setting is present", () => {
    delete process.env.BILLING_PROVIDER;
    expect(billingProvider().enabled).toBe(false);
    process.env.BILLING_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    expect(billingProvider()).toMatchObject({ enabled: false, missing: ["STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_TEAM", "STRIPE_PRICE_BUSINESS"] });
  });

  it("verifies webhook signatures, rejecting tampering and old timestamps", () => {
    const secret = "whsec_test";
    const payload = JSON.stringify({ type: "checkout.session.completed" });
    const now = Date.now();
    const t = Math.floor(now / 1000);
    const sig = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
    expect(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, { now })).toBe(true);
    expect(verifyStripeSignature(payload + " ", `t=${t},v1=${sig}`, secret, { now })).toBe(false);
    expect(verifyStripeSignature(payload, `t=${t},v1=${sig}`, "other", { now })).toBe(false);
    expect(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, { now: now + 600_000 })).toBe(false);
    expect(verifyStripeSignature(payload, null, secret, { now })).toBe(false);
  });

  it("maps provider events to plan changes", () => {
    expect(planChangeFromEvent({ type: "checkout.session.completed", data: { object: { client_reference_id: "o1", customer: "cus_1", metadata: { plan: "TEAM" } } } })).toEqual({ orgId: "o1", plan: "TEAM", customerId: "cus_1", status: "active" });
    expect(planChangeFromEvent({ type: "customer.subscription.deleted", data: { object: { metadata: { orgId: "o1" }, customer: "cus_1" } } })).toMatchObject({ plan: "FREE", status: "canceled" });
    expect(planChangeFromEvent({ type: "customer.subscription.updated", data: { object: { metadata: { orgId: "o1", plan: "TEAM" }, status: "canceled" } } })).toMatchObject({ plan: "FREE" });
    expect(planChangeFromEvent({ type: "invoice.paid", data: { object: {} } })).toBeNull();
  });

  it("form-encodes nested values for the Stripe API", () => {
    expect(formEncode({ a: 1, b: { c: "x y" }, d: [{ e: 2 }] })).toBe("a=1&b%5Bc%5D=x%20y&d%5B0%5D%5Be%5D=2");
  });
});

describe("category movement", () => {
  it("compares the last complete month with the prior three-month average", () => {
    const now = new Date(Date.UTC(2026, 5, 15));
    const row = (m, category, amount) => ({ date: new Date(Date.UTC(2026, m, 10)), category, baseAmount: amount });
    const out = categoryMovement([row(1, "RENT", 100), row(2, "RENT", 100), row(3, "RENT", 100), row(4, "RENT", 150), row(4, "SOFTWARE", 40), row(5, "RENT", 9999)], now);
    const rent = out.find((r) => r.category === "RENT");
    expect(rent).toMatchObject({ lastMonth: 150, priorAverage: 100, change: 50, changePct: 50, isNew: false });
    const sw = out.find((r) => r.category === "SOFTWARE");
    expect(sw).toMatchObject({ changePct: null, isNew: true });
  });
});
