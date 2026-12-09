import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, ctxFor, prisma, day } from "./helpers";
import { loadOrgContext } from "@/lib/context";
import { saveTransaction, listTransactions, saveSupplier } from "@/server/cost/spend";
import { costOverview } from "@/server/cost/dashboard";
import { globalSearch } from "@/server/search";
import { generateReport, availableReports } from "@/server/reports";
import { inviteMember, updateMember, saveRole, addExchangeRate } from "@/server/org";
import { billingOverview } from "@/server/billing";

let A, B, cfo, emp, auditor, deptMgr, ops, sales, alphaVendor;
const tx = (over = {}) => ({ date: day(-3), description: "Paper", amount: "50.00", currency: "USD", category: "PROCUREMENT", isOneTime: false, ...over });

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("Alpha");
  B = await makeOrg("Beta");
  ops = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Operations" } });
  sales = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Sales" } });
  cfo = await addMember(A.org, "CFO");
  emp = await addMember(A.org, "EMPLOYEE", { departmentId: sales.id });
  auditor = await addMember(A.org, "AUDITOR");
  deptMgr = await addMember(A.org, "DEPARTMENT_MANAGER", { departmentId: ops.id });
  alphaVendor = await saveSupplier(A.ownerCtx, { name: "Alpha Vendor", category: "PROCUREMENT" });
  await saveTransaction(A.ownerCtx, tx({ description: "Alpha secret supplies", departmentId: ops.id }));
  await saveTransaction(A.ownerCtx, tx({ description: "Alpha sales gifts", departmentId: sales.id }));
  await saveTransaction(B.ownerCtx, tx({ description: "Beta hosting" }));
});

describe("organization isolation", () => {
  it("non-members get no context for another organization", async () => {
    expect(await loadOrgContext(A.owner.id, B.org.id, { byId: true })).toBeNull();
  });

  it("listings, search and reports only include own-organization data", async () => {
    const rows = (await listTransactions(B.ownerCtx)).rows.map((r) => r.description);
    expect(rows).toEqual(["Beta hosting"]);
    expect(await globalSearch(A.ownerCtx, "Alpha Vendor")).toHaveLength(1);
    expect(await globalSearch(B.ownerCtx, "Alpha Vendor")).toHaveLength(0);
    for (const r of availableReports(B.ownerCtx)) {
      const report = await generateReport(B.ownerCtx, r.key, {});
      expect(JSON.stringify(report)).not.toContain("Alpha");
    }
  });

  it("cannot reference another organization's records by id", async () => {
    await expect(saveTransaction(B.ownerCtx, tx({ supplierId: alphaVendor.id }))).rejects.toThrow(/not found/i);
    await expect(saveTransaction(B.ownerCtx, tx({ departmentId: ops.id }))).rejects.toThrow(/not found/i);
  });

  it("a user can belong to several organizations with different roles", async () => {
    const role = await prisma.role.findUnique({ where: { orgId_key: { orgId: B.org.id, key: "AUDITOR" } } });
    await prisma.membership.create({ data: { orgId: B.org.id, userId: cfo.user.id, roleId: role.id } });
    const inB = await ctxFor(cfo.user.id, B.org.id);
    expect(inB.role.key).toBe("AUDITOR");
    await expect(saveTransaction(inB, tx())).rejects.toThrow(/permission/i);
    await expect(saveTransaction(cfo.ctx, tx())).resolves.toBeTruthy();
  });
});

describe("role-based access control (enforced on the server)", () => {
  it("employees cannot see cost data or find it through search", async () => {
    await expect(costOverview(emp.ctx)).rejects.toThrow(/permission/i);
    await expect(listTransactions(emp.ctx)).rejects.toThrow(/permission/i);
    expect(await globalSearch(emp.ctx, "Alpha Vendor")).toHaveLength(0);
  });

  it("auditors read everything but cannot change anything", async () => {
    expect((await listTransactions(auditor.ctx)).rows.length).toBeGreaterThan(1);
    await expect(saveTransaction(auditor.ctx, tx())).rejects.toThrow(/permission/i);
    await expect(addExchangeRate(auditor.ctx, { currency: "EUR", rateToBase: "1.1", effectiveDate: day(0) })).rejects.toThrow(/permission/i);
  });

  it("department managers only see their own department", async () => {
    const rows = (await listTransactions(deptMgr.ctx)).rows.map((r) => r.description);
    expect(rows).toEqual(["Alpha secret supplies"]);
  });

  it("only billing managers see billing, and only member managers invite", async () => {
    await expect(billingOverview(deptMgr.ctx)).rejects.toThrow(/permission/i);
    await expect(billingOverview(cfo.ctx)).resolves.toBeTruthy();
    const role = await prisma.role.findUnique({ where: { orgId_key: { orgId: A.org.id, key: "EMPLOYEE" } } });
    await expect(inviteMember(cfo.ctx, { email: "x@test.local", roleId: role.id })).rejects.toThrow(/permission/i);
    await expect(inviteMember(A.ownerCtx, { email: "x@test.local", roleId: role.id })).resolves.toHaveProperty("link");
  });

  it("custom roles grant exactly the selected permissions", async () => {
    const r = await saveRole(A.ownerCtx, { name: "Spend viewer", permissions: ["cost.view", "cost.view_all", "not.a.permission"] });
    expect(r.permissions).toEqual(["cost.view", "cost.view_all"]);
    const u = await addMember(A.org, "EMPLOYEE");
    const m = await prisma.membership.findFirst({ where: { orgId: A.org.id, userId: u.user.id } });
    await prisma.membership.update({ where: { id: m.id }, data: { roleId: r.id } });
    const ctx = await ctxFor(u.user.id, A.org.id);
    expect((await listTransactions(ctx)).rows.length).toBeGreaterThan(1);
    await expect(saveTransaction(ctx, tx())).rejects.toThrow(/permission/i);
  });

  it("suspended members lose access; the last owner cannot be demoted", async () => {
    const m = await prisma.membership.findFirst({ where: { orgId: A.org.id, userId: auditor.user.id } });
    await updateMember(A.ownerCtx, { membershipId: m.id, roleId: m.roleId, status: "SUSPENDED" });
    expect(await loadOrgContext(auditor.user.id, A.org.id, { byId: true })).toBeNull();
    const own = await prisma.membership.findFirst({ where: { orgId: A.org.id, userId: A.owner.id } });
    const cfoRole = await prisma.role.findUnique({ where: { orgId_key: { orgId: A.org.id, key: "CFO" } } });
    await expect(updateMember(A.ownerCtx, { membershipId: own.id, roleId: cfoRole.id, status: "ACTIVE" })).rejects.toThrow(/at least one active owner/);
  });
});
