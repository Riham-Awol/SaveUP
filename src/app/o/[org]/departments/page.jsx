import Link from "next/link";
import { Building2 } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { departmentsSummary } from "@/server/cost/insights";
import { PageHeader, EmptyState, Progress } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { money } from "@/lib/utils";

export const metadata = { title: "Departments" };

export default async function DepartmentsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!(hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all"))) return <Forbidden />;
  const rows = await departmentsSummary(ctx);
  const c = ctx.org.baseCurrency;
  return (
    <div>
      <PageHeader title="Departments" description={`Spend over the last 12 months, current budgets and open leakage findings per department (${c}).`}
        actions={hasPerm(ctx, "settings.manage") && <Link className="text-sm text-primary hover:underline" href={`/o/${ctx.org.slug}/settings/structure`}>Manage departments</Link>} />
      {rows.length === 0 ? <EmptyState icon={Building2} title="No departments" description={hasPerm(ctx, "cost.view_all") ? "Add departments under Settings → Departments." : "You are not assigned to a department. Ask an administrator to assign you."} /> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Department</TH><TH className="text-right">Spend (12 mo)</TH><TH className="w-48">Current budget used</TH><TH className="text-right">Open findings</TH><TH className="text-right">Subscriptions</TH><TH className="text-right">Employees</TH><TH className="text-right">Members</TH></TR></THead>
            <TBody>{rows.map((d) => (
              <TR key={d.id}>
                <TD><Link href={`/o/${ctx.org.slug}/departments/${d.id}`} className="font-medium hover:underline">{d.name}</Link></TD>
                <TD className="text-right tabular-nums">{money(d.spend12m, c)}</TD>
                <TD>{d.currentBudgetPct === null ? <span className="text-xs text-muted-foreground">{d.currentBudget === null ? "No current budget" : "—"}</span> : <div className="flex items-center gap-2"><Progress value={d.currentBudgetPct} tone={d.currentBudgetPct >= 100 ? "red" : d.currentBudgetPct >= 90 ? "amber" : "green"} className="flex-1" /><span className="w-12 text-right text-xs tabular-nums">{d.currentBudgetPct}%</span></div>}</TD>
                <TD className={`text-right tabular-nums ${d.openFindings ? "font-medium text-amber-700" : ""}`}>{d.openFindings}</TD>
                <TD className="text-right tabular-nums">{d.subscriptions}</TD>
                <TD className="text-right tabular-nums">{d.employees}</TD>
                <TD className="text-right tabular-nums">{d.members}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
