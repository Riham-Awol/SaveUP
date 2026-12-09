import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { CostSectionHeader } from "@/components/cost/section-header";
import { prisma } from "@/lib/db";

export const metadata = { title: "Cost intelligence" };

export default async function CostLayout({ children, params }) {
  const ctx = await pageCtx(params);
  if (!(hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all"))) return <Forbidden />;
  const all = hasPerm(ctx, "cost.view_all");
  const deptName = !all && ctx.membership.departmentId ? (await prisma.department.findUnique({ where: { id: ctx.membership.departmentId }, select: { name: true } }))?.name : null;
  const badges = !all ? <Badge tone="blue">Showing {deptName ? `the ${deptName} department` : "your department"} only</Badge> : null;
  return (
    <div>
      <CostSectionHeader base={`/o/${ctx.org.slug}/cost`} badges={badges} />
      <p className="sr-only">Figures are in {ctx.org.baseCurrency}; original amounts and currencies are always kept.</p>
      {children}
    </div>
  );
}
