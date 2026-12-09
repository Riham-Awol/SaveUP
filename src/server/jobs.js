import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";
import { runBudgetAlerts } from "@/server/cost/budget-alerts";
import { runDetection } from "@/server/cost/detection";
import { usersWithPermission } from "@/lib/notify";
import { runDueSchedules } from "@/server/platform/scheduled-reports";
import { deliverPending } from "@/server/platform/webhooks";

const DAY = 86400000;

/**
 * Periodic maintenance. Idempotent: every notification is guarded by a
 * "notified at" marker so repeated runs never spam users.
 * Run via `npm run jobs`, the /api/cron endpoint, or JOBS_INTERVAL_MINUTES.
 */
export async function runJobs(now = new Date()) {
  const result = { budgetAlerts: 0, costFindings: 0, automations: 0 };
  const orgs = await prisma.organization.findMany({ where: { suspendedAt: null } });
  for (const org of orgs) {
    const s = { ...DEFAULT_ORG_SETTINGS, ...(org.settings || {}) };

    // 1. Budget alerts (department/category budgets and project budgets)
    result.budgetAlerts += await runBudgetAlerts(org, { now, thresholds: s.budgetThresholds });

    // 2. Cost leakage detection (only for orgs that hold cost data)
    const hasCostData = (await prisma.spendTransaction.count({ where: { orgId: org.id }, take: 1 })) + (await prisma.subscription.count({ where: { orgId: org.id }, take: 1 })) + (await prisma.supplierInvoice.count({ where: { orgId: org.id }, take: 1 }));
    if (hasCostData) {
      const r = await runDetection(org, { now });
      result.costFindings += r.created;
      result.automations += r.automation?.fired || 0;
      if (r.created) {
        const recipients = await usersWithPermission(org.id, "savings.manage");
        await notify(prisma, { orgId: org.id, userIds: recipients, type: "COST_FINDING", title: `${r.created} new cost finding(s) to review`, link: `/o/${org.slug}/cost/leakage` });
      }
    }
  }
  // Scheduled reports and webhook deliveries (retries with backoff)
  const sched = await runDueSchedules(now);
  result.scheduledReports = sched.delivered;
  const hooks = await deliverPending({ now });
  result.webhooksDelivered = hooks.delivered;
  result.webhooksFailed = hooks.failed;
  // Abandoned import previews
  await prisma.importJob.updateMany({ where: { status: "PREVIEW", createdAt: { lt: new Date(now - 7 * DAY) } }, data: { status: "CANCELLED" } });
  // Housekeeping
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.verificationToken.deleteMany({ where: { expiresAt: { lt: new Date(now - 7 * DAY) } } });
  await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  return result;
}
