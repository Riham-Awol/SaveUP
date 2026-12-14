<div align="center">

# CostIQ

**Cost intelligence platform that uncovers hidden spend, tracks savings and eliminates waste.**

![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white) ![Claude AI](https://img.shields.io/badge/Claude_AI-D97757?style=flat-square&logo=anthropic&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

---
> Discover hidden costs. Eliminate waste. Maximize savings.

CostIQ is a multi-tenant cost intelligence app for finance, procurement and department leaders. It brings spend, suppliers, SaaS licences, procurement, expense claims, budgets and workforce cost into one place. It finds leakage with evidence and tracks savings from estimate to verified result.

All figures are calculated from the organization's own records; there are no mock dashboards. Estimated savings and verified savings are always kept apart.

- **Stack:** Next.js (App Router, JavaScript/JSX), Tailwind CSS, Radix-based UI, PostgreSQL + Prisma, Zod, decimal.js.
- **Auth:** built-in email/password with database sessions, optional TOTP two-factor sign-in with recovery codes, email verification, password reset, invitations and rate limiting.
- **No paid services required.** Email, cloud storage, AI wording and billing are optional and off by default.

## Quick start

Requirements: Node.js 20+ and PostgreSQL 14+.

```bash
cp .env.example .env
```

In `.env`, set `DATABASE_URL` to an empty PostgreSQL database and set `ENCRYPTION_KEY`. You can generate a key with `openssl rand -base64 32`. Then:

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Open http://localhost:3000. Every demo password is `Demo@12345` (override it with `SEED_PASSWORD`). The demo organizations and every record in them are flagged as demo data, and the app shows a banner saying so.

| Email | Role |
|---|---|
| `superadmin@costiq.local` | Super Administrator (platform, `/admin`) |
| `owner@northwind.test` | Owner |
| `cfo@northwind.test` | CFO: approvals, savings verification, billing |
| `finance@northwind.test` | Finance Manager |
| `procurement@northwind.test` | Procurement Manager |
| `itadmin@northwind.test` | IT Admin: SaaS, licences, integrations |
| `hr@northwind.test` | HR Manager: workforce cost, aggregates only |
| `auditor@northwind.test` | Auditor (read-only) |
| `opsmanager@northwind.test` | Department Manager, Operations data only |
| `marketing@northwind.test` | Department Manager, Marketing data only |
| `employee@northwind.test`, `kaleb@northwind.test` | Employee: submits expense claims |
| `owner@bluefin.test` | Owner of a second, isolated organization |

To wipe the database and load the demo again (refused when `NODE_ENV=production`):

```bash
SEED_RESET=1 npm run db:seed
```

## What is in it

| Area | Pages |
|---|---|
| Overview | Executive dashboard, cost intelligence (category movement, top suppliers, currency exposure), evidence-based assistant |
| Spend | Departments (budget vs actual per department), spend ledger, expense claims with receipts and approvals, project budgets, budgets with alerts |
| Savings | Cost leakage findings with evidence, savings opportunities lifecycle, independent savings verification |
| Areas | IT & SaaS licences, procurement (PO → approval → receipt), suppliers, supplier invoices with three-way matching, HR cost intelligence, marketing campaigns, operations by branch |
| Data & automation | CSV/XLSX imports with preview and duplicate checks, automation rules with dry run, reports (CSV, Excel, PDF) and scheduled reports |
| Administration | Members, roles and permissions, departments, exchange rates, approval and alert settings, plan & billing, API keys and webhooks, append-only audit trail, onboarding checklist |

Rules the app follows:

- Original transaction amount and currency are always stored; the base-currency value is added next to them using the organization's own exchange rates. Unknown rates are refused, never guessed.
- Findings show the records that support them. An invoice is flagged for review, never labelled fraud.
- Licence activity is only known from imported or integrated evidence.
- Marketing ROI is shown only when attributed revenue has been recorded; otherwise the page says what is missing.
- Workforce cost is reported per department only. There are no individual rankings, monitoring or employment recommendations.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Load demo data |
| `npm run roles:sync` | Add new default permissions to existing organizations after an upgrade |
| `npm run jobs` | Run background jobs once |
| `npm test` | Unit and integration tests (Vitest; integration tests use `TEST_DATABASE_URL`) |
| `npm run test:e2e` | Browser smoke test against a running server with the seed loaded |

### Background jobs

The jobs send budget alerts (75/90/100% by default, once per threshold) and re-run scheduled leakage detection. They also run automation rules, deliver scheduled reports, retry webhooks and clear stale import previews. Run them every 15 minutes in one of three ways:

- cron: `*/15 * * * * cd /srv/costiq && npm run jobs`
- HTTP: `POST /api/cron` with `Authorization: Bearer $CRON_SECRET`
- in-process: set `JOBS_INTERVAL_MINUTES`

### Tests

```bash
npm test
```

The suite has 112 unit and integration tests, and the integration tests run on a real PostgreSQL database. They cover tenant isolation and role permissions, department scope, and currency conversion. They also cover detection rules, three-way matching, savings verification, expense approval rules and receipt validation. Other tests check budget alerts, project budgets, campaign metrics, billing signatures, API keys, webhooks, MFA and audit-chain integrity.

To run the browser smoke test, start the app with the seed loaded:

```bash
npm run build && npm start
```

Then, in another terminal:

```bash
npm run test:e2e
```

It signs in as each role and runs 120 checks on pages, exports and permissions. Among them: restricted pages must be denied, an employee claim is auto-approved, a manager approves a claim, MFA sign-in works, and an API key works. Screenshots go to `test-results/e2e/`. The test needs Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`).

## Deployment

### Docker

```bash
cp .env.example .env
```

Set at least `ENCRYPTION_KEY`, `APP_URL` and `CRON_SECRET` in `.env`, then:

```bash
docker compose up -d --build
```

Compose starts PostgreSQL, the app (it applies migrations on start) and a small jobs runner that calls `/api/cron` every 15 minutes. Uploaded receipts and import files live in the `uploads` volume. To load the demo data once:

```bash
docker compose exec app npm run db:seed
```

### Any Node host

Run `npm ci && npm run build`, then `npm run db:migrate && npm start` with the variables from `.env.example`. Put it behind HTTPS (an `https` `APP_URL` turns on secure cookies), and schedule the jobs as described above.

### CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests:

1. Migrations on an empty database.
2. A schema-drift check.
3. All unit and integration tests.
4. A production build.
5. The browser smoke test against the seeded app.

## Configuration

All settings are documented in [.env.example](.env.example). Optional integrations are off until you configure them:

| Setting | Default | To turn it on |
|---|---|---|
| `ENCRYPTION_KEY` | none (required in production) | `openssl rand -base64 32`. Encrypts 2FA secrets and webhook signing secrets. Changing it later makes existing ones unreadable. |
| `EMAIL_PROVIDER` | `none`: every email is recorded in the `EmailLog` table, and invitation links are shown to the admin | `smtp` plus the `SMTP_*` values |
| `STORAGE_DRIVER` | `local` disk | `supabase` plus the three `SUPABASE_*` values |
| `AI_PROVIDER` | `none`: the assistant answers from your data with built-in rules | `anthropic` plus `ANTHROPIC_API_KEY`. The model only rewords the evidence-based answer. |
| `BILLING_PROVIDER` | `none`: no plan limits | `stripe` plus `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_TEAM`, `STRIPE_PRICE_BUSINESS`. Point a Stripe webhook at `/api/billing/webhook`. Plans change only from signed Stripe events. |
| `WEBHOOK_ALLOW_PRIVATE` | `false`: outbound webhooks only reach public https URLs | `true` in local development only |

Connectors for Google Workspace, Microsoft 365, cloud billing and accounting systems are not built yet; import their exports as CSV/XLSX in the meantime. See [docs/STATUS.md](docs/STATUS.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): layout, tenancy, security model, roles and data rules
- [docs/STATUS.md](docs/STATUS.md): what is implemented, how it was verified, and what is not built yet
- [docs/costiq/PLAN.md](docs/costiq/PLAN.md): the original design document

---

## 👩‍💻 Author

**Riham Awol**: Full-Stack Developer

[![GitHub](https://img.shields.io/badge/GitHub-Riham--Awol-181717?style=flat-square&logo=github)](https://github.com/Riham-Awol) [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-E11D48?style=flat-square&logo=googlechrome&logoColor=white)](https://portfolio-psi-five-pybfliaesh.vercel.app)
