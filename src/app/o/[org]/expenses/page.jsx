import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import { pageCtx, str, projectOptions } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { listExpenses } from "@/server/cost/expenses";
import { costFormOpts } from "@/lib/cost-page";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { TabNav } from "@/components/app/filters";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { ExpenseStatus } from "@/components/cost/expense-status";
import { ExpenseClaimDialog } from "@/components/cost/module-forms";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { money, fmtDate } from "@/lib/utils";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const canSubmit = hasPerm(ctx, "expense.submit");
  const canApprove = hasPerm(ctx, "expense.approve");
  if (!canSubmit && !canApprove) return <Forbidden />;
  const sp = await searchParams;
  const view = canApprove ? str(sp.view) || "review" : "mine";
  const status = view === "review" ? "SUBMITTED" : str(sp.status);
  const [claims, opts, projects] = await Promise.all([listExpenses(ctx, { status, mine: view === "mine" }), costFormOpts(ctx), projectOptions(ctx)]);
  const rows = view === "review" ? claims.filter((c) => c.submittedById !== ctx.userId) : claims;
  const b = `/o/${ctx.org.slug}/expenses`;
  const s = ctx.settings;
  const receiptRule = Number(s.expenseReceiptRequiredAbove) > 0 ? `Required above ${money(s.expenseReceiptRequiredAbove, ctx.org.baseCurrency)}.` : "Required for every claim.";
  return (
    <div>
      <PageHeader title="Expense management" description={`Out-of-pocket expenses. Approved claims are posted to the spend ledger in ${ctx.org.baseCurrency} with the original amount and currency kept. Nobody can approve their own claim.`}
        actions={canSubmit && <ExpenseClaimDialog orgSlug={ctx.org.slug} currencies={opts.currencies} baseCurrency={ctx.org.baseCurrency} projects={projects} receiptRule={receiptRule} trigger={<Button size="sm"><Plus /> New claim</Button>} />} />
      {canApprove && <TabNav tabs={[{ href: `${b}?view=review`, label: "To review", match: "view=review" }, { href: `${b}?view=all`, label: "All visible claims", match: "view=all" }, ...(canSubmit ? [{ href: `${b}?view=mine`, label: "My claims", match: "view=mine" }] : [])]} />}
      {rows.length === 0 ? (
        <EmptyState icon={Wallet} title={view === "review" ? "Nothing waiting for your decision" : "No expense claims yet"} description={view === "review" ? "Claims from your team appear here when they are submitted." : "Submit a claim with its receipt; it goes to your department's approver."} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>#</TH><TH>Claim</TH>{view !== "mine" && <TH>Submitted by</TH>}<TH>Date</TH><TH>Category</TH><TH className="text-right">Amount</TH><TH className="text-right">{ctx.org.baseCurrency}</TH><TH>Status</TH></TR></THead>
            <TBody>{rows.map((c) => (
              <TR key={c.id}>
                <TD className="text-xs text-muted-foreground">{c.number}</TD>
                <TD><Link href={`${b}/${c.id}`} className="font-medium hover:underline">{c.title}</Link><div className="text-xs text-muted-foreground">{[c.merchant, c.department?.name, c.project && `${c.project.code}`].filter(Boolean).join(" · ")}</div></TD>
                {view !== "mine" && <TD className="text-sm">{c.submittedBy.name}</TD>}
                <TD className="text-sm">{fmtDate(c.expenseDate)}</TD>
                <TD className="text-sm">{CATEGORY_LABELS[c.category] || c.category}</TD>
                <TD className="text-right tabular-nums">{money(c.amount, c.currency)}</TD>
                <TD className="text-right tabular-nums text-muted-foreground">{money(c.baseAmount, ctx.org.baseCurrency)}</TD>
                <TD><ExpenseStatus status={c.status} auto={c.autoApproved} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
