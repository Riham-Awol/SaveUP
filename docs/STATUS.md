# Implementation status

This report lists what is implemented, how it was verified, and what is not built yet. A feature is listed as done only if tests or the browser smoke test exercised it against a production build.

## How it was verified

| Check | Result |
|---|---|
| `npm run build` (production build) | Passes, no errors |
| `npm test`: 112 unit and integration tests, on real PostgreSQL | All pass |
| `prisma migrate deploy` on an empty database, plus a schema-drift check | Clean, no drift |
| `npm run db:seed`: demo data created through the real server functions | Succeeds. Business rules such as approvals, matching and receipts are enforced. |
| `npm run test:e2e`: 120 checks as 12 accounts on `next start` | All pass |
| `docker build` | **Not verified here.** The build sandbox could not reach the Debian package mirrors. CI builds the image on GitHub (`docker` job). |

The smoke test found three real bugs that unit tests could not see:

1. Three server pages passed functions to client components, which broke their confirm buttons.
2. Approving an expense claim without a note was rejected, because the action's schema refused an empty note.
3. Global search showed every expense claim to department managers. It now uses the same department scope as the expense pages.

## Implemented

**Platform and access**
- Organizations with strict isolation; the demo includes a second, isolated tenant.
- Super Administrator console (`/admin`).
- Sign-in and registration with organization creation, then an onboarding checklist computed from real data. Also: email verification, password reset, invitations, and active-session management.
- Optional TOTP two-factor authentication with recovery codes, and an organization-wide "require 2FA" policy.
- Nine default organization roles: Owner, CFO, Finance Manager, Department Manager, Procurement Manager, IT Admin, HR Manager, Auditor, Employee. Permissions are editable and custom roles are supported. Everything is enforced on the server.
- Department data scope: members without `cost.view_all` see only their own department.
- Hash-chained, append-only audit trail with integrity verification. The database itself rejects updates and deletes.
- API keys (hashed, scoped, revocable), with a read-only REST API under `/api/v1/cost`.
- Signed outbound webhooks with retries. Private network targets are blocked unless explicitly allowed.
- Plan & billing page. Billing is off by default, with no limits. The Stripe integration is implemented behind `BILLING_PROVIDER=stripe`: checkout, customer portal, and signed webhook events only. Signature checks and event mapping are unit-tested. **A live Stripe account was not available, so real Stripe calls were not exercised.**

**Spend and control**
- Spend ledger. Original amount and currency are stored next to the base-currency value, and unknown exchange rates are refused.
- Exchange rates per organization.
- Suppliers, with duplicate-supplier detection.
- Budgets with alerts at configurable thresholds (default 75/90/100%), sent once per threshold. The same applies to project budgets.
- Project budgets: actual spend, committed purchase orders and pending claims.
- Expense claims:
  - Receipts validated by extension, MIME type, file signature and size.
  - Optional auto-approval under a limit; receipts required above a limit.
  - Department-scoped approval; nobody can approve their own claim; rejections need a reason.
  - Approved claims are posted once to the ledger.
- Procurement: purchase order, approval, goods receipt, supplier invoice, three-way match.

**Intelligence and savings**
- Executive dashboard.
- Cost intelligence: category movement versus the prior three-month average, top suppliers and currency exposure.
- Department pages, with budget versus actual for each department.
- Leakage detection with evidence. Rules include duplicate payments, unused or orphaned licences, duplicate subscriptions, price increases, invoice mismatches and cost spikes. It runs on demand and on a schedule.
- Savings opportunities lifecycle with history, and independent verification by spend comparison. Estimated and verified savings are reported separately.
- IT & SaaS, HR cost intelligence (department aggregates only), marketing campaigns, and operations by branch.
- Marketing metrics come from recorded results only. ROI is not calculated without recorded revenue.
- Evidence-based assistant that answers from the organization's data with built-in rules. An LLM can optionally reword its answers (`AI_PROVIDER=anthropic`); this is off by default and was not exercised here.

**Data and automation**
- CSV/XLSX imports for transactions, suppliers, subscriptions, licences, the workforce register and budgets. Each import has a preview, validation, duplicate checks and history.
- Automation rules with dry run.
- Six reports with CSV, Excel and PDF export, and scheduled report delivery.

**Deployment**
- Dockerfile, plus a Docker Compose file with PostgreSQL, the app and a jobs runner.
- GitHub Actions CI with five checks:
  - migrations
  - schema drift
  - tests
  - build
  - browser smoke test and Docker image build

## Not built yet

- **Live connectors** for Google Workspace, Microsoft 365, cloud billing (AWS, Azure, GCP) and accounting systems (QuickBooks, Xero). Each needs an app registration or credentials from you. Until they exist, import their exports as CSV/XLSX. Licence activity is only known from such evidence.
- **Row-level security in PostgreSQL.** Tenant isolation is enforced in the application layer and covered by tests; database RLS policies are not added.
- **A queue for jobs (e.g. Redis/BullMQ).** Jobs run through `npm run jobs`, `/api/cron` or an in-process timer.

## Known limitations

- **Email** works through any SMTP server (`EMAIL_PROVIDER=smtp`) but is off by default. It was tested only in "logged" mode here, because no SMTP server was available.
- **The Supabase storage driver** was not tested against a live project. Local-disk storage is tested.
- **Uploads are not virus-scanned.** Add ClamAV or similar if untrusted parties upload files.
- **Exchange rates are entered manually**, to avoid paid rate feeds.
- **English only.**
