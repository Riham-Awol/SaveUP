import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { TabNav } from "@/components/app/filters";

export const metadata = { title: "Settings" };

export default async function SettingsLayout({ children, params }) {
  const ctx = await pageCtx(params);
  const b = `/o/${ctx.org.slug}/settings`;
  const s = hasPerm(ctx, "settings.manage");
  const tabs = [
    { href: b, label: "General" },
    hasPerm(ctx, "member.manage") && { href: `${b}/members`, label: "Members & invitations" },
    hasPerm(ctx, "role.manage") && { href: `${b}/roles`, label: "Roles & permissions" },
    s && { href: `${b}/structure`, label: "Departments" },
    hasPerm(ctx, "cost.view_all") && { href: `${b}/rates`, label: "Exchange rates" },
    s && { href: `${b}/workflows`, label: "Approvals & security" },
    hasPerm(ctx, "billing.manage") && { href: `${b}/billing`, label: "Plan & billing" },
    hasPerm(ctx, "integration.manage") && { href: `${b}/integrations`, label: "API keys & webhooks" },
  ].filter(Boolean);
  return (
    <div>
      <PageHeader title="Settings" description={`Organization settings for ${ctx.org.name}. Your personal profile, password and sessions are under Account.`} />
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
