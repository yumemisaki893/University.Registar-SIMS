"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { facultyResearchProfileSchema, ORCID_RE } from "@/lib/research/schemas";
import { RESEARCH_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { assertDepartmentAccess } from "@/lib/governance/scope";
import { logReadAccess } from "@/lib/governance/read-log";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { notify } from "@/lib/notifications/send";

async function myFaculty(userId: string) {
  return prisma.faculty.findFirst({ where: { userId }, select: { id: true, departmentId: true } }).catch(() => null);
}

export async function upsertFacultyResearchProfile(facultyId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = facultyResearchProfileSchema.parse(input);
    const actor = await requireUser();
    const faculty = await prisma.faculty.findUniqueOrThrow({ where: { id: facultyId } });
    const isSelf = (await myFaculty(actor.id))?.id === facultyId;
    const isDirector = (RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role);
    if (!isSelf && !isDirector && actor.role !== "DEPARTMENT_HEAD") throw new ForbiddenError("Only the faculty member, RESEARCH_DIRECTOR, or scoped DEPARTMENT_HEAD may edit this profile.");
    if (actor.role === "DEPARTMENT_HEAD" && faculty.departmentId) await assertDepartmentAccess(actor, faculty.departmentId);
    const row = await withAudit(
      { action: "research.facultyprofile.update", entityType: "FacultyResearchProfile", roles: ["RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY"], departmentId: faculty.departmentId ?? null, campusId: faculty.campusId ?? null },
      async (tx) => {
        const profile = await tx.facultyResearchProfile.upsert({
          where: { facultyId },
          update: {
            orcidId: data.orcidId ?? undefined,
            googleScholarId: data.googleScholarId ?? undefined,
            scopusId: data.scopusId ?? undefined,
            researcherId: data.researcherId ?? undefined,
            expertiseJson: data.expertiseJson as never,
            methodsJson: (data.methodsJson ?? null) as never,
            geographicFocusJson: (data.geographicFocusJson ?? null) as never,
            languagesJson: (data.languagesJson ?? null) as never,
            isAvailableForCollaboration: data.isAvailableForCollaboration,
            isAvailableAsAdviser: data.isAvailableAsAdviser,
            isAvailableAsPanelist: data.isAvailableAsPanelist,
            maxConcurrentProjects: data.maxConcurrentProjects,
            notes: data.notes ?? undefined,
          },
          create: {
            facultyId,
            orcidId: data.orcidId ?? null,
            googleScholarId: data.googleScholarId ?? null,
            scopusId: data.scopusId ?? null,
            researcherId: data.researcherId ?? null,
            expertiseJson: data.expertiseJson as never,
            methodsJson: (data.methodsJson ?? null) as never,
            geographicFocusJson: (data.geographicFocusJson ?? null) as never,
            languagesJson: (data.languagesJson ?? null) as never,
            isAvailableForCollaboration: data.isAvailableForCollaboration,
            isAvailableAsAdviser: data.isAvailableAsAdviser,
            isAvailableAsPanelist: data.isAvailableAsPanelist,
            maxConcurrentProjects: data.maxConcurrentProjects,
            notes: data.notes ?? null,
          },
          select: { id: true },
        });
        return { entityId: profile.id, value: profile };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Direct ORCID iD linkage (OAuth flow in /api/orcid routes sets the same fields). */
export async function linkOrcid(facultyId: string, orcidId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ orcidId: z.string().regex(ORCID_RE, "Invalid ORCID iD format.") }).parse({ orcidId });
    const actor = await requireUser();
    const isSelf = (await myFaculty(actor.id))?.id === facultyId;
    if (!isSelf && !(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the faculty member or RESEARCH_DIRECTOR may link an ORCID iD.");
    const row = await withAudit(
      { action: "research.facultyprofile.orcid.link", entityType: "FacultyResearchProfile", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const clash = await tx.facultyResearchProfile.findUnique({ where: { orcidId: parsed.orcidId }, select: { facultyId: true } }).catch(() => null);
        if (clash && clash.facultyId !== facultyId) throw coded("ORCID_TAKEN", 409, "This ORCID iD is already linked to another faculty profile.");
        const profile = await tx.facultyResearchProfile.upsert({
          where: { facultyId },
          update: { orcidId: parsed.orcidId },
          create: { facultyId, orcidId: parsed.orcidId, expertiseJson: [] as never },
          select: { id: true },
        });
        return { entityId: profile.id, value: profile };
      },
    );
    await writeAudit({ actorId: actor.id, action: "research.orcid.link", entityType: "FacultyResearchProfile", entityId: row.id, actorRole: actor.role, after: { orcidId: parsed.orcidId } }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

type OrcidWork = { title: string; doi: string | null; year: number | null };

async function fetchOrcidWorks(orcidId: string): Promise<OrcidWork[]> {
  const res = await fetch(`https://pub.orcid.org/v3.0/${orcidId}/works`, {
    headers: { Accept: "application/vnd.orcid+json" },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res?.ok) return [];
  const json = (await res.json().catch(() => ({}))) as { group?: Array<{ "work-summary"?: Array<{ title?: { title?: { value?: string } }; "external-ids"?: { "external-id"?: Array<{ "external-id-type"?: string; "external-id-value"?: string }> }; "publication-date"?: { year?: { value?: string } } }> }> };
  const works: OrcidWork[] = [];
  for (const g of json.group ?? []) {
    const s = g["work-summary"]?.[0];
    const title = s?.title?.title?.value;
    if (!title) continue;
    const doi = s?.["external-ids"]?.["external-id"]?.find((e) => e["external-id-type"] === "doi")?.["external-id-value"] ?? null;
    const year = s?.["publication-date"]?.year?.value ? Number(s["publication-date"].year.value) : null;
    works.push({ title, doi, year });
  }
  return works;
}

/** Sync ORCID works → pending repository drafts (called by weekly cron + manual action). */
export async function syncOrcidPublications(facultyId: string): Promise<ActionResult<{ created: number; matched: number }>> {
  try {
    const actor = await requireUser().catch(() => null);
    const profile = await prisma.facultyResearchProfile.findUnique({ where: { facultyId }, include: { faculty: { select: { userId: true, firstName: true, lastName: true } } } });
    if (!profile?.orcidId) throw coded("NO_ORCID_LINKED", 422, "Faculty has no linked ORCID iD.");
    const isSelf = actor?.id === profile.faculty.userId;
    const isDirector = actor ? (RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role) : false;
    const isCron = !actor;
    if (!isSelf && !isDirector && !isCron) throw new ForbiddenError("Only the faculty member, RESEARCH_DIRECTOR, or the sync cron may run ORCID sync.");
    const works = await fetchOrcidWorks(profile.orcidId);
    let created = 0;
    let matched = 0;
    for (const w of works.slice(0, 100)) {
      const existing = w.doi
        ? await prisma.repositoryItem.findUnique({ where: { doi: w.doi }, select: { id: true } }).catch(() => null)
        : await prisma.repositoryItem.findFirst({ where: { title: { equals: w.title, mode: "insensitive" } }, select: { id: true } }).catch(() => null);
      if (existing) { matched++; continue; }
      await prisma.repositoryItem.create({
        data: {
          itemType: "ARTICLE_POSTPRINT",
          title: w.title,
          abstract: `Imported from ORCID record ${profile.orcidId} — pending faculty confirmation.`,
          keywordsJson: [] as never,
          authorsJson: [{ name: `${profile.faculty.lastName}, ${profile.faculty.firstName}`, orcid: profile.orcidId, order: 1 }] as never,
          publicationDate: w.year ? new Date(`${w.year}-01-01`) : new Date(),
          doi: w.doi, doiStatus: w.doi ? "REQUESTED" : "NOT_REQUESTED",
          fileBlobUrl: "", fileFormat: "PDF", fileSizeBytes: 0,
          submittedById: profile.faculty.userId ?? facultyId,
          submittedByType: "ORCID_SYNC",
          status: "PENDING_REVIEW",
        },
      }).catch(() => undefined);
      created++;
    }
    await prisma.facultyResearchProfile.update({ where: { facultyId }, data: { lastSyncedAt: new Date(), totalPublications: { increment: created } } }).catch(() => undefined);
    await writeAudit({ actorId: actor?.id ?? null, action: "research.facultyprofile.orcid.sync", entityType: "FacultyResearchProfile", entityId: profile.id, actorRole: actor?.role ?? null, after: { created, matched, actorKind: actor ? "STAFF" : "SYSTEM" } }).catch(() => undefined);
    await writeAudit({ actorId: actor?.id ?? null, action: "research.orcid.sync", entityType: "FacultyResearchProfile", entityId: profile.id, after: { created, matched } }).catch(() => undefined);
    if (created > 0 && profile.faculty.userId) {
      await notify({ recipientId: profile.faculty.userId, type: "research.repository.pending.review", title: "ORCID sync found new works", body: `${created} publication(s) from ORCID await your confirmation in the repository.`, linkUrl: "/my-repository" }).catch(() => undefined);
    }
    return { ok: true, data: { created, matched } };
  } catch (err) { return fail(err); }
}

/** Pure reviewer suggestion scoring (audited by caller via auditReviewerSuggestion). */
export async function suggestReviewers(projectId: string, count: number): Promise<Array<{ facultyId: string; name: string; score: number; expertise: string[]; activeProjects: number }>> {
  const project = await prisma.researchProject.findUniqueOrThrow({ where: { id: projectId } });
  const terms = [
    project.researchArea,
    ...(((project.keywordsJson as string[] | null) ?? []).map(String)),
    project.title,
  ].join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 3);
  const profiles = await prisma.facultyResearchProfile.findMany({
    where: { isAvailableAsPanelist: true },
    include: { faculty: { select: { id: true, firstName: true, lastName: true, departmentId: true, isActive: true } } },
    take: 500,
  }).catch(() => []);
  const scored: Array<{ facultyId: string; name: string; score: number; expertise: string[]; activeProjects: number }> = [];
  for (const p of profiles) {
    if (p.facultyId === project.leadFacultyId) continue;
    const expertise = (p.expertiseJson as string[] | null) ?? [];
    const overlap = expertise.filter((e) => terms.some((t) => e.toLowerCase().includes(t) || t.includes(e.toLowerCase()))).length;
    const activeProjects = await prisma.researchProject.count({ where: { leadFacultyId: p.facultyId, status: "ACTIVE" } }).catch(() => 0);
    if (activeProjects >= p.maxConcurrentProjects) continue;
    let score = overlap * 10;
    if (p.faculty.departmentId && p.faculty.departmentId !== project.departmentId) score += 3; // department separation bonus
    if ((p.hIndex ?? 0) >= 10) score += 2;
    if (score <= 0 && overlap === 0) continue;
    scored.push({ facultyId: p.facultyId, name: `${p.faculty.lastName}, ${p.faculty.firstName}`, score, expertise, activeProjects });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, Math.min(20, count)));
}

export async function suggestReviewersAction(projectId: string, count = 5): Promise<ActionResult<{ suggestions: Array<{ facultyId: string; name: string; score: number; expertise: string[] }> }>> {
  try {
    const actor = await requireUser();
    if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role) && actor.role !== "DEPARTMENT_HEAD") {
      throw new ForbiddenError("RESEARCH_DIRECTOR or scoped DEPARTMENT_HEAD required.");
    }
    const suggestions = await suggestReviewers(projectId, count);
    await writeAudit({ actorId: actor.id, action: "research.reviewer.suggest", entityType: "ResearchProject", entityId: projectId, actorRole: actor.role, after: { count: suggestions.length } }).catch(() => undefined);
    return { ok: true, data: { suggestions: suggestions.map((s) => ({ facultyId: s.facultyId, name: s.name, score: s.score, expertise: s.expertise })) } };
  } catch (err) { return fail(err); }
}

/** Read-logged faculty profile fetch for directory/detail pages. */
export async function getFacultyResearchProfile(facultyId: string) {
  const actor = await requireUser();
  const profile = await prisma.facultyResearchProfile.findUnique({
    where: { facultyId },
    include: { faculty: { select: { id: true, firstName: true, lastName: true, department: true, departmentId: true, campusId: true, userId: true } } },
  });
  if (!profile) return null;
  const isSelf = profile.faculty.userId === actor.id;
  if (!isSelf) {
    await enforceAccessLimit(actor, "research.faculty.view").catch(() => undefined);
    await logReadAccess({
      actorId: actor.id, actorRole: actor.role, action: "research.faculty.view",
      entityType: "FacultyResearchProfile", entityId: profile.id, entityOwnerId: profile.faculty.userId,
      departmentId: profile.faculty.departmentId, campusId: profile.faculty.campusId, outcome: "ALLOWED",
    });
  }
  return profile;
}
