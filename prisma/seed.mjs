/**
 * CostIQ demo seed.
 *
 *   npm run db:seed              # seeds an empty database
 *   SEED_RESET=1 npm run db:seed # wipes ALL data first (refused when NODE_ENV=production)
 *
 * Everything is created through the same server functions and Zod schemas the
 * server actions use, so the demo data obeys the real business rules (approvals,
 * three-way matching, audit chain, savings verification). Every demo organization
 * and record is flagged isDemo and labelled as sample data in the UI.
 */
import { register } from "node:module";
register(new URL("../scripts/alias-hooks.mjs", import.meta.url));

const { prisma } = await import("@/lib/db");
const auth = await import("@/server/auth");
const { loadOrgContext } = await import("@/lib/context");
const v = await import("@/lib/validation");
const cv = await import("@/lib/cost/validation");
const org = await import("@/server/org");
const spend = await import("@/server/cost/spend");
const proc = await import("@/server/cost/procurement");
const sav = await import("@/server/cost/savings");
const exp = await import("@/server/cost/expenses");
const projects = await import("@/server/cost/projects");
const mkt = await import("@/server/cost/marketing");
const { runDetection } = await import("@/server/cost/detection");
const { runJobs } = await import("@/server/jobs");

const PASSWORD = process.env.SEED_PASSWORD || "Demo@12345";
const DAY = 86400000;
const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
const day = (n) => new Date(today.getTime() + n * DAY);
const iso = (d) => d.toISOString().slice(0, 10);

/** Parse with the action's schema, then call the server function — exactly like a server action. */
const call = (schema, fn) => (ctx, input) => fn(ctx, schema.parse(input));
const addRate = call(v.exchangeRateSchema, org.addExchangeRate);
const saveSupplier = call(cv.supplierSchema, spend.saveSupplier);
const saveBranch = call(cv.branchSchema, spend.saveBranch);
const saveEmployee = call(cv.employeeSchema, spend.saveEmployee);
const saveTx = call(cv.transactionSchema, spend.saveTransaction);
const saveSub = call(cv.subscriptionSchema, spend.saveSubscription);
const license = call(cv.licenseSchema, spend.assignLicense);
const saveBudget = call(cv.budgetSchema, spend.saveBudget);
const savePO = call(cv.purchaseOrderSchema, proc.savePurchaseOrder);
const decidePO = call(cv.decisionSchema, proc.decidePurchaseOrder);
const receipt = call(cv.receiptSchema, proc.recordReceipt);
const saveInv = call(cv.supplierInvoiceSchema, proc.saveSupplierInvoice);
const decideInv = call(cv.decisionSchema, proc.decideSupplierInvoice);
const paid = call(cv.paidSchema, proc.markSupplierInvoicePaid);
const saveOpp = call(cv.opportunitySchema, sav.saveOpportunity);
const move = call(cv.transitionSchema, sav.transitionOpportunity);
const verify = call(cv.verificationSchema, sav.submitVerification);
const decideVer = call(cv.verificationDecisionSchema, sav.decideVerification);
const saveProject = call(cv.projectSchema, projects.saveProject);
const saveCampaign = call(cv.campaignSchema, mkt.saveCampaign);
const recordResult = call(cv.campaignResultSchema, mkt.recordCampaignResult);
const submitClaim = (ctx, input, file) => exp.submitExpense(ctx, cv.expenseClaimSchema.parse(input), file);
// A tiny but valid PDF so receipt rules can be demonstrated.
const demoReceipt = (name) => ({ name, type: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });

// ───────────────────────── setup ─────────────────────────
if (process.env.SEED_RESET === "1") {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to wipe a production database.");
  const tables = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  console.log("Database wiped.");
}
if (await prisma.organization.findFirst({ where: { slug: "northwind-demo" } })) {
  console.log("Demo data already present (organization 'northwind-demo'). Use SEED_RESET=1 to re-seed.");
  process.exit(0);
}

async function user(name, email, extra = {}) {
  const u = await auth.registerUser({ name, email, password: PASSWORD });
  return prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date(), ...extra } });
}
const ctxOf = async (u, o) => ({ ...(await loadOrgContext(u.id, o.id, { byId: true })), ip: "seed" });
async function member(o, u, roleKey, extra = {}) {
  const role = await prisma.role.findUnique({ where: { orgId_key: { orgId: o.id, key: roleKey } } });
  await prisma.membership.create({ data: { orgId: o.id, userId: u.id, roleId: role.id, ...extra } });
}

console.log("Seeding CostIQ demo data…");
await user("Platform Admin", "superadmin@costiq.local", { isSuperAdmin: true });
const owner = await user("Selam Tesfaye", "owner@northwind.test");
const nw = await auth.createOrganization(owner.id, { name: "Northwind Demo", baseCurrency: "USD" });
await prisma.organization.update({ where: { id: nw.id }, data: { isDemo: true, email: "finance@northwind.test", website: "https://northwind.test", onboardedAt: new Date() } });
await prisma.department.create({ data: { orgId: nw.id, name: "Engineering" } });
const depts = Object.fromEntries((await prisma.department.findMany({ where: { orgId: nw.id } })).map((d) => [d.name, d.id]));

const finU = await user("Meron Assefa", "finance@northwind.test");
const cfoU = await user("Bethlehem Wondimu", "cfo@northwind.test");
const procU = await user("Ermias Kebede", "procurement@northwind.test");
const itU = await user("Nardos Ayele", "itadmin@northwind.test");
const hrU = await user("Henok Tsegaye", "hr@northwind.test");
const audU = await user("Sara Lemma", "auditor@northwind.test");
const dmU = await user("Biruk Desta", "opsmanager@northwind.test");
const mktU = await user("Saron Tesfaye", "marketing@northwind.test");
const empU = await user("Eden Mulugeta", "employee@northwind.test");
const opsEmpU = await user("Kaleb Assefa", "kaleb@northwind.test");
await member(nw, finU, "FINANCE_MANAGER", { departmentId: depts.Finance, jobTitle: "Finance Manager" });
await member(nw, cfoU, "CFO", { departmentId: depts.Finance, jobTitle: "Chief Financial Officer" });
await member(nw, procU, "PROCUREMENT_MANAGER", { departmentId: depts.Operations, jobTitle: "Procurement Manager" });
await member(nw, itU, "IT_ADMIN", { departmentId: depts.IT, jobTitle: "IT Administrator" });
await member(nw, hrU, "HR_MANAGER", { departmentId: depts["Human Resources"], jobTitle: "HR Manager" });
await member(nw, audU, "AUDITOR", { jobTitle: "Internal Auditor" });
await member(nw, dmU, "DEPARTMENT_MANAGER", { departmentId: depts.Operations, jobTitle: "Operations Manager" });
await member(nw, mktU, "DEPARTMENT_MANAGER", { departmentId: depts.Marketing, jobTitle: "Marketing Lead" });
await member(nw, empU, "EMPLOYEE", { departmentId: depts.Sales, jobTitle: "Sales Associate" });
await member(nw, opsEmpU, "EMPLOYEE", { departmentId: depts.Operations, jobTitle: "Logistics Coordinator" });

let O = await ctxOf(owner, nw);
await org.updateWorkflowSettings(O, v.workflowSettingsSchema.parse({ budgetThresholds: [75, 90, 100], expenseAutoApproveBelow: 25, expenseReceiptRequiredAbove: 75, requireMfa: false }));
O = await ctxOf(owner, nw);
const F = await ctxOf(finU, nw);
const CFO = await ctxOf(cfoU, nw), P = await ctxOf(procU, nw), IT = await ctxOf(itU, nw);
await addRate(F, { currency: "EUR", rateToBase: "1.08", effectiveDate: iso(day(-400)) });
await addRate(F, { currency: "ETB", rateToBase: "0.0072", effectiveDate: iso(day(-400)) });
await addRate(F, { currency: "ETB", rateToBase: "0.0069", effectiveDate: iso(day(-30)) });

// ── Branches, suppliers, workforce register ──
const hq = await saveBranch(O, { name: "Head Office", code: "HQ", city: "Addis Ababa", country: "Ethiopia", areaSqm: "1200" });
const bd = await saveBranch(O, { name: "Bahir Dar", code: "BDR", city: "Bahir Dar", country: "Ethiopia", areaSqm: "400" });
const hw = await saveBranch(O, { name: "Hawassa", code: "HWS", city: "Hawassa", country: "Ethiopia", areaSqm: "450" });
const S = {};
for (const [k, name, category, taxId] of [
  ["telecom", "Ethio Telecom", "UTILITIES"], ["acme", "Acme Office Supplies PLC", "PROCUREMENT", "TIN-0045123"], ["acme2", "ACME Office Supplies", "PROCUREMENT", "TIN 0045123"],
  ["print", "Addis Print House", "PROCUREMENT"], ["fuel", "Total Energies", "FUEL"], ["power", "Ethiopian Electric Utility", "UTILITIES"], ["rent", "Bole Properties", "RENT"],
  ["zoom", "Zoom Video Communications", "SOFTWARE"], ["slack", "Slack Technologies", "SOFTWARE"], ["msft", "Microsoft", "SOFTWARE"], ["canva", "Canva", "SOFTWARE"],
  ["ads", "Meta Ads", "MARKETING"], ["courier", "Swift Courier", "TRANSPORT"], ["staffing", "Overtime payroll", "OVERTIME"],
]) S[k] = (await saveSupplier(O, { name, category, taxId: taxId || "" })).id;
const people = [
  ["Abebe Kassa", "abebe@northwind.test", "Sales"], ["Martha Yilma", "martha@northwind.test", "Sales"], ["Dawit Tadesse", "dawit@northwind.test", "Sales"],
  ["Hiwot Bekele", "hiwot@northwind.test", "Human Resources"], ["Tomas Girma", "tomas@northwind.test", "Engineering"], ["Lulit Haile", "lulit@northwind.test", "Engineering"],
  ["Kaleb Assefa", "kaleb@northwind.test", "Operations"], ["Saron Tesfaye", "saron@northwind.test", "Marketing"],
];
for (const [name, email, d] of people) await saveEmployee(O, { name, email, departmentId: depts[d], branchId: hq.id });
await saveEmployee(O, { name: "Yared Alemu", email: "yared@northwind.test", departmentId: depts.Sales, status: "TERMINATED", terminatedAt: iso(day(-75)) });
await saveEmployee(O, { name: "Mahlet Worku", email: "mahlet@northwind.test", departmentId: depts.Engineering, status: "TERMINATED", terminatedAt: iso(day(-40)) });

// ── 12 months of ledger spend ──
const tx = (d, description, supplier, dept, category, amount, extra = {}) => saveTx(O, { date: iso(day(d)), description, supplierId: S[supplier], departmentId: depts[dept], category, amount: String(amount), currency: "USD", ...extra });
for (let m = 11; m >= 0; m--) {
  const d = -m * 30 - 5;
  await tx(d, "Office rent — Head Office", "rent", "Operations", "RENT", 6500, { branchId: hq.id });
  await tx(d - 1, "Internet & phone lines", "telecom", "IT", "UTILITIES", m === 0 ? 1900 : 450);
  await tx(d - 2, "Zoom Business — Sales", "zoom", "Sales", "SOFTWARE", 200);
  await tx(d - 2, "Zoom Business — HR", "zoom", "HR", "SOFTWARE", 100);
  await tx(d - 3, "Slack Pro", "slack", "Engineering", "SOFTWARE", 175);
  await tx(d - 3, "Microsoft 365 & Teams", "msft", "IT", "SOFTWARE", 300);
  if (m < 3) {
    await tx(d - 4, "Electricity — Head Office", "power", "Operations", "UTILITIES", 3600, { branchId: hq.id });
    await tx(d - 4, "Electricity — Bahir Dar", "power", "Operations", "UTILITIES", 2400, { branchId: bd.id });
    await tx(d - 4, "Electricity — Hawassa", "power", "Operations", "UTILITIES", 1400, { branchId: hw.id });
    await tx(d - 6, "Canva Pro", "canva", "Marketing", "SOFTWARE", 30 + m);
  }
  if (m < 6) {
    const recent = m < 3;
    await tx(d - 7, "Social media campaign", "ads", "Marketing", "MARKETING", recent ? 5000 : 3000);
    await tx(d - 8, "Warehouse overtime", "staffing", "Operations", "OVERTIME", recent ? 2000 : 1200);
  }
  await tx(d - 9, "Delivery services", "courier", "Operations", "TRANSPORT", m >= 6 ? 8000 : 5500);
  await tx(d - 10, "Fleet fuel", "fuel", "Operations", "FUEL", 540 + (m % 3) * 35);
}
await tx(-20, "Fleet fuel top-up", "fuel", "Operations", "FUEL", 620, { reference: "FUEL-7781" });
await tx(-19, "Fleet fuel top-up", "fuel", "Operations", "FUEL", 620, { reference: "FUEL-7790" });
await tx(-50, "Laptops for new hires", "acme", "Engineering", "EQUIPMENT", 4800, { isOneTime: true });
await saveTx(O, { date: iso(day(-25)), description: "Team offsite — Lisbon hotel", departmentId: depts.Sales, category: "TRAVEL", amount: "1450", currency: "EUR" });

// ── SaaS inventory ──
const zoomSales = await saveSub(O, { name: "Zoom Business", vendor: "Zoom", supplierId: S.zoom, departmentId: depts.Sales, functionTag: "video-conferencing", billingCycle: "MONTHLY", cost: "200", currency: "USD", seatsPurchased: 10, renewalDate: iso(day(18)), autoRenew: true });
await saveSub(O, { name: "Zoom Business", vendor: "Zoom Video", supplierId: S.zoom, departmentId: depts["Human Resources"], functionTag: "video-conferencing", billingCycle: "MONTHLY", cost: "100", currency: "USD", seatsPurchased: 5, autoRenew: true });
await saveSub(O, { name: "Microsoft 365 Business", vendor: "Microsoft", supplierId: S.msft, departmentId: depts.IT, functionTag: "video-conferencing", billingCycle: "ANNUAL", cost: "3600", currency: "USD", seatsPurchased: 12, renewalDate: iso(day(140)) });
const slack = await saveSub(O, { name: "Slack Pro", vendor: "Slack", supplierId: S.slack, departmentId: depts.Engineering, functionTag: "team-chat", billingCycle: "MONTHLY", cost: "175", currency: "USD", seatsPurchased: 20, renewalDate: iso(day(200)) });
for (const e of ["abebe", "martha", "dawit", "yared"]) await license(O, { subscriptionId: zoomSales.id, email: `${e}@northwind.test` });
const slackUsers = [["tomas", -2], ["lulit", -1], ["mahlet", -45], ["kaleb", -95], ["saron", -80], ["hiwot", -3]];
for (const [e, d] of slackUsers) await license(O, { subscriptionId: slack.id, email: `${e}@northwind.test`, lastActiveAt: iso(day(d)) });

// ── Budgets ──
await saveBudget(O, { name: "Operations — current quarter", departmentId: depts.Operations, periodStart: iso(day(-60)), periodEnd: iso(day(30)), amount: "20000" });
await saveBudget(O, { name: "Marketing campaigns", departmentId: depts.Marketing, category: "MARKETING", periodStart: iso(day(-45)), periodEnd: iso(day(45)), amount: "12000" });
await saveBudget(O, { name: "IT software", departmentId: depts.IT, category: "SOFTWARE", periodStart: iso(day(-90)), periodEnd: iso(day(90)), amount: "3000" });

// ── Procurement: PO → approval → receipt → invoice → three-way match ──
const po = async (supplier, date, items) => {
  const o = await savePO(P, { supplierId: S[supplier], departmentId: depts.Operations, orderDate: iso(day(date)), currency: "USD", items });
  await proc.submitPurchaseOrder(P, o.id);
  await decidePO(CFO, { id: o.id, decision: "APPROVED", note: "Within budget" });
  return proc.getPurchaseOrder(P, o.id);
};
const poA = await po("acme", -200, [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "25.00" }, { description: "Toner cartridge", quantity: "6", unitPrice: "80.00" }]);
await receipt(P, { purchaseOrderId: poA.id, receivedAt: iso(day(-195)), items: poA.items.map((i) => ({ purchaseOrderItemId: i.id, quantityReceived: String(Number(i.quantity)) })) });
const invA = await saveInv(P, { supplierId: S.acme, purchaseOrderId: poA.id, invoiceNumber: "AC-1001", invoiceDate: iso(day(-190)), currency: "USD", items: poA.items.map((i) => ({ description: i.description, purchaseOrderItemId: i.id, quantity: String(Number(i.quantity)), unitPrice: String(i.unitPrice), taxPct: 15 })) });
await decideInv(CFO, { id: invA.id, decision: "APPROVED" });
await paid(F, { id: invA.id, paidAt: iso(day(-180)) });
// The same invoice entered again later (e.g. a re-sent PDF)
await saveInv(P, { supplierId: S.acme, invoiceNumber: "AC 1001", invoiceDate: iso(day(-186)), currency: "USD", allowDuplicate: true, items: [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "25.00", taxPct: 15 }, { description: "Toner cartridge", quantity: "6", unitPrice: "80.00", taxPct: 15 }] });

const poB = await po("acme", -20, [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "30.00" }]);
await receipt(P, { purchaseOrderId: poB.id, receivedAt: iso(day(-15)), items: [{ purchaseOrderItemId: poB.items[0].id, quantityReceived: "32" }] });
await saveInv(P, { supplierId: S.acme, purchaseOrderId: poB.id, invoiceNumber: "AC-1187", invoiceDate: iso(day(-12)), currency: "USD", items: [{ description: "A4 Paper (box)", purchaseOrderItemId: poB.items[0].id, quantity: "40", unitPrice: "31.50", taxPct: 15 }] });

const poC = await po("print", -60, [{ description: "A4 Paper (box)", quantity: "20", unitPrice: "22.00" }]);
await receipt(P, { purchaseOrderId: poC.id, receivedAt: iso(day(-55)), items: [{ purchaseOrderItemId: poC.items[0].id, quantityReceived: "20" }] });
await savePO(P, { supplierId: S.print, departmentId: depts.Operations, orderDate: iso(day(-1)), currency: "USD", items: [{ description: "Business cards", quantity: "500", unitPrice: "0.40" }] }).then((o) => proc.submitPurchaseOrder(P, o.id));

// ── Detection, then opportunities through the lifecycle ──
await runDetection(nw, { actorId: O.userId });
const findings = await prisma.costFinding.findMany({ where: { orgId: nw.id, status: "OPEN" } });
const byType = (t) => findings.find((f) => f.type === t);
const seats = byType("UNASSIGNED_SEATS");
if (seats) {
  const o = await sav.convertFinding(F, { findingId: seats.id, ownerId: itU.id });
  await move(F, { id: o.id, to: "UNDER_REVIEW" });
  await move(CFO, { id: o.id, to: "APPROVED", reason: "Reduce at renewal" });
  await move(IT, { id: o.id, to: "IN_PROGRESS" });
}
const dup = byType("DUPLICATE_SUBSCRIPTION");
if (dup) await sav.convertFinding(F, { findingId: dup.id, ownerId: itU.id });

const courier = await saveOpp(F, {
  title: "Renegotiate courier contract", description: "Swift Courier monthly delivery cost after re-tendering the contract.", departmentId: depts.Operations, category: "TRANSPORT",
  targetType: "Supplier", targetId: S.courier, currentMonthlyCost: "8000", estimatedMonthlySavings: "2500", estimatedOneTimeSavings: "0", estimatedImplementationCost: "1200",
  confidence: 80, risk: "LOW", difficulty: "MEDIUM", recommendedAction: "Re-tender delivery services; sign the lower bid.", ownerId: procU.id, evidence: "Three bids received; lowest 5,500/month.",
});
for (const to of ["UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"]) await move(to === "APPROVED" ? CFO : F, { id: courier.id, to });
const ver = await verify(F, { opportunityId: courier.id, method: "SPEND_COMPARISON", baselineStart: iso(day(-370)), baselineEnd: iso(day(-190)), verifyStart: iso(day(-185)), verifyEnd: iso(day(-2)), volumeFactor: 1, oneTimeSavings: "0", implementationCost: "1200", evidence: "Ledger comparison of Swift Courier payments before and after the new contract." });
await decideVer(CFO, { id: ver.verification.id, decision: "VERIFIED", note: "Agrees with supplier statements" });

const rejected = await saveOpp(F, { title: "Close Hawassa branch printing room", description: "Outsource all printing.", departmentId: depts.Operations, category: "PROCUREMENT", currentMonthlyCost: "900", estimatedMonthlySavings: "300", estimatedOneTimeSavings: "0", estimatedImplementationCost: "0", confidence: 30, risk: "MEDIUM", difficulty: "LOW", recommendedAction: "Outsource printing" });
await move(F, { id: rejected.id, to: "UNDER_REVIEW" });
await move(CFO, { id: rejected.id, to: "REJECTED", reason: "Turnaround times would hurt branch operations" });

// ── Projects with budgets ──
const erp = await saveProject(F, { name: "ERP migration", code: "ERP-24", departmentId: depts.IT, ownerId: itU.id, status: "ACTIVE", budget: "40000", startDate: iso(day(-90)), endDate: iso(day(120)) });
const wh = await saveProject(F, { name: "Warehouse expansion", code: "WH-EXP", departmentId: depts.Operations, ownerId: dmU.id, status: "ACTIVE", budget: "12000", startDate: iso(day(-60)), endDate: iso(day(60)) });
await saveTx(O, { date: iso(day(-70)), description: "ERP implementation partner — phase 1", departmentId: depts.IT, projectId: erp.id, category: "PROFESSIONAL_SERVICES", amount: "14500", currency: "USD" });
await saveTx(O, { date: iso(day(-30)), description: "ERP data migration tooling", departmentId: depts.IT, projectId: erp.id, category: "SOFTWARE", amount: "3200", currency: "USD" });
await saveTx(O, { date: iso(day(-40)), description: "Racking and shelving", supplierId: S.acme, departmentId: depts.Operations, projectId: wh.id, category: "EQUIPMENT", amount: "9800", currency: "USD", isOneTime: true });
const whPo = await savePO(P, { supplierId: S.print, departmentId: depts.Operations, projectId: wh.id, orderDate: iso(day(-5)), currency: "USD", items: [{ description: "Aisle signage", quantity: "30", unitPrice: "25.00" }] });
await proc.submitPurchaseOrder(P, whPo.id);
await decidePO(CFO, { id: whPo.id, decision: "APPROVED", note: "Project budget" });

// ── Marketing campaigns: spend linked, results recorded (ROI only where revenue was recorded) ──
const social = await saveCampaign(F, { name: "Q-season social push", channel: "Paid social", departmentId: depts.Marketing, status: "ACTIVE", budget: "15000", startDate: iso(day(-95)), notes: "Demo campaign" });
const fair = await saveCampaign(F, { name: "Trade fair presence", channel: "Events", departmentId: depts.Marketing, status: "ENDED", budget: "6000", startDate: iso(day(-150)), endDate: iso(day(-120)) });
const adTx = await prisma.spendTransaction.findMany({ where: { orgId: nw.id, category: "MARKETING", date: { gte: day(-95) } }, select: { id: true } });
await mkt.linkSpend(F, cv.linkSpendSchema.parse({ campaignId: social.id, transactionIds: adTx.map((t) => t.id) }));
const fairTx = await saveTx(O, { date: iso(day(-130)), description: "Trade fair booth and printing", departmentId: depts.Marketing, category: "MARKETING", amount: "5200", currency: "USD" });
await mkt.linkSpend(F, cv.linkSpendSchema.parse({ campaignId: fair.id, transactionIds: [fairTx.id] }));
await recordResult(F, { campaignId: social.id, periodStart: iso(day(-95)), periodEnd: iso(day(-35)), leads: 420, conversions: 38, revenue: "", note: "Leads from the ad platform export; revenue not yet attributed" });
await recordResult(F, { campaignId: fair.id, periodStart: iso(day(-150)), periodEnd: iso(day(-100)), leads: 65, conversions: 9, revenue: "21400", note: "Revenue from CRM deals tagged 'trade fair'" });

// ── Expense claims: auto-approved, pending, approved, rejected ──
const E = await ctxOf(empU, nw), K = await ctxOf(opsEmpU, nw), DM = await ctxOf(dmU, nw);
await submitClaim(E, { title: "Client lunch", merchant: "Kaldi's Coffee", category: "TRAVEL", expenseDate: iso(day(-6)), amount: "18.50", currency: "USD" });
await submitClaim(E, { title: "Taxi to client site", merchant: "Ride", category: "TRAVEL", expenseDate: iso(day(-4)), amount: "1500", currency: "ETB" });
await submitClaim(E, { title: "Conference ticket", merchant: "Africa Tech Summit", category: "OTHER", expenseDate: iso(day(-3)), amount: "240", currency: "USD", notes: "Sales track" }, demoReceipt("ticket.pdf"));
const fuel = await submitClaim(K, { title: "Fuel for delivery van", merchant: "Total Energies", category: "FUEL", expenseDate: iso(day(-10)), amount: "64", currency: "USD", projectId: wh.id });
await exp.decideExpense(DM, { id: fuel.id, decision: "APPROVED", note: "Warehouse move" });
const hotel = await submitClaim(K, { title: "Hotel — supplier visit", merchant: "Bahir Dar Hotel", category: "TRAVEL", expenseDate: iso(day(-8)), amount: "180", currency: "USD" }, demoReceipt("hotel.pdf"));
await exp.decideExpense(DM, { id: hotel.id, decision: "REJECTED", note: "Book through the travel desk so the corporate rate applies" });
await submitClaim(K, { title: "Safety boots", merchant: "Workwear Co", category: "EQUIPMENT", expenseDate: iso(day(-2)), amount: "55", currency: "USD" });

// ── Label everything as demo data ──
for (const m of ["branch", "supplier", "employee", "spendTransaction", "subscription", "purchaseOrder", "supplierInvoice", "costBudget", "savingsOpportunity", "project", "marketingCampaign", "expenseClaim"]) {
await prisma[m].updateMany({ where: { orgId: nw.id }, data: { isDemo: true } });
}

// ───────────────────────── Second tenant (isolation demo) ─────────────────────────
const other = await user("Noah Bergstrom", "owner@bluefin.test");
const bf = await auth.createOrganization(other.id, { name: "Bluefin Demo", baseCurrency: "EUR" });
await prisma.organization.update({ where: { id: bf.id }, data: { isDemo: true } });
const BF = await ctxOf(other, bf);
const bfSup = await saveSupplier(BF, { name: "Bluefin Hosting GmbH", category: "SOFTWARE", taxId: "" });
await saveTx(BF, { date: iso(day(-10)), description: "Hosting — monthly", supplierId: bfSup.id, category: "SOFTWARE", amount: "420", currency: "EUR" });
for (const m of ["supplier", "spendTransaction"]) await prisma[m].updateMany({ where: { orgId: bf.id }, data: { isDemo: true } });

// Background jobs: budget alerts, detection schedules, housekeeping
const jobs = await runJobs();
console.log("Jobs:", jobs);

console.log(`
Done. Every organization and record created here is DEMO data.
Sign in at /login with any of these (password: ${PASSWORD}):
  superadmin@costiq.local     Super Administrator (platform)
  owner@northwind.test        Owner
  cfo@northwind.test          CFO (approvals, savings verification)
  finance@northwind.test      Finance Manager
  procurement@northwind.test  Procurement Manager
  itadmin@northwind.test      IT Admin (SaaS & licences)
  hr@northwind.test           HR Manager (workforce cost, aggregates only)
  auditor@northwind.test      Auditor (read-only)
  opsmanager@northwind.test   Department Manager (Operations only)
  marketing@northwind.test    Department Manager (Marketing only)
  employee@northwind.test     Employee (submits expense claims)
  kaleb@northwind.test        Employee (Operations)
  owner@bluefin.test          Owner of a second, isolated organization
`);
await prisma.$disconnect();
