import "server-only";
import { getOrgContext } from "@/lib/org-context";
import { prisma } from "@/lib/db";

/** Resolve the org context for a page from its route params. */
export async function pageCtx(params) {
  const { org } = await params;
  return getOrgContext(org);
}

/** Parse YYYY-MM-DD search param into a UTC Date (end of day when `end`). */
export function dateParam(v, end = false) {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export const str = (v) => (typeof v === "string" && v.length < 200 ? v : undefined);

/** Project budgets, for filter dropdowns. */
export async function projectOptions(ctx, { includeArchived = false } = {}) {
  const ps = await prisma.project.findMany({ where: { orgId: ctx.orgId, ...(includeArchived ? {} : { archivedAt: null }) }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
  return ps.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
}

export async function memberOptions(ctx) {
  const ms = await prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE" }, include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } });
  return ms.map((m) => ({ value: m.userId, label: m.user.name }));
}
