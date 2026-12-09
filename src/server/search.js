import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { costScope, seesAll } from "@/server/cost/common";
import { expenseScope } from "@/server/cost/expenses";

/**
 * Global search across records the member may see. Cost records follow the
 * same department scope as every other cost query; expense claims are limited
 * to the member's own claims unless they can approve claims.
 */
export async function globalSearch(ctx, q) {
  const term = String(q || "").trim().slice(0, 100);
  if (term.length < 2) return [];
  const c = { contains: term, mode: "insensitive" };
  const slug = ctx.org.slug;
  const cost = hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all");
  const num = /^\d+$/.test(term.replace(/^#/, "")) ? Number(term.replace(/^#/, "")) : null;
  const [suppliers, invoices, pos, subs, opps, projects, expenses] = await Promise.all([
    cost && seesAll(ctx) ? prisma.supplier.findMany({ where: { orgId: ctx.orgId, deletedAt: null, OR: [{ name: c }, { taxId: c }] }, take: 6 }) : [],
    cost ? prisma.supplierInvoice.findMany({ where: costScope(ctx, { OR: [{ invoiceNumber: c }, { supplier: { name: c } }] }), include: { supplier: { select: { name: true } } }, take: 6 }) : [],
    cost ? prisma.purchaseOrder.findMany({ where: costScope(ctx, { OR: [{ number: c }, { supplier: { name: c } }] }), include: { supplier: { select: { name: true } } }, take: 5 }) : [],
    cost ? prisma.subscription.findMany({ where: costScope(ctx, { OR: [{ name: c }, { vendor: c }] }), take: 5 }) : [],
    cost ? prisma.savingsOpportunity.findMany({ where: costScope(ctx, { OR: [{ title: c }, ...(num ? [{ number: num }] : [])] }), take: 5 }) : [],
    cost ? prisma.project.findMany({ where: { orgId: ctx.orgId, ...(seesAll(ctx) ? {} : { departmentId: ctx.membership.departmentId || "__none__" }), OR: [{ name: c }, { code: c }] }, take: 5 }) : [],
    hasPerm(ctx, "expense.submit") || hasPerm(ctx, "expense.approve")
      ? prisma.expenseClaim.findMany({ where: { AND: [expenseScope(ctx), { OR: [{ title: c }, { merchant: c }] }] }, take: 5 })
      : [],
  ]);
  return [
    ...suppliers.map((s) => ({ type: "Supplier", title: s.name, href: `/o/${slug}/cost/suppliers/${s.id}` })),
    ...invoices.map((i) => ({ type: "Invoice", title: `${i.invoiceNumber} · ${i.supplier.name}`, href: `/o/${slug}/cost/invoices/${i.id}` })),
    ...pos.map((p) => ({ type: "PO", title: `${p.number} · ${p.supplier.name}`, href: `/o/${slug}/cost/procurement/${p.id}` })),
    ...subs.map((s) => ({ type: "Subscription", title: `${s.name} (${s.vendor})`, href: `/o/${slug}/cost/saas/${s.id}` })),
    ...opps.map((o) => ({ type: "Savings", title: `#${o.number} · ${o.title}`, href: `/o/${slug}/cost/opportunities/${o.id}` })),
    ...projects.map((p) => ({ type: "Project", title: `${p.code} · ${p.name}`, href: `/o/${slug}/cost/projects/${p.id}` })),
    ...expenses.map((e) => ({ type: "Expense", title: e.title, href: `/o/${slug}/expenses/${e.id}` })),
  ];
}
