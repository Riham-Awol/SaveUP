export const APP_NAME = "CostIQ";

export const CURRENCIES = ["USD", "EUR", "ETB", "GBP", "KES", "AED", "CAD", "INR"];

export const PROJECT_STATUSES = {
  PLANNED: "Planned",
  ACTIVE: "Active",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const EXPENSE_STATUSES = { DRAFT: "Draft", SUBMITTED: "Submitted", APPROVED: "Approved", REJECTED: "Rejected" };

export const DEFAULT_ORG_SETTINGS = {
  // Budget alert thresholds (% of budget used).
  budgetThresholds: [75, 90, 100],
  // Expense claims at or below this amount (base currency) are approved automatically; 0 = never.
  expenseAutoApproveBelow: 0,
  // Expense claims above this amount (base currency) need a receipt.
  expenseReceiptRequiredAbove: 0,
  requireMfa: false,
};

export const NOTIFICATION_TYPES = {
  COST_FINDING: "New cost findings",
  ASSIGNMENT: "Savings opportunities assigned to me",
  STATUS: "Savings opportunity status changes",
  APPROVAL: "Approval requests and decisions",
  EXPENSE: "Expense claims",
  BUDGET: "Budget alerts",
  REPORT: "Scheduled reports",
};
