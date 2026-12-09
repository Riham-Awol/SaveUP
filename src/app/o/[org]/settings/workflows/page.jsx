import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { WorkflowForm } from "../forms";
import { serialize } from "@/lib/utils";

export default async function WorkflowsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) return <Forbidden />;
  return (
    <Card className="max-w-3xl">
      <CardHeader><CardTitle>Approvals, alerts and security</CardTitle><CardDescription>These settings drive budget alerts, expense claim approval and the two-factor policy for the whole organization.</CardDescription></CardHeader>
      <CardContent><WorkflowForm orgSlug={ctx.org.slug} settings={serialize(ctx.settings)} /></CardContent>
    </Card>
  );
}
