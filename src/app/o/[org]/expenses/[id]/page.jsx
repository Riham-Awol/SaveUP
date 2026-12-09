import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, X, Undo2, Paperclip } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { getExpense } from "@/server/cost/expenses";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { Decision } from "@/components/cost/forms";
import { ExpenseStatus } from "@/components/cost/expense-status";
import { decideExpenseAction, withdrawExpenseAction } from "@/server/actions/modules";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money, fmtDate, fmtDateTime } from "@/lib/utils";

export default async function ExpenseDetail({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  let c;
  try { c = await getExpense(ctx, id); } catch { notFound(); }
  const slug = ctx.org.slug;
  const Row = ({ label, children }) => <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0"><span className="text-muted-foreground">{label}</span><span className="text-right">{children}</span></div>;
  return (
    <div className="max-w-3xl">
      <Link href={`/o/${slug}/expenses`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Expenses</Link>
      <PageHeader title={`Claim #${c.number}: ${c.title}`} description={`Submitted by ${c.submittedBy.name} on ${fmtDate(c.createdAt)}`}
        actions={<>
          <ExpenseStatus status={c.status} auto={c.autoApproved} />
          {c.canDecide && <Decision orgSlug={slug} action={decideExpenseAction} id={c.id} decision="APPROVED" label="Approve claim" description="The claim is posted to the spend ledger." trigger={<Button size="sm"><Check /> Approve</Button>} success="Claim approved" />}
          {c.canDecide && <Decision orgSlug={slug} action={decideExpenseAction} id={c.id} decision="REJECTED" label="Reject claim" description="The claimant sees your reason." required trigger={<Button size="sm" variant="outline"><X /> Reject</Button>} success="Claim rejected" />}
          {c.canWithdraw && <ConfirmAction trigger={<Button size="sm" variant="outline"><Undo2 /> Withdraw</Button>} title="Withdraw this claim?" action={withdrawExpenseAction} orgSlug={slug} input={c.id} success="Claim withdrawn" />}
        </>} />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <Row label="Amount (as entered)">{money(c.amount, c.currency)}</Row>
            <Row label={`In ${ctx.org.baseCurrency}`}>{money(c.baseAmount, ctx.org.baseCurrency)}{c.currency !== ctx.org.baseCurrency && <div className="text-xs text-muted-foreground">rate {String(c.fxRate)}</div>}</Row>
            <Row label="Expense date">{fmtDate(c.expenseDate)}</Row>
            <Row label="Category">{CATEGORY_LABELS[c.category] || c.category}</Row>
            <Row label="Merchant">{c.merchant || "—"}</Row>
            <Row label="Department">{c.department?.name || "—"}</Row>
            <Row label="Project">{c.project ? `${c.project.code} · ${c.project.name}` : "—"}</Row>
            {c.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{c.notes}</p>}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Receipt</CardTitle></CardHeader>
            <CardContent>{c.receiptKey ? (
              <div className="space-y-2 text-sm">
                <a href={`/api/expenses/${c.id}/receipt?inline=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-primary hover:underline"><Paperclip className="size-4" /> {c.receiptName}</a>
                <div><a href={`/api/expenses/${c.id}/receipt`} className="text-xs text-muted-foreground hover:underline">Download</a></div>
              </div>
            ) : <p className="text-sm text-muted-foreground">No receipt attached.</p>}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Decision</CardTitle></CardHeader>
            <CardContent className="text-sm">
              {c.status === "SUBMITTED" && <p className="text-muted-foreground">Waiting for an approver in {c.department?.name || "finance"}.</p>}
              {c.status === "WITHDRAWN" && <p className="text-muted-foreground">Withdrawn by the claimant.</p>}
              {(c.status === "APPROVED" || c.status === "REJECTED") && (
                <div className="space-y-1">
                  <p>{c.status === "APPROVED" ? "Approved" : "Rejected"} {c.autoApproved ? "automatically under the organization's limit" : `by ${c.decidedBy?.name || "—"}`} on {fmtDateTime(c.decidedAt)}</p>
                  {c.decisionNote && <p className="text-muted-foreground">“{c.decisionNote}”</p>}
                  {c.spendTransaction && <p className="text-xs text-muted-foreground">Posted to the spend ledger as reference EXP-{c.number}.</p>}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
