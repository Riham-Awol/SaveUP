import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Link2, Trash2, Unlink } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { campaignDetail } from "@/server/cost/marketing";
import { costFormOpts } from "@/lib/cost-page";
import { PageHeader, Stat, Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { ConfirmAction } from "@/components/app/confirm";
import { CampaignDialog, CampaignResultDialog, LinkSpendDialog } from "@/components/cost/module-forms";
import { deleteCampaignResultAction, unlinkSpendAction } from "@/server/actions/modules";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function CampaignDetail({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  let x;
  try { x = await campaignDetail(ctx, id); } catch { notFound(); }
  const opts = await costFormOpts(ctx);
  const c = ctx.org.baseCurrency;
  const slug = ctx.org.slug;
  const manage = hasPerm(ctx, "cost.manage");
  const m = x.metrics;
  return (
    <div className="space-y-6">
      <Link href={`/o/${slug}/cost/marketing`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Marketing</Link>
      <PageHeader title={x.name} description={`${x.channel} · ${fmtDate(x.startDate)} → ${x.endDate ? fmtDate(x.endDate) : "open"}${x.department ? ` · ${x.department.name}` : ""}`}
        actions={<>
          <Badge tone={x.status === "ACTIVE" ? "green" : "slate"}>{x.status.toLowerCase()}</Badge>
          {manage && <CampaignDialog orgSlug={slug} opts={opts} campaign={serialize(x)} trigger={<Button size="sm" variant="outline"><Pencil /> Edit</Button>} />}
        </>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Spend (linked)" value={money(m.spend, c)} hint={m.budgetUsedPct !== null ? `${m.budgetUsedPct}% of ${money(m.budget, c)}` : null} tone={m.budgetUsedPct > 100 ? "red" : undefined} />
        <Stat label="Leads" value={m.leads ?? "—"} hint={m.costPerLead !== null ? `${money(m.costPerLead, c)} per lead` : "Not recorded"} />
        <Stat label="Conversions" value={m.conversions ?? "—"} hint={m.costPerConversion !== null ? `${money(m.costPerConversion, c)} each` : "Not recorded"} />
        <Stat label="Conversion rate" value={m.conversionRate === null ? "—" : `${m.conversionRate}%`} />
        <Stat label="Attributed revenue" value={m.revenue === null ? "—" : money(m.revenue, c)} hint={m.revenue === null ? "Not recorded" : null} />
        <Stat label="Return on spend" value={m.roi === null ? "—" : `${m.roi > 0 ? "+" : ""}${m.roi}%`} hint={m.roi === null ? "Not calculated" : `ROAS ${m.roas}×`} tone={m.roi === null ? undefined : m.roi >= 0 ? "green" : "red"} />
      </div>
      {m.roiReason && <Alert tone="blue" title="Return on spend not calculated">{m.roiReason}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Recorded results</CardTitle>{manage && <CampaignResultDialog orgSlug={slug} campaignId={x.id} baseCurrency={c} trigger={<Button size="sm" variant="outline"><Plus /> Record results</Button>} />}</CardHeader>
          <CardContent className="p-0">{x.results.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No results recorded.</p> : (
            <Table><THead><TR><TH>Period</TH><TH className="text-right">Leads</TH><TH className="text-right">Conv.</TH><TH className="text-right">Revenue</TH><TH /></TR></THead>
              <TBody>{x.results.map((r) => <TR key={r.id}><TD className="text-xs">{fmtDate(r.periodStart)} → {fmtDate(r.periodEnd)}{r.note && <div className="text-muted-foreground">{r.note}</div>}</TD><TD className="text-right tabular-nums">{r.leads ?? "—"}</TD><TD className="text-right tabular-nums">{r.conversions ?? "—"}</TD><TD className="text-right tabular-nums">{r.revenue === null ? "—" : money(r.revenue, c)}</TD>
                <TD className="text-right">{manage && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete result"><Trash2 /></Button>} title="Delete this result entry?" destructive confirmLabel="Delete" action={deleteCampaignResultAction} orgSlug={slug} input={r.id} success="Deleted" />}</TD></TR>)}</TBody></Table>
          )}</CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Linked spend</CardTitle>{manage && <LinkSpendDialog orgSlug={slug} campaignId={x.id} candidates={serialize(x.candidates)} currency={c} trigger={<Button size="sm" variant="outline"><Link2 /> Link spend</Button>} />}</CardHeader>
          <CardContent className="p-0">{x.spend.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No ledger rows linked yet.</p> : (
            <Table><TBody>{x.spend.map((t) => <TR key={t.id}><TD className="text-xs">{fmtDate(t.date)}</TD><TD className="text-sm">{t.description}{t.supplier && <div className="text-xs text-muted-foreground">{t.supplier.name}</div>}</TD><TD className="text-right text-sm tabular-nums">{money(t.baseAmount, c)}</TD>
              <TD className="text-right">{manage && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Unlink"><Unlink /></Button>} title="Unlink this transaction?" action={unlinkSpendAction} orgSlug={slug} input={t.id} success="Unlinked" />}</TD></TR>)}</TBody></Table>
          )}</CardContent>
        </Card>
      </div>
    </div>
  );
}
