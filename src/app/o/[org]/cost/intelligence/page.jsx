import { ChartPie } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { costIntelligence } from "@/server/cost/insights";
import { Stat, EmptyState } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { BarList } from "@/components/charts/charts";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money } from "@/lib/utils";

export const metadata = { title: "Cost intelligence" };

export default async function IntelligencePage({ params }) {
  const ctx = await pageCtx(params);
  const d = await costIntelligence(ctx);
  const c = d.currency;
  if (!d.transactions) return <EmptyState icon={ChartPie} title="No spend in the last 12 months" description="Record or import spend to see where the money goes." />;
  const label = (k) => CATEGORY_LABELS[k] || k;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spend (12 months)" value={money(d.total, c)} hint={`${d.transactions} transactions`} />
        <Stat label="Active suppliers" value={d.supplierCount} />
        <Stat label="Top 5 suppliers' share" value={d.top5SharePct === null ? "—" : `${d.top5SharePct}%`} hint="Concentration of spend" tone={d.top5SharePct > 60 ? "amber" : undefined} />
        <Stat label="One-off purchases" value={money(d.oneTime, c)} hint={`${money(d.recurringOrRegular, c)} regular spend`} />
      </div>
      <Card>
        <CardHeader><CardTitle>What changed last month</CardTitle><CardDescription>Last complete month compared with the average of the three months before it, per category.</CardDescription></CardHeader>
        <CardContent className="p-0">{d.movement.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">Not enough history yet: this needs spend in the last four complete months.</p> : (
          <Table>
            <THead><TR><TH>Category</TH><TH className="text-right">Last month</TH><TH className="text-right">3-month average before</TH><TH className="text-right">Change</TH></TR></THead>
            <TBody>{d.movement.slice(0, 12).map((m) => (
              <TR key={m.category}>
                <TD className="text-sm">{label(m.category)}</TD>
                <TD className="text-right tabular-nums">{money(m.lastMonth, c)}</TD>
                <TD className="text-right tabular-nums text-muted-foreground">{money(m.priorAverage, c)}</TD>
                <TD className="text-right tabular-nums">{m.isNew ? <Badge tone="blue">new</Badge> : <span className={m.change > 0 ? "text-red-700" : "text-emerald-700"}>{m.change > 0 ? "+" : ""}{money(m.change, c)}{m.changePct !== null ? ` (${m.changePct > 0 ? "+" : ""}${m.changePct}%)` : ""}</span>}</TD>
              </TR>
            ))}</TBody>
          </Table>
        )}</CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>By category</CardTitle></CardHeader><CardContent><BarList data={d.byCategory.slice(0, 10).map((x) => ({ ...x, name: label(x.name) }))} label="name" value="value" money name="Spend" /></CardContent></Card>
        <Card><CardHeader><CardTitle>By department</CardTitle></CardHeader><CardContent><BarList data={d.byDepartment.slice(0, 10)} label="name" value="value" money name="Spend" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Top suppliers</CardTitle></CardHeader><CardContent><BarList data={d.topSuppliers} label="name" value="value" money name="Spend" /></CardContent></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Currency exposure</CardTitle><CardDescription>Spend by the currency it was paid in. Original amounts are as recorded; {c} values use the rate stored on each transaction.</CardDescription></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Currency</TH><TH className="text-right">Original amount</TH><TH className="text-right">In {c}</TH><TH className="text-right">Share</TH></TR></THead>
            <TBody>{d.currencies.map((x) => <TR key={x.currency}><TD>{x.currency}</TD><TD className="text-right tabular-nums">{money(x.original, x.currency)}</TD><TD className="text-right tabular-nums">{money(x.base, c)}</TD><TD className="text-right tabular-nums">{x.sharePct}%</TD></TR>)}</TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
