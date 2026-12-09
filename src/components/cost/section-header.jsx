"use client";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/ui/misc";

const SECTIONS = [
  ["/intelligence", "Cost intelligence", "Where the money goes: categories, suppliers, departments and month-on-month changes."],
  ["/spend", "Spend ledger", "Every recorded cost with its original amount and currency, and the converted base amount with the rate used."],
  ["/leakage", "Cost leakage", "Findings from the detection rules. Each shows its evidence and confidence; nothing is treated as fraud automatically."],
  ["/opportunities", "Savings opportunities", "Estimated savings until verified. Estimates are never reported as actual savings."],
  ["/verification", "Savings verification", "Realized savings must be evidenced and verified by someone other than the person responsible."],
  ["/saas", "IT & SaaS optimization", "Subscriptions, seats and license activity. Activity comes only from integrations or imported evidence."],
  ["/procurement", "Procurement", "Purchase orders, approvals and goods receipts."],
  ["/invoices", "Invoice management", "Supplier invoices with three-way matching against orders and receipts."],
  ["/suppliers", "Suppliers", "Supplier spend, price history and concentration."],
  ["/budgets", "Budgets", "Department, branch and category budgets against actual spend."],
  ["/projects", "Project budgets", "Project budgets against the spend and purchase orders charged to them."],
  ["/workforce", "HR cost intelligence", "Workforce cost from the employee register. Aggregates only: no individual rankings or employment recommendations."],
  ["/marketing", "Marketing intelligence", "Campaign spend, and return only where revenue or conversion data has been recorded."],
  ["/operations", "Operations", "Branch, facility, logistics and utility costs."],
  ["/imports", "Imports", "CSV and Excel imports with a preview before anything is saved."],
  ["/assistant", "AI assistant", "Answers from your own records, with the evidence behind each figure."],
  ["/automation", "Automation rules", "What happens automatically when the detection rules find something."],
];

export function CostSectionHeader({ base, badges }) {
  const path = usePathname().slice(base.length);
  const hit = SECTIONS.find(([p]) => path === p || path.startsWith(`${p}/`));
  const [, title, description] = hit || [null, "Executive dashboard", "Company spend, leakage and savings at a glance."];
  // Detail and form pages render their own headers.
  if (hit && path !== hit[0]) return badges ? <div className="mb-3 flex flex-wrap gap-2">{badges}</div> : null;
  return <PageHeader title={title} description={description}>{badges && <div className="mt-2 flex flex-wrap gap-2">{badges}</div>}</PageHeader>;
}
