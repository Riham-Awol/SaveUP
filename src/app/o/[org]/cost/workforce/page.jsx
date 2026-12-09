import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Forbidden } from "@/components/app/forbidden";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { EmployeeDialog, BranchDialog } from "@/components/cost/forms";
import { fmtDate, serialize, money } from "@/lib/utils";
import { workforceSummary, WORKFORCE_CATEGORIES } from "@/server/cost/insights";
import { CATEGORY_LABELS } from "@/lib/cost/labels";

export default async function WorkforcePage({ params }) {
  const ctx = await pageCtx(params);
  const perms = costPerms(ctx);
  if (!perms.all) return <Forbidden />;
  const [summary, people, branches, opts] = await Promise.all([
    workforceSummary(ctx),
    prisma.employee.findMany({ where: { orgId: ctx.orgId }, orderBy: [{ status: "asc" }, { name: "asc" }], include: { department: { select: { name: true } }, branch: { select: { name: true } } } }),
    prisma.branch.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" } }),
    costFormOpts(ctx),
  ]);
  return (
    <div className="space-y-6">
      <Alert tone="blue">The workforce register exists to match software licenses and cost centers to people. CostIQ does not monitor individuals, rank employees, or recommend dismissals; workforce cost signals are reported at department level only.</Alert>
      <Card>
        <CardHeader><CardTitle>Workforce cost by department (last 12 months, {summary.currency})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {summary.departments.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">Record payroll, overtime, contractor and benefits spend, or import the employee register, to see workforce costs.</p> : (
            <Table>
              <THead><TR><TH>Department</TH>{WORKFORCE_CATEGORIES.map((k) => <TH key={k} className="text-right">{CATEGORY_LABELS[k]}</TH>)}<TH className="text-right">Total</TH><TH className="text-right">Headcount</TH><TH className="text-right">Cost per head</TH><TH className="text-right">Overtime share</TH><TH className="text-right">Contractor share</TH></TR></THead>
              <TBody>{summary.departments.map((d) => (
                <TR key={d.department}>
                  <TD className="font-medium">{d.department}</TD>
                  {WORKFORCE_CATEGORIES.map((k) => <TD key={k} className="text-right text-sm tabular-nums">{d.byCategory[k] ? money(d.byCategory[k], summary.currency) : "—"}</TD>)}
                  <TD className="text-right tabular-nums">{money(d.total, summary.currency)}</TD>
                  <TD className="text-right tabular-nums">{d.employees + d.contractors}{d.contractors ? <span className="text-xs text-muted-foreground"> ({d.contractors} contr.)</span> : null}</TD>
                  <TD className="text-right tabular-nums">{d.costPerHead === null ? "—" : money(d.costPerHead, summary.currency)}</TD>
                  <TD className="text-right tabular-nums">{d.overtimeSharePct === null ? "—" : `${d.overtimeSharePct}%`}</TD>
                  <TD className="text-right tabular-nums">{d.contractorSharePct === null ? "—" : `${d.contractorSharePct}%`}</TD>
                </TR>
              ))}</TBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>People register ({people.length})</CardTitle>{perms.manage && <EmployeeDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> Add person</Button>} />}</CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Name</TH><TH>E-mail</TH><TH>Department</TH><TH>Branch</TH><TH>Type</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {people.length === 0 && <TR><TD colSpan={7} className="py-6 text-center text-muted-foreground">Import your HR export or add people manually.</TD></TR>}
              {people.map((p) => (
                <TR key={p.id}>
                  <TD>{p.name}</TD><TD className="text-sm">{p.email}</TD><TD>{p.department?.name || "—"}</TD><TD>{p.branch?.name || "—"}</TD><TD className="text-sm">{p.employmentType.toLowerCase()}</TD>
                  <TD>{p.status === "ACTIVE" ? <Badge tone="green">active</Badge> : <Badge>left {p.terminatedAt ? fmtDate(p.terminatedAt) : ""}</Badge>}</TD>
                  <TD className="text-right">{perms.manage && <EmployeeDialog orgSlug={ctx.org.slug} opts={opts} emp={serialize(p)} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Branches</CardTitle>{perms.manage && <BranchDialog orgSlug={ctx.org.slug} trigger={<Button size="sm"><Plus /> Add branch</Button>} />}</CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Name</TH><TH>Code</TH><TH>Location</TH><TH className="text-right">Area (m²)</TH><TH /></TR></THead>
            <TBody>
              {branches.length === 0 && <TR><TD colSpan={5} className="py-6 text-center text-muted-foreground">No branches.</TD></TR>}
              {branches.map((b) => <TR key={b.id}><TD>{b.name}</TD><TD>{b.code || "—"}</TD><TD>{[b.city, b.country].filter(Boolean).join(", ") || "—"}</TD><TD className="text-right">{b.areaSqm ? Number(b.areaSqm) : "—"}</TD><TD className="text-right">{perms.manage && <BranchDialog orgSlug={ctx.org.slug} branch={serialize(b)} trigger={<Button size="sm" variant="ghost">Edit</Button>} />}</TD></TR>)}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
