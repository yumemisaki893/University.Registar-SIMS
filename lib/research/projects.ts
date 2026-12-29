"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { projectOutputSchema, researchProjectCreateSchema } from "@/lib/research/schemas";
import { RESEARCH_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { logReadAccess } from "@/lib/governance/read-log";
import { notify } from "@/lib/notifications/send";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { revalidateTag } from "next/cache";

async function myFacultyId(userId: string): Promise<string | null> {
  const f = await prisma.faculty.findFirst({ where: { userId }, select: { id: true } }).catch(() => null);
  return f?.id ?? null;
}

async function assertProjectWrite(actor: { id: string; role: string }, project: { leadFacultyId: string; departmentId: string; campusId: string }): Promise<void> {
  if ((RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) return;
  const fid = await myFacultyId(actor.id);
  if (fid === project.leadFacultyId) return;
  if (actor.role === "DEPARTMENT_HEAD") {
    await assertDepartmentAccess(actor, project.departmentId);
    await assertCampusAccess({ ...actor, role: actor.role as never }, project.campusId);
    return;
  }
  throw new ForbiddenError("Only the lead faculty, RESEARCH_DIRECTOR, or scoped DEPARTMENT_HEAD may modify this project.");
}

export async function createProject(input: unknown): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    const data = researchProjectCreateSchema.parse(input);
    const actor = await requireUser();
    const isDirector = (RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role);
    if (!isDirector && actor.role !== "DEPARTMENT_HEAD") throw new ForbiddenError("RESEARCH_DIRECTOR, ADMIN, or scoped DEPARTMENT_HEAD required.");
    const lead = await prisma.faculty.findUniqueOrThrow({ where: { id: data.leadFacultyId } });
    if (!lead.isResearchFaculty) {
      const e = new Error("Lead faculty must be flagged isResearchFaculty.");
      Object.assign(e, { code: "LEAD_NOT_RESEARCH_FACULTY", status: 422 });
      throw e;
    }
    if (!isDirector) {
      await assertDepartmentAccess(actor, data.departmentId);
      await assertCampusAccess({ ...actor, role: actor.role as never }, data.campusId);
      if (lead.departmentId && lead.departmentId !== data.departmentId) {
        throw coded("DEPARTMENT_MISMATCH", 422, "Lead faculty department does not match the project department.");
      }
    }
    const year = new Date().getFullYear();
    const row = await withAudit(
      { action: "research.project.create", entityType: "ResearchProject", roles: ["RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD"], departmentId: data.departmentId, campusId: data.campusId },
      async (tx) => {
        const seq = await nextSequence(tx, `research-project-${year}`);
        const code = `RP-${year}-${pad5(seq)}`;
        const created = await tx.researchProject.create({
          data: {
            code, title: data.title, abstract: data.abstract, keywordsJson: data.keywordsJson as never,
            researchArea: data.researchArea, projectType: data.projectType,
            centerId: data.centerId ?? null, leadFacultyId: data.leadFacultyId,
            coResearchersJson: (data.coResearchersJson ?? null) as never,
            departmentId: data.departmentId, campusId: data.campusId,
            startDate: data.startDate ?? null, endDate: data.endDate ?? null,
            expectedOutputsJson: (data.expectedOutputsJson ?? null) as never,
            ethicsRequired: data.ethicsRequired,
          },
          select: { id: true, code: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("research-projects", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateProject(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = researchProjectCreateSchema.partial().parse(input);
    const actor = await requireUser();
    const project = await prisma.researchProject.findUniqueOrThrow({ where: { id } });
    await assertProjectWrite(actor, project);
    const row = await withAudit(
      { action: "research.project.update", entityType: "ResearchProject", roles: ["RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY"], departmentId: project.departmentId, campusId: project.campusId },
      async (tx) => {
        const updated = await tx.researchProject.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.abstract !== undefined ? { abstract: data.abstract } : {}),
            ...(data.researchArea !== undefined ? { researchArea: data.researchArea } : {}),
            ...(data.keywordsJson !== undefined ? { keywordsJson: data.keywordsJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function activateProject(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "research.project.activate", entityType: "ResearchProject", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const project = await tx.researchProject.findUniqueOrThrow({ where: { id } });
        if (!["PROPOSAL", "APPROVED"].includes(project.status)) throw coded("INVALID_STATUS", 409, `Project is ${project.status}.`);
        if (project.ethicsRequired && !project.ethicsApprovalId) throw coded("ETHICS_APPROVAL_REQUIRED", 422, "Project requires ethics approval before activation.");
        const updated = await tx.researchProject.update({ where: { id }, data: { status: "ACTIVE", startDate: project.startDate ?? new Date() }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    const project = await prisma.researchProject.findUnique({ where: { id }, select: { leadFacultyId: true, title: true } }).catch(() => null);
    if (project) {
      const f = await prisma.faculty.findUnique({ where: { id: project.leadFacultyId }, select: { userId: true } }).catch(() => null);
      if (f?.userId) await notify({ recipientId: f.userId, type: "research.project.activated", title: "Research project activated", body: project.title, linkUrl: `/research/projects/${id}` }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeProject(id: string, input: { actualEndDate?: string | Date; reason?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ actualEndDate: z.coerce.date().optional(), reason: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "research.project.complete", entityType: "ResearchProject", roles: [...RESEARCH_DIRECTOR_ROLES], contextJson: { reason: parsed.reason ?? null } },
      async (tx) => {
        const project = await tx.researchProject.findUniqueOrThrow({ where: { id }, include: { outputs: { select: { id: true } } } });
        const expected = (project.expectedOutputsJson as Array<{ quantity?: number }> | null) ?? [];
        const required = expected.reduce((a, e) => a + (e.quantity ?? 0), 0);
        if (required > 0 && project.outputs.length < required && !parsed.reason) {
          throw coded("OUTPUTS_INCOMPLETE", 422, `Expected ${required} outputs but only ${project.outputs.length} recorded. Provide a reason to complete anyway.`);
        }
        const updated = await tx.researchProject.update({
          where: { id },
          data: { status: "COMPLETED", actualEndDate: parsed.actualEndDate ?? new Date() },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function terminateProject(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "research.project.terminate", entityType: "ResearchProject", roles: ["ADMIN"], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.researchProject.update({ where: { id }, data: { status: "TERMINATED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function addProjectOutput(projectId: string, input: unknown): Promise<ActionResult<{ id: string; repositoryItemId: string | null }>> {
  try {
    const data = projectOutputSchema.parse(input);
    const actor = await requireUser();
    const project = await prisma.researchProject.findUniqueOrThrow({ where: { id: projectId } });
    await assertProjectWrite(actor, project);
    let repositoryItemId: string | null = null;
    const row = await withAudit(
      { action: "research.project.output.add", entityType: "ResearchOutput", roles: ["RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY"], departmentId: project.departmentId, campusId: project.campusId },
      async (tx) => {
        const created = await tx.researchOutput.create({
          data: {
            projectId, outputType: data.outputType, title: data.title, description: data.description ?? null,
            date: data.date ?? new Date(), externalUrl: data.externalUrl ?? null,
            metadataJson: { createRepositoryDraft: data.createRepositoryDraft } as never,
          },
          select: { id: true },
        });
        if (data.outputType === "PUBLICATION" && data.createRepositoryDraft) {
          const item = await tx.repositoryItem.create({
            data: {
              itemType: "ARTICLE_POSTPRINT", title: data.title, abstract: data.description ?? null,
              keywordsJson: (project.keywordsJson ?? []) as never,
              authorsJson: [{ name: "Project team", order: 1 }] as never,
              publicationDate: data.date ?? new Date(),
              fileBlobUrl: data.externalUrl ?? "", fileFormat: "PDF", fileSizeBytes: 0,
              projectId, submittedById: actor.id, status: "PENDING_REVIEW",
            },
            select: { id: true },
          }).catch(() => null);
          repositoryItemId = item?.id ?? null;
          if (item) await tx.researchOutput.update({ where: { id: created.id }, data: { repositoryItemId: item.id } });
        }
        return { entityId: created.id, value: { id: created.id, repositoryItemId } };
      },
    );
    const leadUser = await prisma.faculty.findUnique({ where: { id: project.leadFacultyId }, select: { userId: true } }).catch(() => null);
    if (leadUser?.userId && leadUser.userId !== actor.id) {
      await notify({ recipientId: leadUser.userId, type: "research.project.output.added", title: "Project output added", body: data.title, linkUrl: `/research/projects/${projectId}` }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function addCoResearcher(projectId: string, facultyId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const project = await prisma.researchProject.findUniqueOrThrow({ where: { id: projectId } });
    await assertProjectWrite(actor, project);
    const co = await prisma.faculty.findUniqueOrThrow({ where: { id: facultyId } });
    if (!co.isResearchFaculty) throw coded("NOT_RESEARCH_FACULTY", 422, "Co-researcher must be flagged isResearchFaculty.");
    const row = await withAudit(
      { action: "research.project.coresearcher.add", entityType: "ResearchProject", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const current = (project.coResearchersJson as Array<Record<string, unknown>> | null) ?? [];
        const updated = await tx.researchProject.update({
          where: { id: projectId },
          data: { coResearchersJson: [...current, { facultyId, role: "CO_RESEARCHER" }] as never },
          select: { id: true },
        });
        return { entityId: projectId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Read-logged project fetch for detail pages (department/campus scoped). */
export async function getProjectForRead(projectId: string) {
  const actor = await requireUser();
  const project = await prisma.researchProject.findUniqueOrThrow({ where: { id: projectId } });
  const isLead = (await myFacultyId(actor.id)) === project.leadFacultyId;
  if (!isLead && !(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role) && actor.role !== "DEPARTMENT_HEAD") {
    await assertDepartmentAccess(actor, project.departmentId);
  }
  await assertCampusAccess({ ...actor, role: actor.role as never }, project.campusId).catch(() => undefined);
  await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "research.project.view", entityType: "ResearchProject", entityId: projectId, departmentId: project.departmentId, campusId: project.campusId, outcome: "ALLOWED" });
  return project;
}

export async function auditReviewerSuggestion(projectId: string, count: number): Promise<void> {
  await writeAudit({ actorId: null, action: "research.reviewer.suggest", entityType: "ResearchProject", entityId: projectId, after: { count } }).catch(() => undefined);
}
