import { NextResponse } from "next/server";
import { billingProvider, verifyStripeSignature, planChangeFromEvent } from "@/lib/billing";
import { applyPlanChange } from "@/server/billing";

/** Stripe webhook. Only signed events can change an organization's plan. */
export async function POST(req) {
  if (!billingProvider().enabled) return NextResponse.json({ error: "Billing is not enabled" }, { status: 404 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  let event;
  try { event = JSON.parse(payload); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const change = planChangeFromEvent(event);
  if (change) await applyPlanChange(change);
  return NextResponse.json({ received: true });
}
