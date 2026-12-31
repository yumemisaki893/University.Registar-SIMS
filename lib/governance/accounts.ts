"use server";

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { assignRoleSchema, assignScopeSchema, createUserSchema } from "@/lib/governance/schemas";
import {
  ADMIN_ONLY_GRANT_ROLES, CAPABILITIES, ICT_ADMIN_APPROVAL_ROLES, can,
} from "@/lib/governance/permissions";
import { InsufficientRoleError } from "@/lib/governance/errors";
import { logReadAccess } from "@/lib/governance/read-log";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { accessibleDepartmentIds } from "@/lib/governance/scope";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

// SENIOR_ADMIN has the sole privilege to create profiles, rename accounts,
// and grant roles/scopes (see updateUserName, createUser, assignRole, assignDepartmentScope).
const ACCT_ROLES = ["SENIOR_ADMIN"] as const;

function assertGrantable(actorRole: string, targetRole: string, opts?: { viaCreateUser?: boolean }): { pendingApproval: boolean } {
  if ((ADMIN_ONLY_GRANT_ROLES as readonly string[]).includes(targetRole)) {
    if (!(["ADMIN", "SENIOR_ADMIN"] as const).includes(actorRole as "ADMIN" | "SENIOR_ADMIN")) {
      if (opts?.viaCreateUser) {
        throw new InsufficientRoleError(`${targetRole} can only be provisioned by an existing ADMIN (separation of duties). Use assignRole to propose a PENDING_APPROVAL assignment.`);
      }
      return { pendingApproval: true };
    }
    return { pendingApproval: false };
  }
  if (actorRole === "ICT_ADMIN" && (ICT_ADMIN_APPROVAL_ROLES as readonly string[]).includes(targetRole)) {
    // createUser provisioning path activates immediately (spec §11 ICT_ADMIN account creation);
    // standalone assignRole goes through dual approval.
    return { pendingApproval: opts?.viaCreateUser ? false : true };
  }
  return { pendingApproval: false };
}

/**
 * Create a user account (ICT_ADMIN/ADMIN). Creates RoleAssignment ledger +
 * department scopes, sets a password-setup token, notifies the user.
 * Grantability enforced per SoD rules.
 */
export async function createUser(input: unknown): Promise<ActionResult<{ id: string; email: string; setupLink: string | null }>> {
  try {
    const data = createUserSchema.parse(input);
    const actor = await requireRole(...ACCT_ROLES);
    if (!can(actor.role, CAPABILITIES.userCreate)) throw new InsufficientRoleError("Your role cannot create user accounts.");
    assertGrantable(actor.role, data.role, { viaCreateUser: true });
    const token = randomBytes(24).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const setupLink = data.sendSetupLink ? `/reset-password?token=${token}` : null;
    const name = `${data.firstName} ${data.lastName}`.trim();
    const row = await withAudit(
      { action: "governance.user.create", entityType: "User", roles: [...ACCT_ROLES], departmentId: data.departmentIds?.[0] ?? null, campusId: data.campusId ?? null, contextJson: { reason: data.reason, role: data.role } },
      async (tx) => {
        const clash = await tx.user.findUnique({ where: { email: data.email.toLowerCase() }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("EMAIL_TAKEN", 409, "A user with this email already exists.");
        if (data.username) {
          const nameClash = await tx.user.findUnique({ where: { username: data.username }, select: { id: true } }).catch(() => null);
          if (nameClash) throw coded("USERNAME_TAKEN", 409, "That username is already taken.");
        }
        const created = await tx.user.create({
          data: {
            email: data.email.toLowerCase(),
            username: data.username ?? null,
            name,
            role: data.role as never,
            isActive: true,
            passwordResetTokenHash: setupLink ? tokenHash : null,
            passwordResetExpiresAt: setupLink ? new Date(Date.now() + 7 * 86400000) : null,
            ...(data.departmentIds?.[0] ? { defaultDepartmentId: data.departmentIds[0] } : {}),
          },
          select: { id: true, email: true },
        });
        await tx.roleAssignment.create({
          data: {
            userId: created.id, role: data.role, reason: data.reason,
            status: "ACTIVE", assignedById: actor.id,
            departmentId: data.departmentIds?.[0] ?? null,
          },
        });
        for (const deptId of data.departmentIds ?? []) {
          await tx.userDepartmentScope.create({
            data: {
              userId: created.id, departmentId: deptId,
              roleInDepartment: data.role === "DEPARTMENT_REGISTRAR" ? "REGISTRAR" : data.role === "DEPARTMENT_ADMIN" ? "ADMIN" : data.role === "DEPARTMENT_HEAD" ? "HEAD" : data.role === "OBSERVER" ? "OBSERVER" : "FACULTY",
              campusId: data.campusId ?? null,
              grantedById: actor.id,
              isDefault: deptId === data.departmentIds?.[0],
            },
          }).catch(() => undefined);
        }
        return { entityId: created.id, value: { id: created.id, email: created.email, setupLink } };
      },
    );
    await notify({ recipientId: row.id, type: "governance.user.create", title: "Your account was created", body: setupLink ? `An account was created for you. Finish setting your password: ${setupLink}` : "An account was created for you. Contact ICT for sign-in instructions.", linkUrl: "/login" }).catch(() => undefined);
    revalidateTag("governance-users", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateUser(userId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "governance.user.deactivate", entityType: "User", roles: [...ACCT_ROLES], contextJson: { reason: parsed.reason } },
      async (tx, actor) => {
        if (actor.id === userId) throw coded("SELF_DEACTIVATE_FORBIDDEN", 409, "You cannot deactivate your own account.");
        const updated = await tx.user.update({
          where: { id: userId },
          data: { isActive: false, tokenVersion: { increment: 1 } },
          select: { id: true },
        });
        await tx.roleAssignment.updateMany({ where: { userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.id, revocationReason: parsed.reason } });
        await tx.userDepartmentScope.updateMany({ where: { userId, isActive: true }, data: { isActive: false } });
        // Keep User.role as the last primary role; RoleAssignment ledger shows REVOKED.
        return { entityId: userId, value: updated };
      },
    );
    revalidateTag("governance-users", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reactivateUser(userId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "governance.user.reactivate", entityType: "User", roles: [...ACCT_ROLES] },
      async (tx) => {
        const updated = await tx.user.update({ where: { id: userId }, data: { isActive: true }, select: { id: true } });
        return { entityId: userId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function resetUserPassword(userId: string): Promise<ActionResult<{ resetLink: string }>> {
  try {
    const actor = await requireRole(...ACCT_ROLES);
    const token = randomBytes(24).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await withAudit(
      { action: "governance.user.password.reset", entityType: "User", roles: [...ACCT_ROLES] },
      async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: new Date(Date.now() + 2 * 86400000), tokenVersion: { increment: 1 } },
        });
        return { entityId: userId, value: { ok: true } };
      },
    );
    const resetLink = `/reset-password?token=${token}`;
    await notify({ recipientId: userId, type: "governance.user.password.reset", title: "Password reset requested", body: `Use this link within 48 hours to set a new password: ${resetLink}`, linkUrl: "/login" }).catch(() => undefined);
    void actor;
    return { ok: true, data: { resetLink } };
  } catch (err) { return fail(err); }
}

/**
 * SENIOR_ADMIN sets a new password directly (takes effect immediately, all
 * existing sessions invalidated via tokenVersion bump). SENIOR_ADMIN only.
 */
export async function setUserPassword(userId: string, newPassword: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ userId: z.string().min(1), newPassword: z.string().min(10, "Password must be at least 10 characters.") }).parse({ userId, newPassword });
    const passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    const row = await withAudit(
      { action: "governance.user.password.set", entityType: "User", roles: [...ACCT_ROLES] },
      async (tx) => {
        const updated = await tx.user.update({
          where: { id: parsed.userId },
          data: { passwordHash, passwordResetTokenHash: null, passwordResetExpiresAt: null, tokenVersion: { increment: 1 } },
          select: { id: true },
        });
        return { entityId: updated.id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completePasswordReset(token: string, newPassword: string): Promise<ActionResult<{ ok: true }>> {
  try {
    const parsed = z.object({ token: z.string().min(10), newPassword: z.string().min(10, "Password must be at least 10 characters.") }).parse({ token, newPassword });
    const hash = createHash("sha256").update(parsed.token).digest("hex");
    const user = await prisma.user.findFirst({ where: { passwordResetTokenHash: hash }, select: { id: true, passwordResetExpiresAt: true } });
    if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
      return { ok: false, error: { code: "RESET_TOKEN_INVALID", status: 422, message: "This reset link is invalid or expired." } };
    }
    const passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, passwordResetTokenHash: null, passwordResetExpiresAt: null, tokenVersion: { increment: 1 } },
    });
    await writeAudit({ actorId: user.id, action: "governance.user.password.reset", entityType: "User", entityId: user.id, after: { completed: true } }).catch(() => undefined);
    return { ok: true, data: { ok: true as const } };
  } catch (err) { return fail(err); }
}

export async function forceUserLogout(userId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "governance.user.logout.force", entityType: "User", roles: [...ACCT_ROLES] },
      async (tx) => {
        const updated = await tx.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } }, select: { id: true } });
        return { entityId: userId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Assign a role (ledger). SoD: no self-grant (SELF_GRANT_FORBIDDEN);
 * ICT_ADMIN granting ADMIN/REGISTRAR_DIRECTOR/ICT_SENIOR or DR/DA/DH creates
 * PENDING_APPROVAL; ADMIN grants directly. ACTIVE grants also set User.role.
 */
/** SENIOR_ADMIN sole privilege: rename an account (User.name). */
export async function updateUserName(userId: string, name: string): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const parsed = z.object({ userId: z.string().min(1), name: z.string().trim().min(1) }).parse({ userId, name });
    const row = await withAudit(
      { action: "governance.user.rename", entityType: "User", roles: [...ACCT_ROLES], contextJson: { newName: parsed.name } },
      async (tx) => {
        const updated = await tx.user.update({ where: { id: parsed.userId }, data: { name: parsed.name }, select: { id: true, name: true } });
        return { entityId: updated.id, value: { id: updated.id, name: updated.name ?? parsed.name } };
      },
    );
    revalidateTag("governance-users", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignRole(input: unknown): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const data = assignRoleSchema.parse(input);
    const actor = await requireRole(...ACCT_ROLES);
    if (actor.id === data.userId) {
      return { ok: false, error: { code: "SELF_GRANT_FORBIDDEN", status: 403, message: "You cannot grant roles to yourself (separation of duties)." } };
    }
    const { pendingApproval } = assertGrantable(actor.role, data.role);
    const status = pendingApproval ? "PENDING_APPROVAL" : "ACTIVE";
    const row = await withAudit(
      { action: "governance.role.assign", entityType: "RoleAssignment", roles: [...ACCT_ROLES], departmentId: data.departmentId ?? null, contextJson: { reason: data.reason, role: data.role, targetUserId: data.userId } },
      async (tx) => {
        await tx.user.findUniqueOrThrow({ where: { id: data.userId } });
        const created = await tx.roleAssignment.create({
          data: {
            userId: data.userId, role: data.role, departmentId: data.departmentId ?? null,
            reason: data.reason, status: status as never,
            requiresApproval: pendingApproval || Boolean(data.requiresApproval),
            assignedById: actor.id,
          },
          select: { id: true, status: true },
        });
        if (status === "ACTIVE") {
          await tx.user.update({ where: { id: data.userId }, data: { role: data.role as never } });
        }
        return { entityId: created.id, value: { id: created.id, status: created.status } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveRoleAssignment(assignmentId: string, decision: "APPROVED" | "REJECTED", note?: string): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const parsed = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().optional() }).parse({ decision, note });
    const row = await withAudit(
      { action: "governance.role.approval", entityType: "RoleAssignment", roles: [...ACCT_ROLES], contextJson: { decision, note } },
      async (tx, actor) => {
        const assignment = await tx.roleAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
        if (assignment.status !== "PENDING_APPROVAL") throw coded("NOT_PENDING", 409, `Assignment is ${assignment.status}, not PENDING_APPROVAL.`);
        const status = parsed.decision === "APPROVED" ? "ACTIVE" : "REJECTED";
        const updated = await tx.roleAssignment.update({
          where: { id: assignmentId },
          data: { status: status as never, approvedById: actor.id, approvedAt: new Date(), approvalNote: parsed.note ?? null },
          select: { id: true, status: true, userId: true, role: true },
        });
        if (status === "ACTIVE") {
          await tx.user.update({ where: { id: updated.userId }, data: { role: updated.role as never } });
        }
        return { entityId: assignmentId, value: { id: updated.id, status: updated.status } };
      },
    );
    revalidateTag("governance-users", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function revokeRole(assignmentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "governance.role.revoke", entityType: "RoleAssignment", roles: [...ACCT_ROLES], contextJson: { reason: parsed.reason } },
      async (tx, actor) => {
        const assignment = await tx.roleAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
        const updated = await tx.roleAssignment.update({
          where: { id: assignmentId },
          data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.id, revocationReason: parsed.reason },
          select: { id: true, userId: true, role: true },
        });
        const stillActive = await tx.roleAssignment.findFirst({ where: { userId: updated.userId, role: updated.role, status: "ACTIVE" } });
        if (!stillActive) {
          const user = await tx.user.findUnique({ where: { id: updated.userId }, select: { role: true } });
          if (user?.role === updated.role) await tx.user.update({ where: { id: updated.userId }, data: { role: "STUDENT" as never } });
        }
        return { entityId: assignmentId, value: { id: updated.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignDepartmentScope(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = assignScopeSchema.parse(input);
    const actor = await requireRole(...ACCT_ROLES);
    if (actor.role === "ICT_ADMIN" && ["REGISTRAR", "ADMIN", "HEAD"].includes(data.roleInDepartment) && actor.id === data.userId) {
      return { ok: false, error: { code: "SELF_GRANT_FORBIDDEN", status: 403, message: "ICT staff department scopes are limited to OBSERVER/ICT_SUPPORT; no self-grant of academic scope." } };
    }
    const ctx = { departmentId: data.departmentId, campusId: data.campusId ?? null };
    const row = await withAudit(
      { action: "governance.scope.assign", entityType: "UserDepartmentScope", roles: [...ACCT_ROLES], ...ctx, contextJson: { reason: data.reason, userId: data.userId, roleInDepartment: data.roleInDepartment } },
      async (tx) => {
        await tx.user.findUniqueOrThrow({ where: { id: data.userId } });
        await tx.department.findUniqueOrThrow({ where: { id: data.departmentId } });
        const existingScope = await tx.userDepartmentScope.findFirst({ where: { userId: data.userId, departmentId: data.departmentId, roleInDepartment: data.roleInDepartment, campusId: data.campusId ?? null } });
        const created = existingScope
          ? await tx.userDepartmentScope.update({ where: { id: existingScope.id }, data: { isActive: true, grantedById: actor.id, expiresAt: data.expiresAt ?? null }, select: { id: true } })
          : await tx.userDepartmentScope.create({
              data: {
                userId: data.userId, departmentId: data.departmentId, roleInDepartment: data.roleInDepartment,
                campusId: data.campusId ?? null, grantedById: actor.id, expiresAt: data.expiresAt ?? null,
              },
              select: { id: true },
            });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function revokeDepartmentScope(scopeId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "governance.scope.revoke", entityType: "UserDepartmentScope", roles: [...ACCT_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.userDepartmentScope.update({
          where: { id: scopeId },
          data: { isActive: false },
          select: { id: true },
        });
        return { entityId: scopeId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const LIST_ROLES = ["SENIOR_ADMIN", "ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR", "DEPARTMENT_ADMIN", "DEPARTMENT_REGISTRAR"] as const;

export async function listUsers(input?: unknown): Promise<ActionResult<{ rows: unknown[]; total: number; page: number; pageSize: number }>> {
  try {
    const parsed = z.object({
      q: z.string().trim().optional(), role: z.string().trim().optional(),
      departmentId: z.string().optional(), campusId: z.string().optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
      page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(input ?? {});
    const actor = await requireRole(...LIST_ROLES);
    await enforceAccessLimit(actor, "user.list", { departmentId: parsed.departmentId ?? null, campusId: parsed.campusId ?? null });
    const scopedDepts = (actor.role === "DEPARTMENT_ADMIN" || actor.role === "DEPARTMENT_REGISTRAR")
      ? await accessibleDepartmentIds(actor)
      : null;
    const where: Prisma.UserWhereInput = {
      ...(parsed.role ? { role: parsed.role as never } : {}),
      ...(parsed.status ? { isActive: parsed.status === "ACTIVE" } : {}),
      ...(parsed.q ? { OR: [{ email: { contains: parsed.q, mode: "insensitive" as const } }, { name: { contains: parsed.q, mode: "insensitive" as const } }] } : {}),
      ...(scopedDepts ? { departmentScopes: { some: { departmentId: { in: [...scopedDepts] }, isActive: true } } } : {}),
      ...(parsed.departmentId ? { departmentScopes: { some: { departmentId: parsed.departmentId, isActive: true } } } : {}),
      ...(parsed.campusId ? { departmentScopes: { some: { campusId: parsed.campusId, isActive: true } } } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where, orderBy: { createdAt: "desc" },
        skip: (parsed.page - 1) * parsed.pageSize, take: parsed.pageSize,
        select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, departmentScopes: { where: { isActive: true }, include: { department: { select: { code: true, name: true } } } } },
      }),
      prisma.user.count({ where }),
    ]);
    await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "user.list", entityType: "User", entityId: "list", departmentId: parsed.departmentId ?? null, campusId: parsed.campusId ?? null, outcome: "ALLOWED" });
    return { ok: true, data: { rows: JSON.parse(JSON.stringify(rows)), total, page: parsed.page, pageSize: parsed.pageSize } };
  } catch (err) { return fail(err); }
}

export async function createAccessLimit(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      userId: z.string().optional(), role: z.string().optional(),
      departmentId: z.string().optional(), campusId: z.string().optional(),
      actionType: z.string().trim().min(1), windowMinutes: z.coerce.number().int().min(1).default(1440),
      maxCount: z.coerce.number().int().min(1), reason: z.string().trim().min(5),
    }).parse(input);
    const isOverride = Boolean(parsed.userId || parsed.role);
    const row = await withAudit(
      { action: isOverride ? "governance.accesslimit.override" : "governance.accesslimit.create", entityType: "UserAccessLimit", roles: [...ACCT_ROLES], departmentId: parsed.departmentId ?? null, campusId: parsed.campusId ?? null, contextJson: { reason: parsed.reason, actionType: parsed.actionType, maxCount: parsed.maxCount } },
      async (tx, actor) => {
        const created = await tx.userAccessLimit.create({
          data: {
            userId: parsed.userId ?? null, role: parsed.role ?? null,
            departmentId: parsed.departmentId ?? null, campusId: parsed.campusId ?? null,
            actionType: parsed.actionType, windowMinutes: parsed.windowMinutes, maxCount: parsed.maxCount,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function listAccessLimits(): Promise<Array<Record<string, unknown>>> {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const rows = await prisma.userAccessLimit.findMany({ orderBy: { createdAt: "desc" }, take: 200 }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}

export async function listAccessViolations(): Promise<Array<Record<string, unknown>>> {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const rows = await prisma.accessLimitViolation.findMany({ orderBy: { attemptedAt: "desc" }, take: 200 }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}

export async function getUser(userId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    if (!(LIST_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Insufficient role to view user records.");
    await enforceAccessLimit(actor, "user.view");
    const row = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        departmentScopes: { include: { department: { select: { id: true, code: true, name: true } } } },
        roleAssignments: { orderBy: { assignedAt: "desc" }, take: 50 },
      },
    });
    if (!row) throw coded("USER_NOT_FOUND", 404, "User not found.");
    if ((actor.role === "DEPARTMENT_ADMIN" || actor.role === "DEPARTMENT_REGISTRAR")) {
      const allowed = await accessibleDepartmentIds(actor);
      const targetDepts = row.departmentScopes.map((s) => s.departmentId);
      const inScope = allowed === null || targetDepts.some((d) => allowed.has(d));
      if (!inScope && actor.id !== userId) {
        await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "user.view", entityType: "User", entityId: userId, outcome: "DENIED", reason: "Out of department scope" });
        throw coded("DEPARTMENT_ACCESS_DENIED", 403, "User is outside your department scope.");
      }
    }
    await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "user.view", entityType: "User", entityId: userId, outcome: "ALLOWED" });
    return { ok: true, data: JSON.parse(JSON.stringify(row)) as Record<string, unknown> };
  } catch (err) { return fail(err); }
}
