import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Archive } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { projectDetail } from "@/server/cost/projects";
import { costFormOpts } from "@/lib/cost-page";
import { PageHeader, Stat, Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { BarList } from "@/components/charts/charts";
import { ConfirmAction } from "@/components/app/confirm";
import { ProjectDialog } from "@/components/cost/module-forms";
import { ExpenseStatus } from "@/components/cost/expense-status";
import { archiveProjectAction } from "@/server/actions/modules";
import { PROJECT_STATUSES } from "@/lib/constants";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function ProjectDetail({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  let p;
  try { p = await projectDetail(ctx, id); } catch { notFound(); }
  const opts = await costFormOpts(ctx);
  const c = ctx.org.baseCurrency;
  const slug = ctx.org.slug;
  const manage = hasPerm(ctx, "project.manage");
  return (
    <div className="space-y-6">
      <Link href={`/o/${slug}/cost/projects`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Project budgets</Link>
      <PageHeader title={`${p.code} · ${p.name}`} description={[p.department?.name, p.owner?.name && `Owner: ${p.owner.name}`, p.startDate && `${fmtDate(p.startDate)} → ${p.endDate ? fmtDate(p.endDate) : "open"}`].filter(Boolean).join(" · ")}
        actions={<>
          <Badge tone={p.status === "ACTIVE" ? "green" : "slate"}>{PROJECT_STATUSES[p.status]}</Badge>
          {p.archivedAt && <Badge>Archived</Badge>}
          {manage && <ProjectDialog orgSlug={slug} opts={opts} project={serialize(p)} trigger={<Button size="sm" variant="outline"><Pencil /> Edit</Button>} />}
          {manage && <ConfirmAction trigger={<Button size="sm" variant="ghost"><Archive /> {p.archivedAt ? "Restore" : "Archive"}</Button>} title={p.archivedAt ? "Restore this project?" : "Archive this project?"} description="Its spend stays in the ledger." action={archiveProjectAction} orgSlug={slug} input={p.id} success="Saved" />}
        </>} />
      {p.utilizationPct >= 100 && <Alert tone="red" title="Over budget">Actual spend is {p.utilizationPct}% of the budget.</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Budget" value={money(p.budget, c)} />
        <Stat label="Actual spend" value={money(p.actual, c)} hint={p.utilizationPct === null ? null : `${p.utilizationPct}% of budget`} tone={p.utilizationPct >= 100 ? "red" : p.utilizationPct >= 90 ? "amber" : undefined} />
        <Stat label="Remaining" value={money(p.remaining, c)} tone={p.remaining < 0 ? "red" : undefined} />
        <Stat label="Claims awaiting approval" value={money(p.pendingClaims, c)} hint="Not yet in actual spend" />
        <Stat label="Open purchase orders" value={p.openPurchaseOrders} hint={p.committedPOs ? `${money(p.committedPOs, c)} committed${p.committedOtherCurrency ? " (+ other currencies)" : ""}` : null} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Spend by category</CardTitle></CardHeader><CardContent>{p.byCategory.length ? <BarList data={p.byCategory.map((x) => ({ name: CATEGORY_LABELS[x.category] || x.category, value: x.amount }))} label="name" value="value" money name="Spend" /> : <p className="text-sm text-muted-foreground">No spend charged yet.</p>}</CardContent></Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Spend charged to this project</CardTitle></CardHeader>
          <CardContent className="p-0">{p.transactions.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">Charge ledger rows to this project from the spend ledger, a purchase order or an expense claim.</p> : (
            <Table><THead><TR><TH>Date</TH><TH>Description</TH><TH>Supplier</TH><TH className="text-right">Original</TH><TH className="text-right">{c}</TH></TR></THead>
              <TBody>{p.transactions.slice(0, 50).map((t) => <TR key={t.id}><TD className="text-xs">{fmtDate(t.date)}</TD><TD className="text-sm">{t.description}</TD><TD className="text-sm">{t.supplier?.name || "—"}</TD><TD className="text-right text-sm tabular-nums">{money(t.amount, t.currency)}</TD><TD className="text-right text-sm tabular-nums">{money(t.baseAmount, c)}</TD></TR>)}</TBody></Table>
          )}</CardContent>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Purchase orders</CardTitle></CardHeader><CardContent className="p-0">{p.purchaseOrders.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None.</p> : (
          <Table><TBody>{p.purchaseOrders.map((o) => <TR key={o.id}><TD className="text-sm"><Link className="hover:underline" href={`/o/${slug}/cost/procurement/${o.id}`}>{o.number}</Link><div className="text-xs text-muted-foreground">{o.supplier.name} · {fmtDate(o.orderDate)}</div></TD><TD className="text-right text-sm tabular-nums">{money(o.total, o.currency)}</TD><TD><Badge>{o.status.toLowerCase().replace("_", " ")}</Badge></TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
        <Card><CardHeader><CardTitle>Expense claims</CardTitle></CardHeader><CardContent className="p-0">{p.claims.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None.</p> : (
          <Table><TBody>{p.claims.map((x) => <TR key={x.id}><TD className="text-sm"><Link className="hover:underline" href={`/o/${slug}/expenses/${x.id}`}>#{x.number} {x.title}</Link><div className="text-xs text-muted-foreground">{x.submittedBy.name} · {fmtDate(x.expenseDate)}</div></TD><TD className="text-right text-sm tabular-nums">{money(x.baseAmount, c)}</TD><TD><ExpenseStatus status={x.status} auto={x.autoApproved} /></TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
      </div>
    </div>
  );
}
