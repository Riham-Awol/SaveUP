import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";
import { receiptFor } from "@/server/cost/expenses";
import { getObject } from "@/lib/storage";

/** Receipt download. Only the claimant and approvers who may see the claim get the file. */
export async function GET(req, { params }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const claim = await prisma.expenseClaim.findUnique({ where: { id }, select: { orgId: true } });
  if (!claim) return new Response("Not found", { status: 404 });
  const ctx = await loadOrgContext(session.userId, claim.orgId, { byId: true });
  if (!ctx || ctx.suspended) return new Response("Not found", { status: 404 });
  if (ctx.settings.requireMfa && !session.user.mfaEnabledAt) return new Response("Two-factor authentication required", { status: 403 });
  try {
    const file = await receiptFor(ctx, id);
    const buf = await getObject(file.receiptKey);
    if (!buf) return new Response("File missing from storage", { status: 410 });
    const inline = new URL(req.url).searchParams.get("inline") === "1";
    return new Response(buf, {
      headers: {
        "Content-Type": file.receiptMime,
        "Content-Length": String(buf.length),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.receiptName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
