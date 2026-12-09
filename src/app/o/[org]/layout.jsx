import { getOrgContext } from "@/lib/org-context";
import { prisma } from "@/lib/db";
import { buildNav } from "@/lib/nav";
import { hasPerm } from "@/lib/context";
import { Sidebar } from "@/components/app/shell";
import { Topbar } from "@/components/app/topbar";
import { costScope } from "@/server/cost/common";
import { pendingExpenseCount } from "@/server/cost/expenses";

export async function generateMetadata({ params }) {
  const { org } = await params;
  const o = await prisma.organization.findUnique({ where: { slug: org }, select: { name: true } });
  return { title: { default: o?.name || "CostIQ", template: `%s · ${o?.name || "CostIQ"}` } };
}

export default async function OrgLayout({ children, params }) {
  const { org: slug } = await params;
  const ctx = await getOrgContext(slug);
  const canCost = hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all");
  const [orgs, unread, pendingExpenses, costFindings] = await Promise.all([
    prisma.membership.findMany({ where: { userId: ctx.userId, status: "ACTIVE", org: { suspendedAt: null } }, include: { org: true } }),
    prisma.notification.count({ where: { userId: ctx.userId, orgId: ctx.orgId, readAt: null } }),
    hasPerm(ctx, "expense.approve") ? pendingExpenseCount(ctx) : 0,
    canCost ? prisma.costFinding.count({ where: costScope(ctx, { status: "OPEN" }) }) : 0,
  ]);
  const nav = buildNav(ctx, { pendingExpenses: pendingExpenses || null, costFindings: costFindings || null });
  const org = { name: ctx.org.name, slug: ctx.org.slug, logoUrl: ctx.org.logoUrl, isDemo: ctx.org.isDemo };
  return (
    <div style={{ "--brand": ctx.org.primaryColor }}>
      <Sidebar nav={nav} org={org}>
        <Topbar
          org={org}
          user={{ name: ctx.user.name, email: ctx.user.email, avatarColor: ctx.user.avatarColor, isSuperAdmin: ctx.user.isSuperAdmin }}
          orgs={orgs.map((m) => ({ name: m.org.name, slug: m.org.slug, isDemo: m.org.isDemo }))}
          unread={unread}
        />
        {ctx.org.isDemo && <div className="border-b border-champagne bg-champagne/30 px-4 py-1.5 text-center text-xs text-navy sm:px-6">Demo organization — every figure here is generated sample data, not real company spend.</div>}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </Sidebar>
    </div>
  );
}
