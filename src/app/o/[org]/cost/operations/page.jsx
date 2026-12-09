import { Factory } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { operationsSummary, OPERATIONS_CATEGORIES } from "@/server/cost/insights";
import { Stat, EmptyState } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { BarList } from "@/components/charts/charts";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money } from "@/lib/utils";

export const metadata = { title: "Operations" };

export default async function OperationsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "cost.view_all")) return <Forbidden />;
  const d = await operationsSummary(ctx);
  const c = d.currency;
  if (!d.total && !d.branches.length) return <EmptyState icon={Factory} title="No operations data yet" description="Record utilities, rent, transport, fuel, maintenance and equipment spend, and add branches with their floor area under HR cost intelligence." />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Operations spend (12 months)" value={money(d.total, c)} />
        <Stat label="Branches" value={d.branches.length} />
        <Stat label="Not assigned to a branch" value={money(d.unassigned, c)} hint="Assign a branch to compare sites" tone={d.unassigned > 0 ? "amber" : undefined} />
        <Stat label="Largest category" value={d.byCategory[0] ? CATEGORY_LABELS[d.byCategory[0].name] : "—"} hint={d.byCategory[0] ? money(d.byCategory[0].value, c) : null} />
      </div>
      <Card>
        <CardHeader><CardTitle>Branches</CardTitle><CardDescription>Per square metre figures appear only where the branch's floor area is recorded.</CardDescription></CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <THead><TR><TH>Branch</TH>{OPERATIONS_CATEGORIES.map((k) => <TH key={k} className="text-right">{CATEGORY_LABELS[k]}</TH>)}<TH className="text-right">Total</TH><TH className="text-right">Per m²</TH><TH className="text-right">Utilities per m²</TH></TR></THead>
            <TBody>{d.branches.map((b) => (
              <TR key={b.id}>
                <TD><span className="font-medium">{b.name}</span><div className="text-xs text-muted-foreground">{[b.city, b.areaSqm && `${b.areaSqm} m²`, `${b.employees} employees`].filter(Boolean).join(" · ")}</div></TD>
                {OPERATIONS_CATEGORIES.map((k) => <TD key={k} className="text-right text-sm tabular-nums">{b.byCategory[k] ? money(b.byCategory[k], c) : "—"}</TD>)}
                <TD className="text-right tabular-nums font-medium">{money(b.total, c)}</TD>
                <TD className="text-right tabular-nums">{b.perSqm === null ? "—" : money(b.perSqm, c)}</TD>
                <TD className="text-right tabular-nums">{b.utilitiesPerSqm === null ? "—" : money(b.utilitiesPerSqm, c)}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>By category</CardTitle></CardHeader><CardContent><BarList data={d.byCategory.map((x) => ({ ...x, name: CATEGORY_LABELS[x.name] || x.name }))} label="name" value="value" money name="Spend" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Last month vs 3-month average</CardTitle></CardHeader><CardContent className="p-0">{d.movement.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">Not enough history yet.</p> : (
          <Table><TBody>{d.movement.map((m) => <TR key={m.category}><TD className="text-sm">{CATEGORY_LABELS[m.category]}</TD><TD className="text-right text-sm tabular-nums">{money(m.lastMonth, c)}</TD><TD className="text-right text-sm tabular-nums">{m.isNew ? "new" : m.changePct === null ? "—" : `${m.changePct > 0 ? "+" : ""}${m.changePct}%`}</TD></TR>)}</TBody></Table>
        )}</CardContent></Card>
      </div>
    </div>
  );
}
