import { hasPerm } from "@/lib/context";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { COST_REPORTS, costBuilders } from "@/server/cost/reports";

const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : "");

/**
 * Reports. Each returns { title, subtitle, columns:[{key,label,type}], rows, summary:[{label,value}] }.
 * Every report reads live database records through permission-scoped queries.
 */
export const REPORTS = { ...COST_REPORTS };

export function availableReports(ctx) {
  return Object.entries(REPORTS).filter(([, r]) => hasPerm(ctx, r.perm) || (r.perm === "cost.view" && hasPerm(ctx, "cost.view_all"))).map(([key, r]) => ({ key, ...r }));
}

export async function generateReport(ctx, key, filters = {}) {
  const def = REPORTS[key];
  if (!def) throw new NotFoundError("Unknown report.");
  if (!(hasPerm(ctx, def.perm) || (def.perm === "cost.view" && hasPerm(ctx, "cost.view_all")))) throw new ForbiddenError();
  const now = new Date();
  const from = filters.from || null;
  const to = filters.to || now;
  const range = `${from ? d(from) : "All time"} → ${d(to)}`;
  const base = { title: def.title, subtitle: `${ctx.org.name} · ${range}`, generatedAt: now.toISOString(), summary: [] };
  const out = await costBuilders[key](ctx, { ...filters, from, to }, now);
  return { ...base, ...out };
}
