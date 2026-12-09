import { hasPerm } from "@/lib/context";

/** Sidebar navigation filtered by the member's permissions (the server re-checks every page and action). */
export function buildNav(ctx, counts = {}) {
  const base = `/o/${ctx.org.slug}`;
  const c = `${base}/cost`;
  const can = (p) => hasPerm(ctx, p);
  const cost = can("cost.view") || can("cost.view_all");
  const all = can("cost.view_all");
  const groups = [
    {
      label: "Overview",
      items: [
        cost && { href: c, label: "Executive dashboard", icon: "LayoutDashboard", exact: true },
        cost && { href: `${c}/intelligence`, label: "Cost intelligence", icon: "ChartPie" },
        cost && { href: `${c}/assistant`, label: "AI assistant", icon: "Sparkles" },
      ],
    },
    {
      label: "Spend",
      items: [
        cost && { href: `${base}/departments`, label: "Departments", icon: "Building2" },
        cost && { href: `${c}/spend`, label: "Spend ledger", icon: "ReceiptText" },
        (can("expense.submit") || can("expense.approve")) && { href: `${base}/expenses`, label: "Expenses", icon: "Wallet", badge: counts.pendingExpenses },
        cost && { href: `${c}/projects`, label: "Project budgets", icon: "FolderKanban" },
        cost && { href: `${c}/budgets`, label: "Budgets", icon: "Target" },
      ],
    },
    {
      label: "Savings",
      items: [
        cost && { href: `${c}/leakage`, label: "Cost leakage", icon: "SearchCheck", badge: counts.costFindings },
        cost && { href: `${c}/opportunities`, label: "Savings opportunities", icon: "BadgeDollarSign" },
        cost && { href: `${c}/verification`, label: "Savings verification", icon: "ShieldCheck" },
      ],
    },
    {
      label: "Areas",
      items: [
        cost && { href: `${c}/saas`, label: "IT & SaaS", icon: "Laptop" },
        cost && { href: `${c}/procurement`, label: "Procurement", icon: "ShoppingCart" },
        cost && all && { href: `${c}/suppliers`, label: "Suppliers", icon: "Truck" },
        cost && { href: `${c}/invoices`, label: "Supplier invoices", icon: "FileText" },
        cost && all && { href: `${c}/workforce`, label: "HR cost intelligence", icon: "Users" },
        cost && { href: `${c}/marketing`, label: "Marketing", icon: "Megaphone" },
        cost && all && { href: `${c}/operations`, label: "Operations", icon: "Factory" },
      ],
    },
    {
      label: "Data & automation",
      items: [
        (can("report.view") || can("report.financial")) && { href: `${base}/reports`, label: "Reports", icon: "FileBarChart" },
        can("cost.manage") && all && { href: `${c}/imports`, label: "Imports", icon: "Upload" },
        can("integration.manage") && { href: `${base}/settings/integrations`, label: "Integrations", icon: "Plug" },
        can("automation.manage") && { href: `${c}/automation`, label: "Automation rules", icon: "Workflow" },
      ],
    },
    {
      label: "Administration",
      items: [
        can("member.manage") && { href: `${base}/settings/members`, label: "Team", icon: "UserPlus" },
        can("role.manage") && { href: `${base}/settings/roles`, label: "Roles & permissions", icon: "KeyRound" },
        can("audit.view") && { href: `${base}/audit`, label: "Audit log", icon: "ScrollText" },
        { href: `${base}/settings`, label: "Settings", icon: "Settings", exact: true },
        can("billing.manage") && { href: `${base}/settings/billing`, label: "Plan & billing", icon: "CreditCard" },
      ],
    },
  ];
  return groups.map((g) => ({ ...g, items: g.items.filter(Boolean) })).filter((g) => g.items.length);
}
