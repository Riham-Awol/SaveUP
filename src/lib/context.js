import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";
import { ALL_PERMISSIONS } from "@/lib/permissions";

/**
 * Build the authorization context for a user inside an organization.
 * Pure DB lookup (no cookies) so it can be used by tests and background jobs.
 * Returns null when the user is not an active member.
 */
export async function loadOrgContext(userId, orgSlugOrId, { byId = false } = {}) {
  const org = await prisma.organization.findUnique({ where: byId ? { id: orgSlugOrId } : { slug: orgSlugOrId } });
  if (!org) return null;
  const membership = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId: org.id, userId } },
    include: { role: true, user: true },
  });
  if (!membership || membership.status !== "ACTIVE" || membership.user.disabledAt) return null;
  // The owner always holds every permission, including those added by later modules.
  const perms = new Set(membership.role.key === "OWNER" ? ALL_PERMISSIONS : membership.role.permissions);
  return {
    user: membership.user,
    userId,
    org,
    orgId: org.id,
    settings: { ...DEFAULT_ORG_SETTINGS, ...(org.settings || {}) },
    membership,
    role: membership.role,
    perms,
    suspended: !!org.suspendedAt,
  };
}

export function hasPerm(ctx, perm) {
  return ctx.perms.has(perm);
}

export function requirePerm(ctx, ...perms) {
  for (const p of perms) if (!ctx.perms.has(p)) throw new ForbiddenError();
}

export function requireAnyPerm(ctx, ...perms) {
  if (!perms.some((p) => ctx.perms.has(p))) throw new ForbiddenError();
}

/** Is `userId` an active member of the context organization? */
export async function assertMember(ctx, userId) {
  if (!userId) return null;
  const m = await prisma.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } }, });
  if (!m || m.status !== "ACTIVE") throw new ForbiddenError("User is not an active member of this organization.");
  return m;
}
