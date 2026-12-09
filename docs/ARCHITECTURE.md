# Architecture and rules

## Layout

```
prisma/            schema, one init migration (incl. append-only triggers), demo seed
src/app/           routes: (auth), o/[org]/… app, admin, account, api/
src/server/        business logic: cost/ (one module per domain), platform/ (API keys, webhooks,
                   automation, scheduled reports, assistant), actions/ (Zod-validated server actions)
src/lib/           context and permissions, cost/ pure rules (detection, matching, savings, budgets,
                   campaigns, plans), audit, storage, email, export, billing provider
src/components/    ui/ primitives, app/ shell and shared widgets, cost/ domain forms
tests/             unit/ (pure rules) and integration/ (real PostgreSQL)
scripts/           jobs runner, e2e smoke test, role sync, Node alias loader for scripts
```

Every change goes through the same path:

1. A form calls a **server action**.
2. The action parses the input with a **Zod schema**.
3. It loads the **organization context**: user, membership, role, permissions and settings.
4. It calls a **server function**, which checks permissions and data scope.
5. The function writes inside a transaction, appends to the audit trail and sends notifications.

The REST API (`/api/v1/cost`) and the export routes use the same server functions.

## Multi-tenancy and data scope

- **Organization ownership.** Every tenant-owned row has an `orgId`. Routes are `/o/<org-slug>/…`, and the slug resolves to an active membership. A user who isn't a member gets a 404, so the organization's existence is not revealed.
- **Cost queries** are built with `costScope(ctx)`. Members with `cost.view_all` see the whole organization; everyone else sees only their own department. Expense claims use `expenseScope(ctx)`: employees see their own claims, approvers see their department, and finance roles see everything.
- **Id references are re-checked.** Records referenced by id (suppliers, departments, projects, campaigns, transactions) are checked against the organization before use.
- **Super Administrators** manage organizations and users at `/admin`. They do not browse tenant data from there.

## Security

- **Authorization on the server.** Navigation and buttons are hidden by permission for convenience only. Every server function and API route checks permissions again. The integration tests call server functions directly with low-privilege contexts to prove this.
- **Sessions:**
  - Random token in an httpOnly, SameSite=Lax cookie (Secure when `APP_URL` is https).
  - Only the token's SHA-256 hash is stored.
  - Passwords are hashed with bcrypt.
- **Two-factor authentication:**
  - TOTP, with secrets encrypted with `ENCRYPTION_KEY` (AES-256-GCM).
  - Recovery codes are single-use and stored as hashes.
- **API keys:**
  - Shown once; stored as a hash.
  - Scoped to read permissions and revocable.
  - Every use is recorded.
- **Webhooks:**
  - Payloads are signed with HMAC-SHA256.
  - Private and loopback targets are blocked unless `WEBHOOK_ALLOW_PRIVATE=true`.
  - Deliveries are retried with backoff.
- **Uploads (receipts and imports):**
  - Extension allow-list.
  - The declared MIME type must match the extension.
  - Magic-byte check.
  - Size limit.
  - Random storage keys.
  - Receipts download only through `/api/expenses/:id/receipt`, which re-checks access and sends `nosniff` with a sandboxed CSP.
- **Billing:**
  - Plan changes come only from Stripe events whose signature and timestamp are verified.
  - Limits apply only when billing is enabled.
- **Secrets** come from environment variables only. They are never sent to the browser or written to logs.

## Roles

There is one platform role, **Super Administrator**, and nine default organization roles:

| Role | Default access |
|---|---|
| Owner | Everything |
| CFO | All cost data and management, approvals, savings approval and verification, reports, audit, billing |
| Finance Manager | All cost data and management, procurement and expense approval, savings, reports |
| Department Manager | Own department's cost data, procurement requests, expense approval for the department, savings proposals |
| Procurement Manager | All cost data, suppliers, purchase orders and approvals |
| IT Admin | All cost data, SaaS and licences, integrations (API keys, webhooks) |
| HR Manager | All cost data and the workforce register; aggregates only |
| Auditor | Read-only access to all cost data, reports and the audit trail |
| Employee | Submit and track their own expense claims |

Owners can change the default roles (except Owner) and create custom roles in Settings → Roles.

## Data rules

- **Money:** decimal arithmetic (decimal.js) and Postgres `Decimal` columns, never floats. The original amount and currency are stored once and never overwritten. The base-currency value and the rate used are stored beside them.
- **Findings** carry the evidence records that triggered them. Invoice problems are labelled "needs review", never fraud.
- **Savings:**
  - An opportunity's estimate stays an estimate.
  - Verified savings exist only after a verification is submitted and approved by someone other than the submitter.
  - Verification compares real ledger spend before and after the change.
- **Marketing:** cost per lead and cost per conversion need recorded leads or conversions. ROI and ROAS need recorded attributed revenue; without it the page says what is missing.
- **Workforce:**
  - Department-level aggregates only: total, categories, headcount, cost per head, overtime and contractor shares.
  - No individual scores, rankings, monitoring or employment recommendations.
- **Budgets:** alerts are sent once per threshold. The threshold is claimed atomically, so concurrent job runs cannot send duplicates. Changing a budget amount resets its alerts.
- **Demo data:** demo organizations and their records have `isDemo = true`, and the app shows a banner on them.

## Audit trail (`src/lib/audit.js`)

- Every sensitive change is written to `AuditLog` in the same transaction as the change.
- Entries are hash-chained per organization:
  - Each row stores a sequence number, the previous entry's hash, and a SHA-256 of its own content plus that hash.
  - A per-organization advisory lock serializes writes.
- Database triggers reject `UPDATE` and `DELETE` on `AuditLog` and on `OpportunityEvent`.
- Audit → *Verify integrity* recomputes the chain and reports the first broken entry.
