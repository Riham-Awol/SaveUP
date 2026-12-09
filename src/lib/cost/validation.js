import { z } from "zod";
import { str, optStr, id, optId, optDate, reqDate, money, positiveMoney, bool, currency, email, int, optNumber } from "@/lib/validation";
import { SPEND_CATEGORIES } from "./imports";

const category = z.enum(SPEND_CATEGORIES);
const optCategory = z.preprocess((v) => (v ? v : null), category.nullable());
const qty = z.preprocess((v) => String(v ?? "").trim(), z.string().regex(/^\d{1,10}(\.\d{1,3})?$/, "Invalid quantity").refine((v) => Number(v) > 0, "Quantity must be > 0"));
const qty0 = z.preprocess((v) => (v === "" || v === undefined || v === null ? "0" : String(v).trim()), z.string().regex(/^\d{1,10}(\.\d{1,3})?$/, "Invalid quantity"));
/** Signed amount (refunds/credits may be negative). */
const signedMoney = z.preprocess((v) => String(v ?? "").replace(/,/g, "").trim(), z.string().regex(/^-?\d{1,15}(\.\d{1,2})?$/, "Enter a valid amount (max 2 decimals)"));
const optMoney = z.preprocess((v) => (v === "" || v === undefined || v === null ? undefined : String(v).replace(/,/g, "").trim()), z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter a valid amount").optional());

export const supplierSchema = z.object({ id: optId, name: str(200), taxId: optStr(60), email: z.preprocess((v) => v || null, email.nullable()), phone: optStr(40), category: category.default("OTHER"), paymentTerms: optStr(100), rating: optNumber(1, 5), notes: optStr(2000) });
export const mergeSuppliersSchema = z.object({ keepId: id, mergeIds: z.array(id).min(1).max(20) });
export const branchSchema = z.object({ id: optId, name: str(120), code: optStr(20), city: optStr(80), country: optStr(80), areaSqm: z.preprocess((v) => (v === "" || v == null ? null : String(v)), z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Invalid area").nullable()) });
export const employeeSchema = z.object({ id: optId, name: str(120), email, departmentId: optId, branchId: optId, employmentType: z.enum(["EMPLOYEE", "CONTRACTOR"]).default("EMPLOYEE"), status: z.enum(["ACTIVE", "TERMINATED"]).default("ACTIVE"), terminatedAt: optDate });
export const transactionSchema = z.object({ id: optId, date: reqDate, description: str(300), amount: signedMoney, currency, supplierId: optId, departmentId: optId, branchId: optId, projectId: optId, category: category.default("OTHER"), isOneTime: bool.default(false), reference: optStr(100) });
export const deleteWithReason = z.object({ id, reason: str(500, "A reason is required") });
export const subscriptionSchema = z.object({ id: optId, name: str(150), vendor: str(150), functionTag: optStr(60), departmentId: optId, supplierId: optId, ownerEmail: z.preprocess((v) => v || null, email.nullable()), plan: optStr(80), billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"), cost: positiveMoney, currency, seatsPurchased: int(0, 1000000).default(0), renewalDate: optDate, autoRenew: bool.default(true) });
export const licenseSchema = z.object({ subscriptionId: id, email, name: optStr(120), lastActiveAt: optDate });
export const budgetSchema = z.object({ id: optId, name: str(150), departmentId: optId, branchId: optId, category: optCategory, periodStart: reqDate, periodEnd: reqDate, amount: positiveMoney });

const poItem = z.object({ description: str(300), quantity: qty, unitPrice: money });
export const purchaseOrderSchema = z.object({ id: optId, supplierId: id, departmentId: optId, projectId: optId, orderDate: reqDate, currency, notes: optStr(2000), items: z.array(poItem).min(1, "Add at least one item").max(200) });
export const decisionSchema = z.object({ id, decision: z.enum(["APPROVED", "REJECTED"]), note: optStr(1000) });
export const receiptSchema = z.object({ purchaseOrderId: id, receivedAt: reqDate, note: optStr(1000), items: z.array(z.object({ purchaseOrderItemId: id, quantityReceived: qty0 })).min(1).max(200) });
const invItem = z.object({ description: str(300), purchaseOrderItemId: optId, quantity: qty, unitPrice: money, taxPct: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().min(0).max(100)), lineTotal: optMoney });
export const supplierInvoiceSchema = z.object({ supplierId: id, purchaseOrderId: optId, departmentId: optId, invoiceNumber: str(60), invoiceDate: reqDate, dueDate: optDate, currency, subtotal: optMoney, taxTotal: optMoney, total: optMoney, allowDuplicate: bool.default(false), items: z.array(invItem).min(1, "Add at least one line").max(200) });
export const paidSchema = z.object({ id, paidAt: reqDate, category: optCategory });

export const importTypeSchema = z.enum(["TRANSACTIONS", "SUPPLIERS", "SUBSCRIPTIONS", "LICENSES", "EMPLOYEES", "BUDGETS"]);
export const commitImportSchema = z.object({ id, includeDuplicates: bool.default(false) });

const level = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const opportunitySchema = z.object({
  id: optId, title: str(200), description: str(5000), departmentId: optId, category: category.default("OTHER"),
  targetType: z.preprocess((v) => v || null, z.enum(["Subscription", "Supplier", "Category"]).nullable()), targetId: optId, evidence: optStr(5000),
  currentMonthlyCost: money, estimatedMonthlySavings: money, estimatedOneTimeSavings: money, estimatedImplementationCost: money,
  confidence: int(0, 100).default(50), risk: level.default("LOW"), difficulty: level.default("LOW"), recommendedAction: str(2000), ownerId: optId, reviewDate: optDate,
});
export const transitionSchema = z.object({ id, to: z.enum(["UNDER_REVIEW", "APPROVED", "REJECTED", "IN_PROGRESS", "IMPLEMENTED", "CLOSED"]), reason: optStr(1000) });
export const commentSchema = z.object({ id, comment: str(2000) });
export const convertFindingSchema = z.object({ findingId: id, ownerId: optId });
export const dismissSchema = z.object({ id, reason: str(1000, "A reason is required") });
export const verificationSchema = z.object({
  opportunityId: id, method: z.enum(["SPEND_COMPARISON", "MANUAL_EVIDENCE"]),
  baselineStart: reqDate, baselineEnd: reqDate, verifyStart: reqDate, verifyEnd: reqDate,
  baselineMonthly: optMoney, actualMonthly: optMoney, volumeFactor: z.preprocess((v) => (v === "" || v == null ? 1 : Number(v)), z.number().positive().max(100)),
  oneTimeSavings: money, implementationCost: money, evidence: optStr(5000),
}).refine((d) => d.method === "SPEND_COMPARISON" || (d.baselineMonthly !== undefined && d.actualMonthly !== undefined), { message: "Enter baseline and actual monthly cost", path: ["baselineMonthly"] });
export const verificationDecisionSchema = z.object({ id, decision: z.enum(["VERIFIED", "REJECTED"]), note: optStr(1000) });

// ───────── expense claims ─────────
export const expenseClaimSchema = z.object({
  title: str(200), merchant: optStr(150), category: category.default("TRAVEL"), expenseDate: reqDate,
  amount: positiveMoney, currency, projectId: optId, notes: optStr(2000),
}).refine((d) => d.expenseDate <= new Date(Date.now() + 86400000), { message: "The expense date cannot be in the future", path: ["expenseDate"] });

// ───────── project budgets ─────────
export const projectSchema = z.object({
  id: optId, name: str(150), code: str(20).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"), description: optStr(2000),
  departmentId: optId, ownerId: optId, status: z.enum(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"]).default("ACTIVE"),
  budget: money, startDate: optDate, endDate: optDate,
}).refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, { message: "End date must be after the start date", path: ["endDate"] });

// ───────── marketing ─────────
const optInt = z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().int().min(0).max(1e9).nullable());
export const campaignSchema = z.object({
  id: optId, name: str(150), channel: str(80), departmentId: optId, status: z.enum(["PLANNED", "ACTIVE", "PAUSED", "ENDED"]).default("ACTIVE"),
  budget: money, startDate: reqDate, endDate: optDate, notes: optStr(2000),
}).refine((d) => !d.endDate || d.endDate >= d.startDate, { message: "End date must be after the start date", path: ["endDate"] });
export const campaignResultSchema = z.object({
  campaignId: id, periodStart: reqDate, periodEnd: reqDate, leads: optInt, conversions: optInt,
  revenue: z.preprocess((v) => (v === "" || v === undefined || v === null ? null : String(v).replace(/,/g, "").trim()), z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter a valid amount").nullable()),
  note: optStr(1000),
}).refine((d) => d.periodEnd >= d.periodStart, { message: "Period end must be after its start", path: ["periodEnd"] })
  .refine((d) => d.leads !== null || d.conversions !== null || d.revenue !== null, { message: "Record at least one of leads, conversions or revenue", path: ["leads"] });
export const linkSpendSchema = z.object({ campaignId: id, transactionIds: z.array(id).min(1).max(500) });
