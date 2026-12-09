import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { SimpleItem } from "../forms";
import { serialize } from "@/lib/utils";

export default async function StructurePage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) return <Forbidden />;
  const departments = await prisma.department.findMany({ where: { orgId: ctx.orgId }, include: { _count: { select: { memberships: true, spend: true } } }, orderBy: { name: "asc" } });
  const slug = ctx.org.slug;
  return (
    <Card className="max-w-3xl">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div><CardTitle>Departments</CardTitle><CardDescription>Spend, budgets, expense claims and department managers are scoped by department. Deleting a department keeps its records but leaves them unassigned.</CardDescription></div>
        <SimpleItem orgSlug={slug} kind="department" />
      </CardHeader>
      <CardContent>
        <ul className="divide-y">{departments.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            <span className="flex items-center gap-2">{d.name}<span className="text-xs text-muted-foreground">{d._count.memberships} members · {d._count.spend} transactions</span></span>
            <SimpleItem orgSlug={slug} kind="department" item={serialize(d)} />
          </li>
        ))}</ul>
        {departments.length === 0 && <p className="text-sm text-muted-foreground">No departments yet.</p>}
      </CardContent>
    </Card>
  );
}
