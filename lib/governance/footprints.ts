"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { FootprintAccessDeniedError } from "@/lib/governance/errors";
import { classifyTarget, type FootprintClass } from "@/lib/governance/footprint-targets";
import { canViewFootprint, canViewFootprintSync, type FootprintTargetInfo } from "@/lib/governance/footprint-visibility";
import { logReadAccess } from "@/lib/governance/read-log";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { evaluateAccess } from "@/lib/security/context";
import { getActiveDeptScopes, departmentClosure } from "@/lib/governance/scope";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof FootprintAccessDeniedError) {
    return { ok: false, error: { code: "FOOTPRINT_ACCESS_DENIED", status: 403, message: err.message } };
  }
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

async function loadTarget(targetUserId: string) {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true, email: true, name: true, role: true, isActive: true, createdAt: true,
      faculty: { select: { id: true, departmentId: true } },
      departmentScopes: { where: { isActive: true }, select: { departmentId: true, roleInDepartment: true, campusId: true } },
      linkedStudent: { select: { id: true, studentId: true, departmentId: true } },
    },
  });
  if (!user) return null;
  const classification = classifyTarget({
    id: user.id, role: user.role,
    faculty: user.faculty ? { id: user.faculty.id, departmentId: user.faculty.departmentId } : null,
    departmentScopes: user.departmentScopes,
  });
  const info: FootprintTargetInfo = {
    id: user.id,
    classification,
    facultyDepartmentId: user.faculty?.departmentId ?? user.linkedStudent?.departmentId ?? null,
  };
  return { user, info };
}

const filterSchema = z.object({
  dateRange: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }).optional(),
  actionTypes: z.array(z.string()).optional(),
  outcome: z.enum(["SUCCESS", "FAILURE", "DENIED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
type FootprintFilter = z.infer<typeof filterSchema>;

type TimelineRow = {
  kind: "MUTATION" | "READ" | "FOOTPRINT_VIEW" | "PROFILE_VIEWED";
  at: string;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  actorRole?: string | null;
  actorLabel?: string | null;
  outcome?: string | null;
  departmentId?: string | null;
  campusId?: string | null;
  detail?: unknown;
};

async function fetchTimeline(targetUserId: string, filter: FootprintFilter, viewer: { id: string; role: string }): Promise<{ rows: TimelineRow[]; total: number }> {
  const from = filter.dateRange?.from;
  const to = filter.dateRange?.to;
  const dateWhere = {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
  const hasDate = from || to;
  const [audits, reads, views] = await Promise.all([
    prisma.auditLog.findMany({
      where: {
        userId: targetUserId,
        ...(hasDate ? { createdAt: dateWhere } : {}),
        ...(filter.outcome ? { outcome: filter.outcome } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: { id: true, action: true, entity: true, entityId: true, createdAt: true, actorRole: true, outcome: true, departmentId: true, campusId: true, metadata: true },
    }).catch(() => []),
    prisma.readAccessLog.findMany({
      where: {
        actorId: targetUserId,
        ...(hasDate ? { accessedAt: dateWhere } : {}),
      },
      orderBy: { accessedAt: "desc" },
      take: 5000,
      select: { id: true, action: true, entityType: true, entityId: true, accessedAt: true, actorRole: true, outcome: true, departmentId: true, campusId: true },
    }).catch(() => []),
    prisma.footprintViewLog.findMany({
      where: {
        targetUserId,
        ...(hasDate ? { accessedAt: dateWhere } : {}),
      },
      orderBy: { accessedAt: "desc" },
      take: 5000,
      select: { id: true, viewerId: true, viewerRole: true, action: true, accessedAt: true },
    }).catch(() => []),
  ]);
  const fullTransparency = process.env.STUDENT_FOOTPRINT_FULL_TRANSPARENCY === "true";
  const rows: TimelineRow[] = [
    ...audits.map((a) => ({
      kind: "MUTATION" as const,
      at: a.createdAt.toISOString(),
      action: a.action,
      entityType: a.entity,
      entityId: a.entityId,
      actorRole: a.actorRole,
      outcome: a.outcome,
      departmentId: a.departmentId,
      campusId: a.campusId,
      detail: a.metadata,
    })),
    ...reads.map((r) => ({
      kind: "READ" as const,
      at: r.accessedAt.toISOString(),
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      actorRole: r.actorRole,
      outcome: r.outcome,
      departmentId: r.departmentId,
      campusId: r.campusId,
    })),
    ...views.map((v) => ({
      kind: "FOOTPRINT_VIEW" as const,
      at: v.accessedAt.toISOString(),
      action: v.action ?? "footprint.view",
      actorRole: v.viewerRole,
      actorLabel: fullTransparency || viewer.role === "ADMIN" || viewer.id === v.viewerId ? v.viewerId : null,
      outcome: "SUCCESS",
    })),
  ];
  // Student-side transparency: profile reads OF this user (by others) appear with role label only,
  // unless STUDENT_FOOTPRINT_FULL_TRANSPARENCY=true. Only for STUDENT targets.
  const targetUser = await prisma.user.findUnique({ where: { id: targetUserId }, select: { role: true, linkedStudentId: true } }).catch(() => null);
  if (targetUser?.role === "STUDENT" && targetUser.linkedStudentId) {
    const profileReads = await prisma.readAccessLog.findMany({
      where: {
        entityOwnerId: targetUser.linkedStudentId,
        actorId: { not: targetUserId },
        ...(hasDate ? { accessedAt: dateWhere } : {}),
      },
      orderBy: { accessedAt: "desc" },
      take: 1000,
      select: { action: true, entityType: true, accessedAt: true, actorRole: true, actorId: true },
    }).catch(() => []);
    for (const r of profileReads) {
      rows.push({
        kind: "PROFILE_VIEWED",
        at: r.accessedAt.toISOString(),
        action: r.action,
        entityType: r.entityType,
        actorRole: r.actorRole,
        actorLabel: fullTransparency ? r.actorId : null,
        outcome: "SUCCESS",
      });
    }
  }
  const filtered = filter.actionTypes?.length
    ? rows.filter((r) => filter.actionTypes!.some((t) => r.action.toLowerCase().includes(t.toLowerCase())))
    : rows;
  filtered.sort((a, b) => (a.at < b.at ? 1 : -1));
  const page = Math.max(1, filter.page);
  const pageSize = Math.min(10000, Math.max(1, filter.pageSize));
  return { rows: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length };
}

/**
 * List users whose footprints the actor may view (matrix-enforced, paginated).
 * Read-loggged as footprint.targets.list.
 */
export async function listViewableFootprintTargets(input?: unknown): Promise<ActionResult<{ rows: unknown[]; total: number; page: number; pageSize: number }>> {
  try {
    const parsed = z.object({
      q: z.string().trim().optional(),
      roleClass: z.enum(["ADMIN", "ICT_STAFF", "REGISTRAR_STAFF", "INSTRUCTOR", "STUDENT", "PARENT", "OTHER"]).optional(),
      departmentId: z.string().optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(input ?? {});
    const actor = await requireUser();
    const scopes = await getActiveDeptScopes(actor.id);
    const closure = await departmentClosure(scopes.map((s) => s.departmentId));
    const candidates = await prisma.user.findMany({
      where: {
        ...(parsed.q ? { OR: [{ email: { contains: parsed.q, mode: "insensitive" as const } }, { name: { contains: parsed.q, mode: "insensitive" as const } }] } : {}),
        ...(parsed.departmentId ? { OR: [{ faculty: { departmentId: parsed.departmentId } }, { departmentScopes: { some: { departmentId: parsed.departmentId, isActive: true } } }, { linkedStudent: { departmentId: parsed.departmentId } }] } : {}),
      },
      take: 5000,
      select: {
        id: true, email: true, name: true, role: true, isActive: true,
        faculty: { select: { id: true, departmentId: true } },
        departmentScopes: { where: { isActive: true }, select: { departmentId: true, roleInDepartment: true } },
        linkedStudent: { select: { studentId: true, departmentId: true } },
      },
      orderBy: { name: "asc" },
    });
    const viewable = candidates.filter((u) => {
      const classification = classifyTarget({ id: u.id, role: u.role, faculty: u.faculty ? { id: u.faculty.id, departmentId: u.faculty.departmentId } : null, departmentScopes: u.departmentScopes });
      const info: FootprintTargetInfo = { id: u.id, classification, facultyDepartmentId: u.faculty?.departmentId ?? u.linkedStudent?.departmentId ?? null };
      return canViewFootprintSync(actor, info, closure);
    });
    const byClass = parsed.roleClass ? viewable.filter((u) => classifyTarget({ id: u.id, role: u.role, faculty: u.faculty ? { id: u.faculty.id, departmentId: u.faculty.departmentId } : null, departmentScopes: u.departmentScopes }) === parsed.roleClass) : viewable;
    const pageSize = parsed.pageSize;
    const page = parsed.page;
    await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "footprint.targets.list", entityType: "User", entityId: "list", outcome: "ALLOWED" });
    return {
      ok: true,
      data: {
        rows: JSON.parse(JSON.stringify(byClass.slice((page - 1) * pageSize, page * pageSize).map((u) => ({
          id: u.id, email: u.email, name: u.name, role: u.role, isActive: u.isActive,
          classification: classifyTarget({ id: u.id, role: u.role, faculty: u.faculty ? { id: u.faculty.id, departmentId: u.faculty.departmentId } : null, departmentScopes: u.departmentScopes }),
          facultyId: u.faculty?.id ?? null,
          studentNumber: u.linkedStudent?.studentId ?? null,
        })))),
        total: byClass.length, page, pageSize,
      },
    };
  } catch (err) { return fail(err); }
}

async function assertCanView(actor: { id: string; role: string }, targetUserId: string): Promise<{ target: NonNullable<Awaited<ReturnType<typeof loadTarget>>> }> {
  const loaded = await loadTarget(targetUserId);
  if (!loaded) {
    const e = new Error("Target user not found.");
    Object.assign(e, { code: "USER_NOT_FOUND", status: 404 });
    throw e;
  }
  const allowed = await canViewFootprint(actor, loaded.info);
  if (!allowed) {
    await logReadAccess({
      actorId: actor.id, actorRole: actor.role, action: "footprint.view",
      entityType: "User", entityId: targetUserId, outcome: "DENIED", reason: "Footprint visibility matrix",
    });
    throw new FootprintAccessDeniedError();
  }
  return { target: loaded };
}

export async function getActorFootprint(targetUserId: string, input?: unknown): Promise<ActionResult<{ target: unknown; rows: TimelineRow[]; total: number; page: number; pageSize: number }>> {
  try {
    const filter = filterSchema.parse(input ?? {});
    const actor = await requireUser();
    const { target } = await assertCanView(actor, targetUserId);
    // Phase 16 zero-trust: conditional access evaluation (no-op without active policies).
    await evaluateAccess(actor, "footprint.view", targetUserId);
    await enforceAccessLimit(actor, "footprint.view");
    const { rows, total } = await fetchTimeline(targetUserId, filter, actor);
    await prisma.footprintViewLog.create({
      data: {
        viewerId: actor.id, viewerRole: actor.role,
        targetUserId, targetRole: target.user.role,
        action: "footprint.view",
        filterJson: JSON.parse(JSON.stringify(filter)) as never,
      },
    }).catch(() => undefined);
    await logReadAccess({
      actorId: actor.id, actorRole: actor.role, action: "footprint.view",
      entityType: "User", entityId: targetUserId, outcome: "ALLOWED",
    });
    return {
      ok: true,
      data: {
        target: { id: target.user.id, name: target.user.name, email: target.user.email, role: target.user.role, classification: target.info.classification },
        rows, total, page: filter.page, pageSize: filter.pageSize,
      },
    };
  } catch (err) { return fail(err); }
}

export async function exportActorFootprint(targetUserId: string, input?: unknown, format: "csv" | "json" = "csv"): Promise<ActionResult<{ content: string; format: string; rowCount: number }>> {
  try {
    const filter = filterSchema.parse({ ...(typeof input === "object" && input ? input : {}), page: 1, pageSize: 100 });
    const fmt = z.enum(["csv", "json"]).parse(format);
    const actor = await requireUser();
    const { target } = await assertCanView(actor, targetUserId);
    await enforceAccessLimit(actor, "footprint.view");
    const full = await fetchTimeline(targetUserId, { ...filter, page: 1, pageSize: 10000 }, actor);
    const capped = full.rows.slice(0, 10000);
    let content: string;
    if (fmt === "json") {
      content = JSON.stringify(capped, null, 2);
    } else {
      const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      content = ["at,kind,action,entityType,entityId,actorRole,outcome,departmentId,campusId",
        ...capped.map((r) => [r.at, r.kind, r.action, r.entityType ?? "", r.entityId ?? "", r.actorRole ?? "", r.outcome ?? "", r.departmentId ?? "", r.campusId ?? ""].map(esc).join(","))].join("\n");
    }
    await prisma.footprintViewLog.create({
      data: {
        viewerId: actor.id, viewerRole: actor.role,
        targetUserId, targetRole: target.user.role,
        action: "footprint.export",
        filterJson: JSON.parse(JSON.stringify(filter)) as never,
      },
    }).catch(() => undefined);
    await writeAudit({
      actorId: actor.id, action: "governance.footprint.export", entityType: "User", entityId: targetUserId,
      actorRole: actor.role, after: { format: fmt, rowCount: capped.length },
    }).catch(() => undefined);
    revalidateTag("governance-footprints", "max");
    return { ok: true, data: { content, format: fmt, rowCount: capped.length } };
  } catch (err) { return fail(err); }
}

export async function getOwnFootprint(input?: unknown): Promise<ActionResult<{ rows: TimelineRow[]; total: number; page: number; pageSize: number }>> {
  try {
    const filter = filterSchema.parse(input ?? {});
    const actor = await requireUser();
    const { rows, total } = await fetchTimeline(actor.id, filter, actor);
    await logReadAccess({
      actorId: actor.id, actorRole: actor.role, action: "footprint.self.view",
      entityType: "User", entityId: actor.id, outcome: "ALLOWED",
    });
    return { ok: true, data: { rows, total, page: filter.page, pageSize: filter.pageSize } };
  } catch (err) { return fail(err); }
}

/** "Who accessed this student?" CSV export (audited audit.read.export). */
export async function exportStudentAccess(studentId: string): Promise<ActionResult<{ content: string; rowCount: number }>> {
  try {
    const actor = await requireUser();
    if (!["ADMIN", "ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR"].includes(actor.role)) {
      const e = new Error("Insufficient role to export student access history.");
      Object.assign(e, { code: "FORBIDDEN", status: 403 });
      throw e;
    }
    const rows = await prisma.readAccessLog.findMany({
      where: { entityOwnerId: studentId },
      orderBy: { accessedAt: "asc" },
      take: 10000,
    });
    const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const content = ["accessedAt,actorId,actorRole,action,entityType,entityId,departmentId,campusId,outcome,ipHash",
      ...rows.map((r) => [r.accessedAt.toISOString(), r.actorId, r.actorRole, r.action, r.entityType, r.entityId, r.departmentId ?? "", r.campusId ?? "", r.outcome, r.ipHash ?? ""].map(esc).join(","))].join("\n");
    await writeAudit({
      actorId: actor.id, action: "audit.read.export", entityType: "Student", entityId: studentId,
      actorRole: actor.role, after: { rowCount: rows.length },
    }).catch(() => undefined);
    return { ok: true, data: { content, rowCount: rows.length } };
  } catch (err) { return fail(err); }
}

export type { FootprintClass };
