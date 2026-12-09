import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { prisma } from "@/lib/db";
import { Forbidden } from "@/components/app/forbidden";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { FinishOnboarding } from "@/components/cost/module-forms";
import { fmtDate } from "@/lib/utils";

export default async function OnboardingPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) return <Forbidden />;
  const orgId = ctx.orgId;
  const base = `/o/${ctx.org.slug}`;
  // Every step is computed from real data: nothing is ticked unless it has happened.
  const [departments, members, invites, transactions, suppliers, budgets, otherCurrencies, rates, findings] = await Promise.all([
    prisma.department.count({ where: { orgId } }),
    prisma.membership.count({ where: { orgId, status: "ACTIVE" } }),
    prisma.invitation.count({ where: { orgId, acceptedAt: null, revokedAt: null } }),
    prisma.spendTransaction.count({ where: { orgId, deletedAt: null } }),
    prisma.supplier.count({ where: { orgId } }),
    prisma.costBudget.count({ where: { orgId } }),
    prisma.spendTransaction.findMany({ where: { orgId, deletedAt: null, currency: { not: ctx.org.baseCurrency } }, distinct: ["currency"], select: { currency: true } }),
    prisma.exchangeRate.count({ where: { orgId } }),
    prisma.costFinding.count({ where: { orgId } }),
  ]);
  const steps = [
    { done: departments > 0, title: "Set up departments", detail: `${departments} department${departments === 1 ? "" : "s"}`, href: `${base}/settings/structure` },
    { done: members + invites > 1, title: "Invite your team", detail: `${members} member${members === 1 ? "" : "s"}, ${invites} pending invitation${invites === 1 ? "" : "s"}`, href: `${base}/settings/members` },
    { done: transactions > 0, title: "Import spend data", detail: `${transactions} transaction${transactions === 1 ? "" : "s"}`, href: `${base}/cost/imports` },
    { done: suppliers > 0, title: "Review suppliers", detail: `${suppliers} supplier${suppliers === 1 ? "" : "s"}`, href: `${base}/cost/suppliers` },
    { done: budgets > 0, title: "Set budgets", detail: `${budgets} budget${budgets === 1 ? "" : "s"}`, href: `${base}/cost/budgets` },
    { done: otherCurrencies.length === 0 || rates > 0, title: "Add exchange rates", detail: otherCurrencies.length ? `Spend in ${otherCurrencies.map((c) => c.currency).join(", ")}; ${rates} rate${rates === 1 ? "" : "s"} recorded` : `All spend is in ${ctx.org.baseCurrency}`, href: `${base}/settings/rates` },
    { done: findings > 0, title: "Run cost detection", detail: findings ? `${findings} finding${findings === 1 ? "" : "s"} to review` : "Run detection from the automation page after importing data", href: `${base}/cost/automation` },
  ];
  const complete = steps.filter((s) => s.done).length;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Get {ctx.org.name} ready</h1>
        <p className="text-sm text-muted-foreground">{complete} of {steps.length} steps done. Each step is checked against your organization's data.</p>
      </div>
      {ctx.org.onboardedAt && <Alert>Onboarding was marked finished on {fmtDate(ctx.org.onboardedAt)}. You can still use this checklist.</Alert>}
      <Card>
        <CardHeader><CardTitle>Checklist</CardTitle><CardDescription>Open a step to complete it, then come back here.</CardDescription></CardHeader>
        <CardContent className="divide-y p-0">
          {steps.map((s) => (
            <div key={s.title} className="flex items-center gap-3 px-5 py-3">
              {s.done ? <CheckCircle2 className="size-5 text-green-600" aria-label="Done" /> : <Circle className="size-5 text-muted-foreground" aria-label="Not done" />}
              <div className="flex-1">
                <p className="font-medium">{s.title}</p>
                <p className="text-sm text-muted-foreground">{s.detail}</p>
              </div>
              <Button asChild size="sm" variant={s.done ? "ghost" : "outline"}><Link href={s.href}>{s.done ? "Review" : "Start"}</Link></Button>
            </div>
          ))}
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={`${base}/dashboard`}>Skip for now</Link></Button>
        <FinishOnboarding orgSlug={ctx.org.slug} />
      </div>
    </div>
  );
}
