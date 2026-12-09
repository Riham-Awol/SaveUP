import Link from "next/link";
import { Plus, Megaphone } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { listCampaigns, unattributedMarketingSpend } from "@/server/cost/marketing";
import { costFormOpts } from "@/lib/cost-page";
import { Stat, EmptyState, Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { CampaignDialog } from "@/components/cost/module-forms";
import { money } from "@/lib/utils";

export const metadata = { title: "Marketing intelligence" };

export default async function MarketingPage({ params }) {
  const ctx = await pageCtx(params);
  const [rows, unattributed, opts] = await Promise.all([listCampaigns(ctx), unattributedMarketingSpend(ctx), costFormOpts(ctx)]);
  const c = ctx.org.baseCurrency;
  const manage = hasPerm(ctx, "cost.manage");
  const spend = rows.reduce((a, r) => a + r.metrics.spend, 0);
  const withRevenue = rows.filter((r) => r.metrics.revenue !== null);
  const dash = <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Campaign spend (linked)" value={money(spend, c)} />
        <Stat label="Marketing spend not linked to a campaign" value={money(unattributed.amount, c)} hint={`${unattributed.count} transaction(s)`} tone={unattributed.amount > 0 ? "amber" : undefined} />
        <Stat label="Campaigns" value={rows.length} />
        <Stat label="Campaigns with recorded revenue" value={`${withRevenue.length} of ${rows.length}`} hint="Return is shown only for these" />
      </div>
      <Alert tone="blue" title="How return is calculated">Cost per lead and per conversion use leads and conversions you record. Return on spend appears only when attributed revenue has been recorded for a campaign; CostIQ does not estimate revenue.</Alert>
      <div className="flex justify-end">{manage && <CampaignDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> New campaign</Button>} />}</div>
      {rows.length === 0 ? <EmptyState icon={Megaphone} title="No campaigns yet" description="Create a campaign, link its marketing spend from the ledger, and record leads, conversions or revenue as you get them." /> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Campaign</TH><TH>Status</TH><TH className="text-right">Budget</TH><TH className="text-right">Spend</TH><TH className="text-right">Leads</TH><TH className="text-right">Cost / lead</TH><TH className="text-right">Conversions</TH><TH className="text-right">Cost / conversion</TH><TH className="text-right">Return on spend</TH></TR></THead>
            <TBody>{rows.map((r) => {
              const m = r.metrics;
              return (
                <TR key={r.id}>
                  <TD><Link href={`/o/${ctx.org.slug}/cost/marketing/${r.id}`} className="font-medium hover:underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.channel}{r.department ? ` · ${r.department.name}` : ""}</div></TD>
                  <TD><Badge tone={r.status === "ACTIVE" ? "green" : "slate"}>{r.status.toLowerCase()}</Badge></TD>
                  <TD className="text-right tabular-nums">{money(r.budget, c)}</TD>
                  <TD className="text-right tabular-nums">{money(m.spend, c)}{m.budgetUsedPct !== null && <div className="text-xs text-muted-foreground">{m.budgetUsedPct}% of budget</div>}</TD>
                  <TD className="text-right tabular-nums">{m.leads ?? dash}</TD>
                  <TD className="text-right tabular-nums">{m.costPerLead === null ? dash : money(m.costPerLead, c)}</TD>
                  <TD className="text-right tabular-nums">{m.conversions ?? dash}</TD>
                  <TD className="text-right tabular-nums">{m.costPerConversion === null ? dash : money(m.costPerConversion, c)}</TD>
                  <TD className="text-right tabular-nums">{m.roi === null ? <span className="text-xs text-muted-foreground" title={m.roiReason}>not calculated</span> : <span className={m.roi >= 0 ? "text-emerald-700" : "text-red-700"}>{m.roi > 0 ? "+" : ""}{m.roi}%</span>}</TD>
                </TR>
              );
            })}</TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
