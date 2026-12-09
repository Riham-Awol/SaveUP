// Permission catalogue and default role definitions for CostIQ.
// Permissions are plain strings stored on each organization's Role rows, so
// organization administrators can build custom roles from this catalogue.
// The server checks these on every action and API route; the UI only hides
// what a member cannot use.
//
// "Super Administrator" is a platform-level flag on the user (User.isSuperAdmin),
// not an organization role. It grants access to /admin only, never to an
// organization's data.

export const PERMISSIONS = {
  "cost.view": "View cost intelligence for their own department",
  "cost.view_all": "View cost intelligence for every department and branch",
  "cost.manage": "Manage spend data, suppliers, subscriptions, workforce register, campaigns, budgets and imports; run leakage detection",
  "project.manage": "Create and edit project budgets",
  "procurement.manage": "Create purchase orders, record goods receipts and supplier invoices",
  "procurement.approve": "Approve purchase orders and supplier invoices (never their own)",
  "expense.submit": "Submit expense claims",
  "expense.approve": "Approve or reject expense claims (never their own)",
  "savings.manage": "Create, edit, assign and comment on savings opportunities",
  "savings.approve": "Approve or reject savings opportunities",
  "savings.verify": "Verify realized savings (never for opportunities they are responsible for)",
  "report.view": "View and export reports",
  "report.financial": "View organization-wide financial reports",
  "automation.manage": "Create and edit automation rules and scheduled reports for others",
  "integration.manage": "Manage API keys, outbound webhooks and integrations",
  "member.manage": "Invite and manage organization members",
  "role.manage": "Create and edit custom roles",
  "settings.manage": "Manage organization settings and workflows",
  "billing.manage": "View and change the organization's plan",
  "audit.view": "View the audit trail",
};

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);

/** Every permission is a CostIQ permission; role sync uses this list. */
export const COST_PERMISSIONS = ALL_PERMISSIONS;

export const PERMISSION_GROUPS = [
  { label: "Cost intelligence", keys: ["cost.view", "cost.view_all", "cost.manage", "project.manage"] },
  { label: "Procurement & expenses", keys: ["procurement.manage", "procurement.approve", "expense.submit", "expense.approve"] },
  { label: "Savings", keys: ["savings.manage", "savings.approve", "savings.verify"] },
  { label: "Reports & automation", keys: ["report.view", "report.financial", "automation.manage"] },
  { label: "Administration", keys: ["member.manage", "role.manage", "settings.manage", "billing.manage", "audit.view", "integration.manage"] },
];

const all = ALL_PERMISSIONS;
const finance = [
  "cost.view", "cost.view_all", "cost.manage", "project.manage", "procurement.approve", "expense.submit", "expense.approve",
  "savings.manage", "savings.verify", "report.view", "report.financial", "automation.manage",
];

export const DEFAULT_ROLES = [
  { key: "OWNER", name: "Organization Owner", description: "Full control of the organization", permissions: all },
  {
    key: "CFO",
    name: "Chief Financial Officer",
    description: "Owns company spend, approves savings, procurement and expenses",
    permissions: [...finance, "savings.approve", "audit.view", "billing.manage"],
  },
  {
    key: "FINANCE_MANAGER",
    name: "Finance Manager",
    description: "Maintains spend data, budgets and expenses; verifies savings",
    permissions: finance,
  },
  {
    key: "DEPARTMENT_MANAGER",
    name: "Department Manager",
    description: "Sees and manages spend, expenses and savings for their own department",
    permissions: ["cost.view", "procurement.manage", "expense.submit", "expense.approve", "savings.manage", "report.view"],
  },
  {
    key: "PROCUREMENT_MANAGER",
    name: "Procurement Manager",
    description: "Manages suppliers, purchase orders, receipts and supplier invoices",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "procurement.manage", "procurement.approve", "savings.manage", "expense.submit", "report.view"],
  },
  {
    key: "IT_ADMIN",
    name: "IT Administrator",
    description: "Manages software subscriptions, licenses, cloud spend and integrations",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "procurement.manage", "savings.manage", "expense.submit", "report.view", "integration.manage"],
  },
  {
    key: "HR_MANAGER",
    name: "HR Manager",
    description: "Maintains the workforce register and workforce costs",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "savings.manage", "expense.submit", "report.view"],
  },
  {
    key: "AUDITOR",
    name: "Auditor",
    description: "Read-only access to spend, findings, savings evidence and the audit trail",
    permissions: ["cost.view", "cost.view_all", "report.view", "report.financial", "audit.view"],
  },
  { key: "EMPLOYEE", name: "Employee", description: "Submits expense claims", permissions: ["expense.submit"] },
];

export const SYSTEM_ROLE_KEYS = DEFAULT_ROLES.map((r) => r.key);

/** True when the permission set grants `perm`. */
export function can(permissions, perm) {
  if (!permissions) return false;
  const set = permissions instanceof Set ? permissions : new Set(permissions);
  return set.has(perm);
}

export function canAny(permissions, perms) {
  return perms.some((p) => can(permissions, p));
}

/** Filter arbitrary strings to known permissions (used when saving custom roles). */
export function sanitizePermissions(list) {
  return [...new Set((list || []).filter((p) => ALL_PERMISSIONS.includes(p)))];
}
