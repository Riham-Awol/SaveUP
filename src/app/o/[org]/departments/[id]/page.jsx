import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { departmentDetail } from "@/server/cost/insights";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TR, TD } from "@/components/ui/table";
import { ColumnChart, BarList } from "@/components/charts/charts";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money } from "@/lib/utils";

export default async function DepartmentDetail({ params }) {
  const ctx = await pageCtx(params);
  if (!(hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all"))) return <Forbidden />;
  const { id } = await params;
  let d;
  try { d = await departmentDetail(ctx, id); } catch { notFound(); }
  const c = d.currency;
  const b = `/o/${ctx.org.slug}`;
  const sub = (s) => (s.billingCycle === "ANNUAL" ? Number(s.cost) / 12 : Number(s.cost));
  return (
    <div className="space-y-6">
      {hasPerm(ctx, "cost.view_all") && <Link href={`${b}/departments`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Departments</Link>}
      <PageHeader title={d.name} description={`Last 12 months, in ${c}.`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spend (12 months)" value={money(d.total, c)} />
        <Stat label="Open leakage findings" value={d.findings.length} href={`${b}/cost/leakage`} tone={d.findings.length ? "amber" : undefined} />
        <Stat label="Active subscriptions" value={d.subscriptions.length} href={`${b}/cost/saas`} />
        <Stat label="Members" value={d.members.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Monthly spend</CardTitle></CardHeader><CardContent><ColumnChart data={d.monthly} x="month" money series={[{ key: "value", name: "Spend" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>By category</CardTitle></CardHeader><CardContent>{d.byCategory.length ? <BarList data={d.byCategory.slice(0, 8).map((x) => ({ ...x, name: CATEGORY_LABELS[x.name] || x.name }))} label="name" value="value" money name="Spend" /> : <p className="text-sm text-muted-foreground">No spend recorded.</p>}</CardContent></Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Budgets</CardTitle></CardHeader><CardContent className="p-0">{d.budgets.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No budgets for this department.</p> : (
          <Table><TBody>{d.budgets.map((x) => <TR key={x.id}><TD className="text-sm">{x.name}</TD><TD className="text-right text-sm tabular-nums">{money(x.spent, c)} / {money(x.amount, c)}</TD><TD className="text-right"><Badge tone={x.utilizationPct >= 100 ? "red" : x.utilizationPct >= 90 ? "amber" : "green"}>{x.utilizationPct ?? "—"}%</Badge></TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
        <Card><CardHeader><CardTitle>Top suppliers</CardTitle></CardHeader><CardContent>{d.topSuppliers.length ? <BarList data={d.topSuppliers} label="name" value="value" money name="Spend" /> : <p className="text-sm text-muted-foreground">No supplier spend.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Open findings</CardTitle></CardHeader><CardContent className="p-0">{d.findings.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None open.</p> : (
          <Table><TBody>{d.findings.map((f) => <TR key={f.id}><TD className="text-sm">{f.title}</TD><TD><Badge>{f.confidence.toLowerCase()} confidence</Badge></TD><TD className="text-right text-sm tabular-nums">{f.impactAmount ? `${money(f.impactAmount, c)}/yr est.` : "—"}</TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
        <Card><CardHeader><CardTitle>Subscriptions</CardTitle></CardHeader><CardContent className="p-0">{d.subscriptions.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None.</p> : (
          <Table><TBody>{d.subscriptions.map((s) => <TR key={s.id}><TD className="text-sm"><Link className="hover:underline" href={`${b}/cost/saas/${s.id}`}>{s.name}</Link><div className="text-xs text-muted-foreground">{s.vendor} · {s.seatsPurchased} seats</div></TD><TD className="text-right text-sm tabular-nums">{money(sub(s), s.currency)}/mo</TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
        <Card><CardHeader><CardTitle>Savings opportunities</CardTitle></CardHeader><CardContent className="p-0">{d.opportunities.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None.</p> : (
          <Table><TBody>{d.opportunities.map((o) => <TR key={o.id}><TD className="text-sm"><Link className="hover:underline" href={`${b}/cost/opportunities/${o.id}`}>#{o.number} {o.title}</Link></TD><TD><Badge>{o.status.toLowerCase().replace("_", " ")}</Badge></TD><TD className="text-right text-sm tabular-nums">{money(o.estimatedMonthlySavings, c)}/mo est.</TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
        <Card><CardHeader><CardTitle>Project budgets</CardTitle></CardHeader><CardContent className="p-0">{d.projects.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">None.</p> : (
          <Table><TBody>{d.projects.map((p) => <TR key={p.id}><TD className="text-sm"><Link className="hover:underline" href={`${b}/cost/projects/${p.id}`}>{p.code} · {p.name}</Link></TD><TD className="text-right text-sm tabular-nums">{money(p.budget, c)}</TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
      </div>
    </div>
  );
}
