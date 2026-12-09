import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { billingOverview } from "@/server/billing";
import { Forbidden } from "@/components/app/forbidden";
import { Alert } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { CheckoutButton, BillingPortalButton } from "@/components/cost/module-forms";
import { fmtDate } from "@/lib/utils";

export default async function BillingPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "billing.manage")) return <Forbidden />;
  const sp = await searchParams;
  const b = await billingOverview(ctx);
  return (
    <div className="max-w-4xl space-y-4">
      {!b.provider.enabled && (
        <Alert>
          Billing is not enabled on this installation, so no plan limits apply and every feature is available.
          {b.provider.name === "stripe" && b.provider.missing.length > 0 && <> Stripe is selected but these settings are missing: {b.provider.missing.join(", ")}.</>}
          {" "}To connect Stripe, set BILLING_PROVIDER=stripe and the Stripe variables described in the README.
        </Alert>
      )}
      {sp?.checkout === "done" && <Alert>Checkout finished. Your plan changes once Stripe confirms the payment through its signed webhook, which can take a minute.</Alert>}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">Current plan: {b.planInfo.name}{b.status && <Badge tone={b.status === "active" ? "green" : "amber"}>{b.status}</Badge>}</CardTitle>
          <CardDescription>
            {b.usage.members} active member{b.usage.members === 1 ? "" : "s"} and {b.usage.invites} pending invitation{b.usage.invites === 1 ? "" : "s"}
            {b.provider.enabled && b.planInfo.members !== null && <> of {b.planInfo.members} allowed</>}.
            {b.renewsAt && <> Renews {fmtDate(b.renewsAt)}.</>}
          </CardDescription>
        </CardHeader>
        {b.provider.enabled && b.hasCustomer && <CardContent><BillingPortalButton orgSlug={ctx.org.slug} /></CardContent>}
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {Object.entries(b.plans).map(([key, p]) => (
          <Card key={key} className={key === b.plan ? "border-primary" : ""}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <CardDescription>{p.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-2xl font-semibold">{p.priceMonthly ? `$${p.priceMonthly}` : "Free"}<span className="text-sm font-normal text-muted-foreground">{p.priceMonthly ? " / month" : ""}</span></p>
              <p className="text-sm text-muted-foreground">{p.members === null ? "Unlimited members" : `Up to ${p.members} members`}</p>
              {key === b.plan ? <Badge tone="indigo">Current plan</Badge>
                : key !== "FREE" && b.provider.enabled ? <CheckoutButton orgSlug={ctx.org.slug} plan={key}>Choose {p.name}</CheckoutButton>
                : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
