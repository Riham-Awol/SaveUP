import { redirect } from "next/navigation";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Forbidden } from "@/components/app/forbidden";

/** Landing page after sign-in: the executive dashboard, or the member's expenses when they have no cost access. */
export default async function DashboardRedirect({ params }) {
  const ctx = await pageCtx(params);
  if (hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all")) redirect(`/o/${ctx.org.slug}/cost`);
  if (hasPerm(ctx, "expense.submit") || hasPerm(ctx, "expense.approve")) redirect(`/o/${ctx.org.slug}/expenses`);
  if (hasPerm(ctx, "settings.manage")) redirect(`/o/${ctx.org.slug}/settings`);
  return <Forbidden />;
}
