"use client";
import { useState } from "react";
import { Plus, Trash2, Pencil, Copy, Check, Ban, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { EntityForm, FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction, ActionButton } from "@/components/app/confirm";
import * as O from "@/server/actions/org";
import * as v from "@/lib/validation";
import { CURRENCIES } from "@/lib/constants";
import { PERMISSIONS, PERMISSION_GROUPS } from "@/lib/permissions";

export function OrgSettingsForm({ orgSlug, org }) {
  return (
    <EntityForm orgSlug={orgSlug} schema={v.orgSettingsSchema} action={O.updateOrgSettingsAction} successMessage="Settings saved" defaultValues={org}
      fields={[
        { name: "name", label: "Organization name", required: true, col: 2 },
        { name: "email", label: "Billing email" }, { name: "phone", label: "Phone" },
        { name: "website", label: "Website" }, { name: "taxId", label: "Tax ID / TIN" },
        { name: "address", label: "Address", type: "textarea", rows: 2 },
        { name: "baseCurrency", label: "Base (reporting) currency", type: "select", options: CURRENCIES.map((c) => ({ value: c, label: c })), placeholder: false, help: "Consolidated reports convert into this currency using your exchange rates." },
        { name: "primaryColor", label: "Brand color", type: "color" },
        { name: "logoUrl", label: "Logo URL (https)", placeholder: "https://…/logo.png" },
      ]} />
  );
}

export function WorkflowForm({ orgSlug, settings }) {
  return (
    <EntityForm orgSlug={orgSlug} schema={v.workflowSettingsSchema} action={O.updateWorkflowSettingsAction} successMessage="Workflow settings saved" defaultValues={{ ...settings, budgetThresholds: (settings.budgetThresholds || []).join(", ") }}
      fields={[
        { name: "budgetThresholds", label: "Budget alert thresholds (%)", help: "Comma separated, e.g. 75, 90, 100 (100 = overrun)", col: 2 },
        { name: "expenseAutoApproveBelow", label: "Auto-approve expense claims up to (base currency; 0 = never)", type: "number", help: "Claims at or below this converted amount skip manual approval. The claimant can never approve their own claim." },
        { name: "expenseReceiptRequiredAbove", label: "Require a receipt above (base currency; 0 = always)", type: "number" },
        { name: "requireMfa", label: "Require two-factor authentication for every member", type: "checkbox", help: "Members without it are sent to Account to set it up before they can continue. Turn it on for yourself first." },
      ]} />
  );
}

export function InviteDialog({ orgSlug, roles }) {
  const [link, setLink] = useState(null);
  return (
    <>
      <FormDialog trigger={<Button size="sm"><Plus /> Invite member</Button>} title="Invite a member" description="An invitation link valid for 7 days is created (and emailed if email is configured)." orgSlug={orgSlug} schema={v.inviteSchema} action={O.inviteMemberAction} successMessage="Invitation created"
        fields={[{ name: "email", label: "Email", type: "email", required: true, col: 2 }, { name: "roleId", label: "Role", type: "select", options: roles.map((r) => ({ value: r.id, label: r.name })), required: true }]}
        defaultValues={{ roleId: roles.find((r) => r.key === "EMPLOYEE")?.id }}
        onSuccess={(data) => setLink(data.link)} />
      {link && (
        <div className="mt-3 flex items-center gap-2 rounded-md border bg-emerald-50 p-2 text-xs">
          <code className="flex-1 break-all">{link}</code>
          <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copied"); }}><Copy /> Copy</Button>
        </div>
      )}
    </>
  );
}

export function MemberRowActions({ orgSlug, m, roles, departments, isSelf }) {
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit member"><Pencil /></Button>} title={`Edit ${m.user.name}`} orgSlug={orgSlug} schema={v.memberUpdateSchema} action={O.updateMemberAction} successMessage="Member updated"
        fields={[{ name: "roleId", label: "Role", type: "select", options: roles.map((r) => ({ value: r.id, label: r.name })), placeholder: false }, { name: "departmentId", label: "Department", type: "select", options: departments }, { name: "jobTitle", label: "Job title" }, { name: "status", label: "Status", type: "select", options: [{ value: "ACTIVE", label: "Active" }, { value: "SUSPENDED", label: "Suspended" }], placeholder: false }]}
        defaultValues={{ membershipId: m.id, roleId: m.roleId, departmentId: m.departmentId || "", jobTitle: m.jobTitle || "", status: m.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE" }}
        transform={(d) => ({ ...d, membershipId: m.id })} />
      {!isSelf && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Remove member"><Trash2 /></Button>} title={`Remove ${m.user.name}?`} description="They lose access immediately. Their records and audit entries are kept." destructive confirmLabel="Remove" action={O.removeMemberAction} orgSlug={orgSlug} buildInput={() => m.id} success="Member removed" />}
    </span>
  );
}

export function RevokeInvite({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Revoke invitation"><Ban /></Button>} title="Revoke invitation?" destructive confirmLabel="Revoke" action={O.revokeInvitationAction} orgSlug={orgSlug} buildInput={() => id} success="Invitation revoked" />;
}

export function RoleEditor({ orgSlug, role, trigger }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(role?.name || "");
  const [description, setDescription] = useState(role?.description || "");
  const [perms, setPerms] = useState(new Set(role?.permissions || []));
  const [busy, setBusy] = useState(false);
  const toggle = (k) => setPerms((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const save = async () => {
    setBusy(true);
    const res = await O.saveRoleAction(orgSlug, { id: role?.id, name, description, permissions: [...perms] });
    setBusy(false);
    if (res.ok) { toast.success("Role saved"); setOpen(false); window.location.reload(); } else toast.error(res.error);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title={role ? `Edit role: ${role.name}` : "New custom role"} description="Permissions are enforced on the server for every action and query.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-medium">Name</span><input className="h-9 w-full rounded-md border px-3" value={name} onChange={(e) => setName(e.target.value)} disabled={role?.isSystem} /></label>
            <label className="space-y-1 text-sm"><span className="font-medium">Description</span><input className="h-9 w-full rounded-md border px-3" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          </div>
          <div className="grid max-h-[50vh] gap-4 overflow-y-auto sm:grid-cols-2">
            {PERMISSION_GROUPS.map((g) => (
              <div key={g.label}>
                <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{g.label}</div>
                {g.keys.map((k) => <label key={k} className="flex items-start gap-2 py-0.5 text-sm"><Checkbox checked={perms.has(k)} onChange={() => toggle(k)} className="mt-0.5" /><span>{PERMISSIONS[k]}<span className="block font-mono text-[10px] text-muted-foreground">{k}</span></span></label>)}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save} disabled={busy || !name.trim()}><Check /> Save role</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteRole({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete role"><Trash2 /></Button>} title="Delete role?" description="Roles still assigned to members cannot be deleted." destructive confirmLabel="Delete" action={O.deleteRoleAction} orgSlug={orgSlug} buildInput={() => id} success="Role deleted" />;
}

/** Simple-list editor (departments). */
export function SimpleItem({ orgSlug, kind, item }) {
  const cfg = {
    department: { save: O.saveDepartmentAction, del: O.deleteDepartmentAction, schema: v.departmentSchema, label: "department" },
  }[kind];
  if (!item) return <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Add {cfg.label}</Button>} title={`New ${cfg.label}`} orgSlug={orgSlug} schema={cfg.schema} action={cfg.save} successMessage="Saved" fields={[{ name: "name", label: "Name", required: true, col: 2 }]} defaultValues={{}} />;
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Rename"><Pencil /></Button>} title={`Rename ${cfg.label}`} orgSlug={orgSlug} schema={cfg.schema} action={cfg.save} successMessage="Saved" fields={[{ name: "name", label: "Name", required: true, col: 2 }]} defaultValues={{ name: item.name }} transform={(d) => ({ ...d, id: item.id })} />
      {cfg.del && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete"><Trash2 /></Button>} title={`Delete ${cfg.label}?`} destructive confirmLabel="Delete" action={cfg.del} orgSlug={orgSlug} buildInput={() => item.id} success="Deleted" />}
      {cfg.toggle && <ActionButton size="icon" variant="ghost" action={cfg.toggle} orgSlug={orgSlug} input={item.id} success={item.archived ? "Category enabled" : "Category archived"} aria-label="Toggle"><Power /></ActionButton>}
    </span>
  );
}

