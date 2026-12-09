import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { autoApproves, receiptRequired } from "@/lib/cost/rules";
import { validateUpload, sanitizeFilename, newStorageKey, putObject, deleteObject } from "@/lib/storage";
import { baseConverter, assertInOrg, seesAll } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });
const RECEIPT_TYPES = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

/**
 * Who sees which claims:
 * - everyone sees their own claims;
 * - approvers with cost.view_all see every claim;
 * - approvers without it see claims of their own department.
 */
export function expenseScope(ctx, extra = {}) {
  const base = { orgId: ctx.orgId, ...extra };
  if (hasPerm(ctx, "expense.approve")) {
    if (seesAll(ctx)) return base;
    return { ...base, OR: [{ submittedById: ctx.userId }, { departmentId: ctx.membership.departmentId || "__none__" }] };
  }
  return { ...base, submittedById: ctx.userId };
}

function canDecide(ctx, claim) {
  if (!hasPerm(ctx, "expense.approve")) return false;
  if (claim.submittedById === ctx.userId) return false; // never your own claim
  return seesAll(ctx) || (!!claim.departmentId && claim.departmentId === ctx.membership.departmentId);
}

async function approvers(orgId, departmentId, exceptUserId) {
  const rows = await prisma.membership.findMany({ where: { orgId, status: "ACTIVE", role: { permissions: { has: "expense.approve" } } }, include: { role: true } });
  return rows.filter((m) => m.userId !== exceptUserId && (m.role.permissions.includes("cost.view_all") || (departmentId && m.departmentId === departmentId))).map((m) => m.userId);
}

/** Post an approved claim to the spend ledger (original and base amounts kept). */
async function postToLedger(tx, claim, ctx) {
  const t = await tx.spendTransaction.create({
    data: {
      orgId: claim.orgId, date: claim.expenseDate, description: `Expense claim #${claim.number}: ${claim.title}${claim.merchant ? ` (${claim.merchant})` : ""}`,
      departmentId: claim.departmentId, projectId: claim.projectId, category: claim.category, amount: claim.amount, currency: claim.currency,
      baseAmount: claim.baseAmount, baseCurrency: ctx.org.baseCurrency, fxRate: claim.fxRate, reference: `EXP-${claim.number}`, source: "MANUAL", isDemo: claim.isDemo, createdById: ctx.userId,
    },
  });
  await tx.expenseClaim.update({ where: { id: claim.id }, data: { spendTransactionId: t.id } });
  return t;
}

/** Store a receipt after validating size, extension, MIME type and file signature. */
export async function storeReceipt(ctx, file) {
  const filename = sanitizeFilename(file.name);
  const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  if (!RECEIPT_TYPES.includes(ext)) throw new AppError("Receipts must be PDF, PNG, JPEG or WebP files.");
  const mimeType = validateUpload({ filename, mimeType: file.type, buffer: file.buffer });
  const key = newStorageKey(ctx.orgId, filename);
  await putObject(key, file.buffer, mimeType);
  return { receiptKey: key, receiptName: filename, receiptMime: mimeType };
}

export async function submitExpense(ctx, data, receipt = null) {
  requirePerm(ctx, "expense.submit");
  const departmentId = ctx.membership.departmentId || null;
  const projectId = await assertInOrg("project", ctx.orgId, data.projectId, "Project");
  const conv = await baseConverter(ctx.orgId, ctx.org.baseCurrency, data.expenseDate);
  const { baseAmount, fxRate } = conv.toBase(data.amount, data.currency);
  if (receiptRequired({ baseAmount, receiptRequiredAbove: ctx.settings.expenseReceiptRequiredAbove }) && !receipt) {
    throw new AppError(Number(ctx.settings.expenseReceiptRequiredAbove) > 0 ? `Attach a receipt for claims above ${ctx.settings.expenseReceiptRequiredAbove} ${ctx.org.baseCurrency}.` : "Attach a receipt.");
  }
  const stored = receipt ? await storeReceipt(ctx, receipt) : {};
  const auto = autoApproves({ baseAmount, autoApproveBelow: ctx.settings.expenseAutoApproveBelow });
  try {
    const claim = await prisma.$transaction(async (tx) => {
      const last = await tx.expenseClaim.findFirst({ where: { orgId: ctx.orgId }, orderBy: { number: "desc" }, select: { number: true } });
      const c = await tx.expenseClaim.create({
        data: {
          orgId: ctx.orgId, number: (last?.number || 0) + 1, submittedById: ctx.userId, departmentId, projectId, title: data.title, merchant: data.merchant,
          category: data.category, expenseDate: data.expenseDate, amount: data.amount, currency: data.currency, baseAmount, fxRate, notes: data.notes, ...stored,
          ...(auto ? { status: "APPROVED", autoApproved: true, decidedAt: new Date(), decisionNote: `Approved automatically (at or below ${ctx.settings.expenseAutoApproveBelow} ${ctx.org.baseCurrency})` } : {}),
        },
      });
      await audit(ctx, tx, { action: "expense.submit", entityType: "ExpenseClaim", entityId: c.id, summary: `Submitted expense claim #${c.number} "${c.title}" ${c.amount} ${c.currency}${auto ? " (auto-approved)" : ""}` });
      if (auto) await postToLedger(tx, c, ctx);
      return c;
    });
    if (!auto) await notify(prisma, { orgId: ctx.orgId, userIds: await approvers(ctx.orgId, departmentId, ctx.userId), type: "EXPENSE", title: `Expense claim #${claim.number} to review: ${claim.title}`, body: `${ctx.user.name} · ${claim.amount} ${claim.currency}`, link: `/o/${ctx.org.slug}/expenses/${claim.id}` });
    return claim;
  } catch (e) {
    if (stored.receiptKey) await deleteObject(stored.receiptKey).catch(() => {});
    throw e;
  }
}

export async function decideExpense(ctx, { id, decision, note }) {
  requirePerm(ctx, "expense.approve");
  const claim = await prisma.expenseClaim.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!claim) throw new NotFoundError("Expense claim not found.");
  if (claim.submittedById === ctx.userId) throw new ForbiddenError("You cannot approve or reject your own expense claim.");
  if (!canDecide(ctx, claim)) throw new ForbiddenError("This claim belongs to another department.");
  if (claim.status !== "SUBMITTED") throw new AppError("Only submitted claims can be decided.");
  if (decision === "REJECTED" && !note) throw new AppError("Give a reason when rejecting a claim.");
  const updated = await prisma.$transaction(async (tx) => {
    const r = await tx.expenseClaim.updateMany({ where: { id, status: "SUBMITTED" }, data: { status: decision, decidedById: ctx.userId, decidedAt: new Date(), decisionNote: note || null } });
    if (!r.count) throw new AppError("This claim was already decided.");
    const c = await tx.expenseClaim.findUnique({ where: { id } });
    if (decision === "APPROVED") await postToLedger(tx, c, ctx);
    await audit(ctx, tx, { action: `expense.${decision.toLowerCase()}`, entityType: "ExpenseClaim", entityId: id, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} expense claim #${c.number} "${c.title}"${note ? `: ${note}` : ""}` });
    return c;
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: [claim.submittedById], type: "EXPENSE", title: `Expense claim #${claim.number} ${decision === "APPROVED" ? "approved" : "rejected"}`, body: note || null, link: `/o/${ctx.org.slug}/expenses/${claim.id}` });
  return updated;
}

export async function withdrawExpense(ctx, id) {
  const claim = await prisma.expenseClaim.findFirst({ where: { id, orgId: ctx.orgId, submittedById: ctx.userId } });
  if (!claim) throw new NotFoundError("Expense claim not found.");
  const r = await prisma.expenseClaim.updateMany({ where: { id, status: "SUBMITTED" }, data: { status: "WITHDRAWN" } });
  if (!r.count) throw new AppError("Only claims still awaiting a decision can be withdrawn.");
  await audit(ctx, prisma, { action: "expense.withdraw", entityType: "ExpenseClaim", entityId: id, summary: `Withdrew expense claim #${claim.number}` });
}

export async function listExpenses(ctx, { status, mine } = {}) {
  const where = expenseScope(ctx, { ...(status ? { status } : {}), ...(mine ? { submittedById: ctx.userId } : {}) });
  return prisma.expenseClaim.findMany({ where, orderBy: { createdAt: "desc" }, take: 500, include: { submittedBy: { select: { name: true } }, department: { select: { name: true } }, project: { select: { code: true, name: true } } } });
}

export async function getExpense(ctx, id) {
  const c = await prisma.expenseClaim.findFirst({ where: expenseScope(ctx, { id }), include: { submittedBy: { select: { name: true, email: true } }, decidedBy: { select: { name: true } }, department: { select: { name: true } }, project: { select: { code: true, name: true } }, spendTransaction: { select: { id: true } } } });
  if (!c) throw new NotFoundError("Expense claim not found.");
  return { ...c, canDecide: c.status === "SUBMITTED" && canDecide(ctx, c), canWithdraw: c.status === "SUBMITTED" && c.submittedById === ctx.userId };
}

/** Claims waiting for a decision this member can make. */
export async function pendingExpenseCount(ctx) {
  if (!hasPerm(ctx, "expense.approve")) return 0;
  return prisma.expenseClaim.count({ where: { orgId: ctx.orgId, status: "SUBMITTED", submittedById: { not: ctx.userId }, ...(seesAll(ctx) ? {} : { departmentId: ctx.membership.departmentId || "__none__" }) } });
}

/** Receipt file for a claim the member may see (used by the download route). */
export async function receiptFor(ctx, id) {
  const c = await prisma.expenseClaim.findFirst({ where: expenseScope(ctx, { id }), select: { receiptKey: true, receiptName: true, receiptMime: true } });
  if (!c?.receiptKey) throw new NotFoundError();
  return c;
}
