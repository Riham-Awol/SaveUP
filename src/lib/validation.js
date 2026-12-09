import { z } from "zod";

// ───────── primitives ─────────
export const str = (max = 200, msg = "Required") => z.string({ error: msg }).trim().min(1, msg).max(max);
export const optStr = (max = 5000) =>
  z.preprocess((v) => (v === undefined || v === null ? null : String(v).trim() || null), z.string().max(max).nullable());
export const id = z.string().min(1).max(64);
export const optId = z.preprocess((v) => (v ? String(v) : null), z.string().max(64).nullable());
export const ids = z.preprocess((v) => (Array.isArray(v) ? v.filter(Boolean) : v ? [v] : []), z.array(z.string().max(64)).max(100));

function toDate(v) {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : new Date(s);
  return d;
}
export const optDate = z.preprocess(toDate, z.date({ error: "Invalid date" }).nullable());
export const reqDate = z.preprocess(toDate, z.date({ error: "Date is required" }));
export const dateTime = z.preprocess((v) => (v ? new Date(v) : null), z.date({ error: "Invalid date/time" }));

export const money = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? "0" : String(v).replace(/,/g, "").trim()),
  z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter a valid non-negative amount (max 2 decimals)"),
);
export const positiveMoney = money.refine((v) => Number(v) > 0, "Amount must be greater than zero");
export const percent = z.preprocess((v) => (v === "" || v === undefined || v === null ? 0 : Number(v)), z.number().min(0).max(100));
export const optNumber = (min = 0, max = 1e6) =>
  z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().min(min).max(max).nullable());
export const int = (min = 0, max = 1e6) => z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().int().min(min).max(max));
export const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === 1 || v === "1", z.boolean());
export const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code");
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #4f46e5");
export const email = z.string().trim().toLowerCase().email("Enter a valid email").max(200);
export const tags = z.preprocess(
  (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((s) => String(s).trim()).filter(Boolean),
  z.array(z.string().max(40)).max(30),
);

const PRIORITY = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

// ───────── auth ─────────
export const password = z.string().min(8, "Password must be at least 8 characters").max(128).refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Password must contain letters and numbers");
export const registerSchema = z.object({ name: str(100), email, password, orgName: optStr(100), inviteToken: optStr(200) });
export const loginSchema = z.object({ email, password: z.string().min(1, "Password is required").max(128) });
export const mfaCodeSchema = z.object({ code: z.string().trim().min(6, "Enter the 6-digit code or a recovery code").max(20) });
export const mfaDisableSchema = z.object({ password: z.string().min(1).max(128), code: z.string().trim().min(6).max(20) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: str(200), password });
export const profileSchema = z.object({ name: str(100), title: optStr(100), phone: optStr(40), timezone: str(60) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const orgCreateSchema = z.object({ name: str(100), baseCurrency: currency.default("USD") });

// ───────── organization ─────────
export const orgSettingsSchema = z.object({
  name: str(100),
  email: optStr(200),
  phone: optStr(40),
  address: optStr(500),
  website: optStr(200),
  taxId: optStr(60),
  baseCurrency: currency,
  primaryColor: color,
  logoUrl: optStr(500).refine((v) => !v || /^https:\/\//.test(v) || v.startsWith("/api/files/"), "Logo must be an https URL"),
});
export const workflowSettingsSchema = z.object({
  budgetThresholds: z.preprocess(
    (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => Number(String(x).trim())).filter((x) => !Number.isNaN(x)),
    z.array(z.number().int().min(1).max(500)).min(1).max(10),
  ),
  expenseAutoApproveBelow: z.preprocess((v) => Number(v || 0), z.number().min(0).max(1e9)),
  expenseReceiptRequiredAbove: z.preprocess((v) => Number(v || 0), z.number().min(0).max(1e9)),
  requireMfa: bool,
});
export const inviteSchema = z.object({ email, roleId: id });
export const memberUpdateSchema = z.object({ membershipId: id, roleId: id, departmentId: optId, jobTitle: optStr(100), status: z.enum(["ACTIVE", "SUSPENDED"]) });
export const roleSchema = z.object({ id: optId, name: str(60), description: optStr(300), permissions: z.array(z.string().max(60)).max(100) });
export const departmentSchema = z.object({ id: optId, name: str(60) });
export const exchangeRateSchema = z.object({ currency, rateToBase: z.preprocess((v) => String(v).trim(), z.string().regex(/^\d{1,10}(\.\d{1,8})?$/, "Enter a positive rate").refine((v) => Number(v) > 0, "Rate must be positive")), effectiveDate: reqDate });


// ───────── reports ─────────
export const reportFilterSchema = z.object({ from: optDate, to: optDate, projectId: optId, departmentId: optId, category: z.string().regex(/^[A-Z_]{2,30}$/).optional(), supplierId: optId, q: z.string().max(100).optional() });
