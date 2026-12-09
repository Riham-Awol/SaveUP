"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as org from "@/server/org";

export const updateOrgSettingsAction = orgAction(v.orgSettingsSchema, (ctx, d) => org.updateOrgSettings(ctx, d));
export const updateWorkflowSettingsAction = orgAction(v.workflowSettingsSchema, (ctx, d) => org.updateWorkflowSettings(ctx, d));
export const inviteMemberAction = orgAction(v.inviteSchema, (ctx, d) => org.inviteMember(ctx, d));
export const revokeInvitationAction = orgAction(v.id, (ctx, id) => org.revokeInvitation(ctx, id));
export const updateMemberAction = orgAction(v.memberUpdateSchema, (ctx, d) => org.updateMember(ctx, d));
export const removeMemberAction = orgAction(v.id, (ctx, id) => org.removeMember(ctx, id));
export const saveRoleAction = orgAction(v.roleSchema, (ctx, d) => org.saveRole(ctx, d));
export const deleteRoleAction = orgAction(v.id, (ctx, id) => org.deleteRole(ctx, id));
export const saveDepartmentAction = orgAction(v.departmentSchema, (ctx, d) => org.saveDepartment(ctx, d));
export const deleteDepartmentAction = orgAction(v.id, (ctx, id) => org.deleteDepartment(ctx, id));
export const addExchangeRateAction = orgAction(v.exchangeRateSchema, (ctx, d) => org.addExchangeRate(ctx, d));
export const updateNotificationPrefsAction = orgAction(z.record(z.string(), z.object({ inApp: z.boolean().optional(), email: z.boolean().optional() })), (ctx, d) => org.updateNotificationPrefs(ctx, d));
export const markNotificationsReadAction = orgAction(z.array(z.string().max(64)).max(500).optional(), (ctx, ids) => org.markNotificationsRead(ctx, ids));

