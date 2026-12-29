"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";

export type GlobalSearchResult = {
  students: { id: string; label: string; href: string }[];
  subjects: { id: string; label: string; href: string }[];
  templates: { id: string; label: string; href: string }[];
  generatedIds: { id: string; label: string; href: string }[];
  audit: { id: string; label: string; href: string }[];
};

/** ⌘K global search across students/subjects/templates/generated IDs/audit (staff-scoped). */
export async function searchGlobal(q: string): Promise<GlobalSearchResult> {
  const actor = await requireUser();
  const needle = q.trim();
  const empty: GlobalSearchResult = { students: [], subjects: [], templates: [], generatedIds: [], audit: [] };
  if (needle.length < 2) return empty;
  const isStaff = actor.role === "ADMIN" || actor.role === "REGISTRAR";
  const contains = { contains: needle, mode: "insensitive" as const };

  const [students, subjects, templates, generatedIds, audit] = await Promise.all([
    isStaff
      ? prisma.student.findMany({
          where: { softDeleted: false, OR: [{ studentId: contains }, { lrn: contains }, { firstName: contains }, { lastName: contains }, { email: contains }] },
          take: 5,
          select: { id: true, studentId: true, firstName: true, lastName: true },
        })
      : Promise.resolve([]),
    isStaff
      ? prisma.subject.findMany({ where: { OR: [{ code: contains }, { title: contains }] }, take: 5, select: { id: true, code: true, title: true } })
      : Promise.resolve([]),
    isStaff
      ? prisma.idTemplate.findMany({ where: { name: contains }, take: 5, select: { id: true, name: true } })
      : Promise.resolve([]),
    isStaff
      ? prisma.generatedId.findMany({
          where: { student: { OR: [{ studentId: contains }, { firstName: contains }, { lastName: contains }] } },
          take: 5,
          include: { student: { select: { studentId: true, lastName: true } }, template: { select: { name: true } } },
        })
      : Promise.resolve([]),
    actor.role === "ADMIN"
      ? prisma.auditLog.findMany({ where: { OR: [{ action: contains }, { entityId: contains }] }, take: 5, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
  ]);

  return {
    students: students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})`, href: `/students/${s.id}` })),
    subjects: subjects.map((s) => ({ id: s.id, label: `${s.code} — ${s.title}`, href: `/admin/subjects` })),
    templates: templates.map((t) => ({ id: t.id, label: t.name, href: `/admin/templates/${t.id}` })),
    generatedIds: generatedIds.map((g) => ({
      id: g.id,
      label: `${g.student.lastName} (${g.student.studentId}) · ${g.template.name}`,
      href: `/students/${g.studentId}?tab=ids`,
    })),
    audit: audit.map((a) => ({ id: a.id, label: `${a.action} · ${a.entity} ${a.entityId ?? ""}`, href: `/admin/audit?action=${encodeURIComponent(a.action)}` })),
  };
}
