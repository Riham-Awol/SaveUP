import Link from "next/link";
import { Plus, FolderKanban, Archive } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { projectsWithSpend } from "@/server/cost/projects";
import { costFormOpts } from "@/lib/cost-page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Progress } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { ProjectDialog } from "@/components/cost/module-forms";
import { PROJECT_STATUSES } from "@/lib/constants";
import { money, fmtDate } from "@/lib/utils";

export const metadata = { title: "Project budgets" };

const utilTone = (pct) => (pct === null ? "slate" : pct >= 100 ? "red" : pct >= 90 ? "amber" : "green");

export default async function ProjectsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const archived = str(sp.archived) === "1";
  const [rows, opts] = await Promise.all([projectsWithSpend(ctx, { includeArchived: archived }), costFormOpts(ctx)]);
  const list = archived ? rows.filter((p) => p.archivedAt) : rows;
  const c = ctx.org.baseCurrency;
  const manage = hasPerm(ctx, "project.manage");
  const totals = list.reduce((a, p) => ({ budget: a.budget + Number(p.budget), actual: a.actual + p.actual }), { budget: 0, actual: 0 });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{list.length} project(s) · budget <strong className="text-foreground">{money(totals.budget, c)}</strong> · actual <strong className="text-foreground">{money(totals.actual, c)}</strong></p>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="ghost"><Link href={archived ? "?" : "?archived=1"}><Archive /> {archived ? "Active projects" : "Archived"}</Link></Button>
          {manage && <ProjectDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> New project</Button>} />}
        </div>
      </div>
      {list.length === 0 ? <EmptyState icon={FolderKanban} title={archived ? "No archived projects" : "No project budgets yet"} description="Create a project with a budget, then charge spend, purchase orders and expense claims to it." /> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Project</TH><TH>Status</TH><TH>Department</TH><TH className="text-right">Budget</TH><TH className="text-right">Actual</TH><TH className="w-40">Used</TH><TH className="text-right">Remaining</TH><TH className="text-right">Pending claims</TH></TR></THead>
            <TBody>{list.map((p) => (
              <TR key={p.id}>
                <TD><Link href={`/o/${ctx.org.slug}/cost/projects/${p.id}`} className="font-medium hover:underline">{p.code} · {p.name}</Link><div className="text-xs text-muted-foreground">{p.owner?.name ? `Owner: ${p.owner.name}` : "No owner"}{p.endDate ? ` · ends ${fmtDate(p.endDate)}` : ""}</div></TD>
                <TD><Badge tone={p.status === "ACTIVE" ? "green" : "slate"}>{PROJECT_STATUSES[p.status]}</Badge></TD>
                <TD className="text-sm">{p.department?.name || "—"}</TD>
                <TD className="text-right tabular-nums">{money(p.budget, c)}</TD>
                <TD className="text-right tabular-nums">{money(p.actual, c)}</TD>
                <TD>{p.utilizationPct === null ? <span className="text-xs text-muted-foreground">No budget</span> : <div className="flex items-center gap-2"><Progress value={Math.min(100, p.utilizationPct)} tone={utilTone(p.utilizationPct)} className="flex-1" /><span className="w-12 text-right text-xs tabular-nums">{p.utilizationPct}%</span></div>}</TD>
                <TD className={`text-right tabular-nums ${p.remaining < 0 ? "text-red-600" : ""}`}>{money(p.remaining, c)}</TD>
                <TD className="text-right tabular-nums text-muted-foreground">{p.pendingClaims ? money(p.pendingClaims, c) : "—"}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
