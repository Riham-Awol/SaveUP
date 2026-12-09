import crypto from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Billing provider interface. Off by default: with BILLING_PROVIDER unset (or
 * "none") every organization can use every feature and no plan limits apply.
 *
 * Stripe (optional): set BILLING_PROVIDER=stripe, STRIPE_SECRET_KEY,
 * STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_TEAM and STRIPE_PRICE_BUSINESS, and point a
 * Stripe webhook at /api/billing/webhook. CostIQ never marks a plan as paid on
 * its own: plan changes come only from signed Stripe webhook events.
 */
export function billingProvider() {
  const p = (process.env.BILLING_PROVIDER || "none").toLowerCase();
  if (p !== "stripe") return { name: "none", enabled: false, missing: [] };
  const required = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_TEAM", "STRIPE_PRICE_BUSINESS"];
  const missing = required.filter((k) => !process.env[k]);
  return { name: "stripe", enabled: missing.length === 0, missing };
}

export function priceForPlan(plan) {
  return { TEAM: process.env.STRIPE_PRICE_TEAM, BUSINESS: process.env.STRIPE_PRICE_BUSINESS }[plan] || null;
}

export function planForPrice(priceId) {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_TEAM) return "TEAM";
  if (priceId === process.env.STRIPE_PRICE_BUSINESS) return "BUSINESS";
  return null;
}

/** Form-encode nested params the way the Stripe API expects (a[b]=c). */
export function formEncode(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") out.push(formEncode(v, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.filter(Boolean).join("&");
}

async function stripe(path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: formEncode(params),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(`The billing provider refused the request${body?.error?.message ? `: ${body.error.message}` : "."}`);
  return body;
}

export async function createCheckoutSession({ org, plan, email, successUrl, cancelUrl }) {
  const price = priceForPlan(plan);
  if (!price) throw new AppError("This plan has no price configured.");
  const s = await stripe("checkout/sessions", {
    mode: "subscription",
    client_reference_id: org.id,
    ...(org.billingCustomerId ? { customer: org.billingCustomerId } : { customer_email: email }),
    line_items: { 0: { price, quantity: 1 } },
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { orgId: org.id, plan },
    subscription_data: { metadata: { orgId: org.id, plan } },
  });
  return s.url;
}

export async function createPortalSession({ customerId, returnUrl }) {
  const s = await stripe("billing_portal/sessions", { customer: customerId, return_url: returnUrl });
  return s.url;
}

/**
 * Verify a Stripe-Signature header ("t=…,v1=…"): HMAC-SHA256 of "t.payload"
 * with the endpoint secret, constant-time compared, within `toleranceSec`.
 */
export function verifyStripeSignature(payload, header, secret, { now = Date.now(), toleranceSec = 300 } = {}) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(String(header).split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header).split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

/** Translate a verified Stripe event into an organization plan change, or null if irrelevant. */
export function planChangeFromEvent(event) {
  const o = event?.data?.object || {};
  if (event.type === "checkout.session.completed") {
    const orgId = o.client_reference_id || o.metadata?.orgId;
    if (!orgId || !o.metadata?.plan) return null;
    return { orgId, plan: o.metadata.plan, customerId: o.customer || null, status: "active" };
  }
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.created") {
    const orgId = o.metadata?.orgId;
    if (!orgId) return null;
    const plan = planForPrice(o.items?.data?.[0]?.price?.id) || o.metadata?.plan || null;
    const active = ["active", "trialing", "past_due"].includes(o.status);
    return { orgId, plan: active && plan ? plan : "FREE", customerId: o.customer || null, status: o.status, renewsAt: o.current_period_end ? new Date(o.current_period_end * 1000) : null };
  }
  if (event.type === "customer.subscription.deleted") {
    const orgId = o.metadata?.orgId;
    return orgId ? { orgId, plan: "FREE", customerId: o.customer || null, status: "canceled", renewsAt: null } : null;
  }
  return null;
}
