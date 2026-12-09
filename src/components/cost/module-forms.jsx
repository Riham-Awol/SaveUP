"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, Link2, ExternalLink, Check } from "lucide-react";
import { toast } from "sonner";
import { FormDialog } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Label, Textarea, Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/components/app/use-action";
import * as M from "@/server/actions/modules";
import * as v from "@/lib/cost/validation";
import { categoryOptions } from "@/lib/cost/labels";
import { money, fmtDate } from "@/lib/utils";

const today = () => new Date().toISOString().slice(0, 10);
const iso = (d) => (d ? String(d).slice(0, 10) : "");

/** Expense claim with an optional receipt (sent as multipart FormData). */
export function ExpenseClaimDialog({ orgSlug, trigger, currencies, baseCurrency, projects, receiptRule }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await M.submitExpenseAction(orgSlug, new FormData(e.currentTarget));
      if (!res?.ok) return setError(res?.error || "Could not submit the claim.");
      toast.success(res.data.status === "APPROVED" ? "Claim approved automatically and posted to spend" : "Claim submitted for approval");
      setOpen(false);
      router.push(`/o/${orgSlug}/expenses/${res.data.id}`);
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title="New expense claim" description="Enter the amount exactly as on the receipt. The original amount and currency are kept; the base-currency value uses your organization's exchange rate for the expense date.">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" encType="multipart/form-data">
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ex-title">What was it for?</Label><Input id="ex-title" name="title" required maxLength={200} placeholder="Taxi to client meeting" /></div>
          <div className="space-y-1.5"><Label htmlFor="ex-merchant">Merchant</Label><Input id="ex-merchant" name="merchant" maxLength={150} /></div>
          <div className="space-y-1.5"><Label htmlFor="ex-category">Category</Label><NativeSelect id="ex-category" name="category" defaultValue="TRAVEL">{categoryOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect></div>
          <div className="space-y-1.5"><Label htmlFor="ex-date">Date</Label><Input id="ex-date" name="expenseDate" type="date" required defaultValue={today()} max={today()} /></div>
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <div className="space-y-1.5"><Label htmlFor="ex-amount">Amount</Label><Input id="ex-amount" name="amount" inputMode="decimal" required placeholder="0.00" /></div>
            <div className="space-y-1.5"><Label htmlFor="ex-currency">Currency</Label><NativeSelect id="ex-currency" name="currency" defaultValue={baseCurrency}>{currencies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</NativeSelect></div>
          </div>
          {projects.length > 0 && <div className="space-y-1.5"><Label htmlFor="ex-project">Project (optional)</Label><NativeSelect id="ex-project" name="projectId" defaultValue=""><option value="">—</option>{projects.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</NativeSelect></div>}
          <div className="space-y-1.5"><Label htmlFor="ex-receipt">Receipt (PDF, PNG, JPEG or WebP)</Label><Input id="ex-receipt" name="receipt" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" /><p className="text-xs text-muted-foreground">{receiptRule}</p></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ex-notes">Notes</Label><Textarea id="ex-notes" name="notes" rows={2} maxLength={2000} /></div>
          {error && <p className="text-sm text-red-600 sm:col-span-2" role="alert">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Send />}Submit claim</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const projectStatus = [["PLANNED", "Planned"], ["ACTIVE", "Active"], ["ON_HOLD", "On hold"], ["COMPLETED", "Completed"], ["CANCELLED", "Cancelled"]].map(([value, label]) => ({ value, label }));

export function ProjectDialog({ trigger, orgSlug, opts, project }) {
  return (
    <FormDialog trigger={trigger} title={project ? "Edit project budget" : "New project budget"} description={`Budget in ${opts.baseCurrency}. Actual spend comes from ledger rows and approved expense claims charged to the project.`} orgSlug={orgSlug} schema={v.projectSchema} action={M.saveProjectAction} successMessage="Project saved"
      fields={[
        { name: "name", label: "Name", required: true },
        { name: "code", label: "Code", required: true, help: "Short unique code, e.g. ERP-2027" },
        { name: "budget", label: `Budget (${opts.baseCurrency})`, type: "money", required: true },
        { name: "status", label: "Status", type: "select", options: projectStatus, placeholder: false },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "ownerId", label: "Budget owner", type: "select", options: opts.members },
        { name: "startDate", label: "Start", type: "date" },
        { name: "endDate", label: "End", type: "date" },
        { name: "description", label: "Description", type: "textarea", rows: 2, col: 2 },
      ]}
      defaultValues={project ? { ...project, budget: String(project.budget), startDate: iso(project.startDate), endDate: iso(project.endDate), departmentId: project.departmentId || "", ownerId: project.ownerId || "", description: project.description || "" } : { status: "ACTIVE", departmentId: opts.departments.length === 1 ? opts.departments[0].value : "" }}
      transform={(d) => ({ ...d, id: project?.id })}
    />
  );
}

const campaignStatus = [["PLANNED", "Planned"], ["ACTIVE", "Active"], ["PAUSED", "Paused"], ["ENDED", "Ended"]].map(([value, label]) => ({ value, label }));

export function CampaignDialog({ trigger, orgSlug, opts, campaign }) {
  return (
    <FormDialog trigger={trigger} title={campaign ? "Edit campaign" : "New campaign"} description={`Budget in ${opts.baseCurrency}. Spend is measured from ledger rows you link to the campaign.`} orgSlug={orgSlug} schema={v.campaignSchema} action={M.saveCampaignAction} successMessage="Campaign saved"
      fields={[
        { name: "name", label: "Name", required: true },
        { name: "channel", label: "Channel", required: true, help: "e.g. Search ads, Social, Events, Print" },
        { name: "budget", label: `Budget (${opts.baseCurrency})`, type: "money", required: true },
        { name: "status", label: "Status", type: "select", options: campaignStatus, placeholder: false },
        { name: "startDate", label: "Start", type: "date", required: true },
        { name: "endDate", label: "End", type: "date" },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "notes", label: "Notes", type: "textarea", rows: 2, col: 2 },
      ]}
      defaultValues={campaign ? { ...campaign, budget: String(campaign.budget), startDate: iso(campaign.startDate), endDate: iso(campaign.endDate), departmentId: campaign.departmentId || "", notes: campaign.notes || "" } : { status: "ACTIVE", startDate: today(), budget: "0" }}
      transform={(d) => ({ ...d, id: campaign?.id })}
    />
  );
}

export function CampaignResultDialog({ trigger, orgSlug, campaignId, baseCurrency }) {
  return (
    <FormDialog trigger={trigger} title="Record campaign results" description="Enter only figures you have from your CRM, analytics or finance records. Leave a field empty when you do not know it — CostIQ will not estimate it." orgSlug={orgSlug} schema={v.campaignResultSchema} action={M.recordCampaignResultAction} successMessage="Results recorded"
      fields={[
        { name: "periodStart", label: "Period from", type: "date", required: true },
        { name: "periodEnd", label: "Period to", type: "date", required: true },
        { name: "leads", label: "Leads", type: "number", min: 0 },
        { name: "conversions", label: "Conversions (customers won)", type: "number", min: 0 },
        { name: "revenue", label: `Attributed revenue (${baseCurrency})`, type: "money", help: "Revenue your records attribute to this campaign for the period." },
        { name: "note", label: "Source / note", help: "Where the figures come from, e.g. CRM report name" },
      ]}
      defaultValues={{ periodStart: today().slice(0, 8) + "01", periodEnd: today() }}
      transform={(d) => ({ ...d, campaignId })}
    />
  );
}

/** Pick marketing ledger rows to link to a campaign. */
export function LinkSpendDialog({ trigger, orgSlug, campaignId, candidates, currency }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(new Set());
  const { run, pending } = useAction();
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title="Link spend to this campaign" description="Marketing-category ledger rows not yet linked to any campaign.">
        {candidates.length === 0 ? <p className="text-sm text-muted-foreground">There are no unlinked marketing transactions. Record or import marketing spend first.</p> : (
          <div className="max-h-[50vh] space-y-1 overflow-y-auto">
            {candidates.map((t) => (
              <label key={t.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Checkbox checked={sel.has(t.id)} onChange={() => toggle(t.id)} />
                <span className="w-24 shrink-0 text-xs text-muted-foreground">{fmtDate(t.date)}</span>
                <span className="flex-1 truncate">{t.description}{t.supplier ? ` · ${t.supplier.name}` : ""}</span>
                <span className="tabular-nums">{money(t.baseAmount, currency)}</span>
              </label>
            ))}
          </div>
        )}
        <div className="mt-3 flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || sel.size === 0} onClick={async () => { const r = await run(M.linkSpendAction, orgSlug, { campaignId, transactionIds: [...sel] }, { success: `Linked ${sel.size} transaction(s)` }); if (r?.ok) { setSel(new Set()); setOpen(false); } }}><Link2 /> Link {sel.size || ""}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CheckoutButton({ orgSlug, plan, children, variant }) {
  const [pending, setPending] = useState(false);
  return (
    <Button variant={variant} disabled={pending} onClick={async () => {
      setPending(true);
      const res = await M.startCheckoutAction(orgSlug, plan);
      if (res?.ok) window.location.href = res.data.url;
      else { toast.error(res?.error || "Could not start checkout."); setPending(false); }
    }}>{pending ? <Loader2 className="animate-spin" /> : <ExternalLink />}{children}</Button>
  );
}

export function BillingPortalButton({ orgSlug }) {
  const [pending, setPending] = useState(false);
  return (
    <Button variant="outline" disabled={pending} onClick={async () => {
      setPending(true);
      const res = await M.openBillingPortalAction(orgSlug, null);
      if (res?.ok) window.location.href = res.data.url;
      else { toast.error(res?.error || "Could not open the billing portal."); setPending(false); }
    }}>{pending ? <Loader2 className="animate-spin" /> : <ExternalLink />}Manage subscription</Button>
  );
}

export function FinishOnboarding({ orgSlug }) {
  const router = useRouter();
  const { run, pending } = useAction();
  return <Button disabled={pending} onClick={async () => { const r = await run(M.completeOnboardingAction, orgSlug, null, { success: "Onboarding complete" }); if (r?.ok) router.push(`/o/${orgSlug}/cost`); }}><Check /> Finish onboarding</Button>;
}
