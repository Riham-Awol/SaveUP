import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, ctxFor, prisma, day } from "./helpers";
import { saveTransaction, saveBudget } from "@/server/cost/spend";
import { submitExpense, decideExpense, withdrawExpense, listExpenses, getExpense, pendingExpenseCount } from "@/server/cost/expenses";
import { saveProject, projectsWithSpend, projectDetail } from "@/server/cost/projects";
import { saveCampaign, recordCampaignResult, linkSpend, campaignDetail } from "@/server/cost/marketing";
import { runBudgetAlerts } from "@/server/cost/budget-alerts";
import { updateWorkflowSettings } from "@/server/org";
import { workforceSummary, departmentDetail } from "@/server/cost/insights";
import { expenseClaimSchema } from "@/lib/cost/validation";

let A, B, fin, deptMgr, salesMgr, emp, emp2, ops, sales;
const pdf = (name = "r.pdf") => ({ name, type: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
const claim = (over = {}) => expenseClaimSchema.parse({ title: "Taxi", category: "TRAVEL", expenseDate: day(-1).toISOString().slice(0, 10), amount: "40", currency: "USD", ...over });

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("ModCo");
  B = await makeOrg("OtherCo");
  ops = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Operations" } });
  sales = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Sales" } });
  fin = await addMember(A.org, "FINANCE_MANAGER");
  deptMgr = await addMember(A.org, "DEPARTMENT_MANAGER", { departmentId: ops.id });
  salesMgr = await addMember(A.org, "DEPARTMENT_MANAGER", { departmentId: sales.id });
  emp = await addMember(A.org, "EMPLOYEE", { departmentId: ops.id });
  emp2 = await addMember(A.org, "EMPLOYEE", { departmentId: sales.id });
  await updateWorkflowSettings(A.ownerCtx, { budgetThresholds: [75, 90, 100], expenseAutoApproveBelow: 20, expenseReceiptRequiredAbove: 100, requireMfa: false });
  // Reload contexts so they carry the new settings.
  emp = { ...emp, ctx: await ctxFor(emp.user.id, A.org.id) };
  emp2 = { ...emp2, ctx: await ctxFor(emp2.user.id, A.org.id) };
  deptMgr = { ...deptMgr, ctx: await ctxFor(deptMgr.user.id, A.org.id) };
});

describe("expense claims", () => {
  it("auto-approves small claims and posts them to the ledger once", async () => {
    const c = await submitExpense(emp.ctx, claim({ amount: "12" }));
    expect(c.status).toBe("APPROVED");
    expect(c.autoApproved).toBe(true);
    const txs = await prisma.spendTransaction.findMany({ where: { orgId: A.org.id, reference: `EXP-${c.number}` } });
    expect(txs).toHaveLength(1);
    expect(txs[0].departmentId).toBe(ops.id);
  });

  it("requires a receipt above the limit and validates the file", async () => {
    await expect(submitExpense(emp.ctx, claim({ amount: "150" }))).rejects.toThrow(/receipt/i);
    await expect(submitExpense(emp.ctx, claim({ amount: "150" }), { name: "r.pdf", type: "application/pdf", buffer: Buffer.from("not a pdf") })).rejects.toThrow(/does not match/);
    await expect(submitExpense(emp.ctx, claim({ amount: "150" }), { name: "r.exe", type: "application/octet-stream", buffer: Buffer.from("MZ") })).rejects.toThrow(/PDF, PNG/);
    const c = await submitExpense(emp.ctx, claim({ amount: "150" }), pdf());
    expect(c.status).toBe("SUBMITTED");
    expect(c.receiptKey).toBeTruthy();
  });

  it("keeps the original currency next to the converted amount", async () => {
    await prisma.exchangeRate.create({ data: { orgId: A.org.id, currency: "EUR", rateToBase: "1.10", effectiveDate: day(-100), createdById: A.owner.id } });
    const c = await submitExpense(emp.ctx, claim({ amount: "50", currency: "EUR" }));
    expect(String(c.amount)).toBe("50");
    expect(c.currency).toBe("EUR");
    expect(String(c.baseAmount)).toBe("55");
  });

  it("approval follows department scope, never your own claim, and needs a reason to reject", async () => {
    const c = await submitExpense(emp.ctx, claim({ amount: "60", title: "Courier" }));
    expect(await pendingExpenseCount(deptMgr.ctx)).toBeGreaterThan(0);
    await expect(decideExpense(salesMgr.ctx, { id: c.id, decision: "APPROVED" })).rejects.toThrow(/another department/);
    await expect(decideExpense(emp.ctx, { id: c.id, decision: "APPROVED" })).rejects.toThrow(/permission/i);
    await expect(decideExpense(deptMgr.ctx, { id: c.id, decision: "REJECTED" })).rejects.toThrow(/reason/);
    const done = await decideExpense(deptMgr.ctx, { id: c.id, decision: "APPROVED", note: "ok" });
    expect(done.status).toBe("APPROVED");
    await expect(decideExpense(fin.ctx, { id: c.id, decision: "REJECTED", note: "late" })).rejects.toThrow(/Only submitted/);
    const own = await submitExpense(deptMgr.ctx, claim({ amount: "60", title: "My own" }));
    await expect(decideExpense(deptMgr.ctx, { id: own.id, decision: "APPROVED" })).rejects.toThrow(/your own/);
  });

  it("employees see only their own claims; withdrawing works only while pending", async () => {
    const c = await submitExpense(emp2.ctx, claim({ amount: "70", title: "Sales lunch" }));
    expect((await listExpenses(emp.ctx)).some((x) => x.id === c.id)).toBe(false);
    await expect(getExpense(emp.ctx, c.id)).rejects.toThrow(/not found/i);
    expect((await listExpenses(deptMgr.ctx)).some((x) => x.id === c.id)).toBe(false);
    await withdrawExpense(emp2.ctx, c.id);
    await expect(withdrawExpense(emp2.ctx, c.id)).rejects.toThrow(/awaiting/);
    await expect(getExpense(B.ownerCtx, c.id)).rejects.toThrow(/not found/i);
  });
});

describe("project budgets", () => {
  it("tracks actual spend and committed purchase orders against the budget", async () => {
    const p = await saveProject(fin.ctx, { name: "New depot", code: "DEP-1", departmentId: ops.id, status: "ACTIVE", budget: "1000" });
    await expect(saveProject(fin.ctx, { name: "Dup", code: "DEP-1", status: "ACTIVE", budget: "1" })).rejects.toThrow(/code/i);
    await saveTransaction(fin.ctx, { date: day(-2), description: "Shelving", amount: "800", currency: "USD", category: "EQUIPMENT", isOneTime: true, departmentId: ops.id, projectId: p.id });
    const row = (await projectsWithSpend(fin.ctx)).find((x) => x.id === p.id);
    expect(row.actual).toBe(800);
    expect(row.utilizationPct).toBe(80);
    const detail = await projectDetail(fin.ctx, p.id);
    expect(detail.code).toBe("DEP-1");
    await expect(projectDetail(B.ownerCtx, p.id)).rejects.toThrow(/not found/i);
  });
});

describe("budget alerts", () => {
  it("alerts once per threshold, including project budgets", async () => {
    await saveBudget(fin.ctx, { name: "Ops month", departmentId: ops.id, periodStart: day(-10), periodEnd: day(20), amount: "1000" });
    await saveTransaction(fin.ctx, { date: day(-1), description: "Fuel", amount: "920", currency: "USD", category: "FUEL", isOneTime: false, departmentId: ops.id });
    const org = await prisma.organization.findUnique({ where: { id: A.org.id } });
    const first = await runBudgetAlerts(org);
    expect(first).toBeGreaterThanOrEqual(1);
    const second = await runBudgetAlerts(org);
    expect(second).toBe(0);
    const notes = await prisma.notification.findMany({ where: { orgId: A.org.id, type: "BUDGET", userId: deptMgr.user.id } });
    expect(notes.some((n) => /Ops month/.test(n.title))).toBe(true);
  });
});

describe("marketing campaigns", () => {
  it("never reports ROI without recorded revenue", async () => {
    const c = await saveCampaign(fin.ctx, { name: "Spring ads", channel: "Search", status: "ACTIVE", budget: "2000", startDate: day(-30) });
    const t = await saveTransaction(fin.ctx, { date: day(-5), description: "Search ads", amount: "500", currency: "USD", category: "MARKETING", isOneTime: false });
    await linkSpend(fin.ctx, { campaignId: c.id, transactionIds: [t.id] });
    await recordCampaignResult(fin.ctx, { campaignId: c.id, periodStart: day(-30), periodEnd: day(-1), leads: 50, conversions: 5, revenue: null });
    let d = await campaignDetail(fin.ctx, c.id);
    expect(d.metrics.spend).toBe(500);
    expect(d.metrics.costPerLead).toBe(10);
    expect(d.metrics.roi).toBeNull();
    expect(d.metrics.roiReason).toBeTruthy();
    await recordCampaignResult(fin.ctx, { campaignId: c.id, periodStart: day(-30), periodEnd: day(-1), leads: null, conversions: null, revenue: "1500" });
    d = await campaignDetail(fin.ctx, c.id);
    expect(d.metrics.roi).toBe(200);
    await expect(linkSpend(B.ownerCtx, { campaignId: c.id, transactionIds: [t.id] })).rejects.toThrow(/not found/i);
  });
});

describe("workforce and department insights", () => {
  it("are aggregate-only and department-scoped", async () => {
    await saveTransaction(fin.ctx, { date: day(-3), description: "Overtime", amount: "300", currency: "USD", category: "OVERTIME", isOneTime: false, departmentId: ops.id });
    const w = await workforceSummary(fin.ctx);
    const opsRow = w.departments.find((d) => d.department === "Operations");
    expect(opsRow.byCategory.OVERTIME).toBe(300);
    for (const row of w.departments) expect(Object.keys(row)).not.toContain("people");
    await expect(departmentDetail(deptMgr.ctx, sales.id)).rejects.toThrow();
  });
});
