"use server";

import { randomInt } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { storeFile } from "@/lib/admissions/storage";
import { notifyAdmins } from "@/lib/notifications/send";
import { incidentResponseRecordSchema } from "@/lib/enterprise/schemas";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

function nextIncidentNumber(): string {
  const year = new Date().getFullYear();
  return `INC-${year}-${String(randomInt(10000, 100000))}`;
}

/** Internal create (system auto-escalations). Audited by caller context where applicable. */
export async function createIncidentInternal(input: {
  category: string; severity: string; description: string;
  detectedBy: string; openedById: string;
  affectedUserId?: string | null;
}): Promise<{ id: string; incidentNumber: string } | null> {
  try {
    const row = await prisma.incidentResponseRecord.create({
      data: {
        incidentNumber: nextIncidentNumber(),
        category: input.category as never,
        severity: input.severity as never,
        detectedBy: input.detectedBy,
        description: input.description,
        affectedUserCount: input.affectedUserId ? 1 : null,
        openedById: input.openedById,
      },
      select: { id: true, incidentNumber: true },
    });
    await writeAudit({
      actorId: input.openedById, action: "security.incident.open", entityType: "IncidentResponseRecord", entityId: row.id,
      after: { incidentNumber: row.incidentNumber, detectedBy: input.detectedBy, severity: input.severity, actorKind: input.detectedBy === "system" ? "SYSTEM" : "STAFF" },
    }).catch(() => undefined);
    await notifyAdmins({ type: "security.incident.opened", title: `Security incident ${row.incidentNumber}`, body: input.description.slice(0, 200), linkUrl: "/security/incidents" }).catch(() => undefined);
    return row;
  } catch {
    return null;
  }
}

const INCIDENT_ROLES = ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] as const;

export async function openIncident(input: unknown): Promise<ActionResult<{ id: string; incidentNumber: string }>> {
  try {
    const data = incidentResponseRecordSchema.parse(input);
    const actor = await requireUser();
    if (!(INCIDENT_ROLES as readonly string[]).includes(actor.role)) throw Object.assign(new Error("Insufficient role to open incidents."), { code: "FORBIDDEN", status: 403 });
    const incidentNumber = nextIncidentNumber();
    const row = await withAudit(
      { action: "security.incident.open", entityType: "IncidentResponseRecord", roles: [...INCIDENT_ROLES] },
      async (tx) => {
        const created = await tx.incidentResponseRecord.create({
          data: {
            incidentNumber,
            category: data.category as never,
            severity: data.severity,
            detectedBy: "manual",
            description: data.description,
            affectedSystemsJson: (data.affectedSystemsJson ?? null) as never,
            affectedUserCount: data.affectedUserCount ?? null,
            dataCategoryAffectedJson: (data.dataCategoryAffectedJson ?? null) as never,
            reportableToNpc: data.reportableToNpc,
            npcNotifiedAt: data.npcNotifiedAt ?? null,
            npcReferenceNumber: data.npcReferenceNumber ?? null,
            openedById: actor.id,
          },
          select: { id: true, incidentNumber: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("security-incident-report", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const STATUS_FLOW = ["OPEN", "CONTAINED", "ERADICATED", "RECOVERED", "CLOSED", "POSTMORTEM_DONE"] as const;
export async function updateIncidentStatus(id: string, status: string, notes?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ status: z.enum(STATUS_FLOW), notes: z.string().trim().optional() }).parse({ status, notes });
    const row = await withAudit(
      { action: "security.incident.status", entityType: "IncidentResponseRecord", roles: [...INCIDENT_ROLES] },
      async (tx) => {
        const updated = await tx.incidentResponseRecord.update({
          where: { id },
          data: {
            status: parsed.status as never,
            ...(parsed.status === "CONTAINED" ? { containmentSummary: parsed.notes ?? null } : {}),
            ...(parsed.status === "ERADICATED" ? { eradicationSummary: parsed.notes ?? null } : {}),
            ...(parsed.status === "RECOVERED" ? { recoverySummary: parsed.notes ?? null } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markReportable(id: string, input: { npcReferenceNumber: string; npcNotifiedAt: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ npcReferenceNumber: z.string().trim().min(1), npcNotifiedAt: z.coerce.date() }).parse(input);
    const row = await withAudit(
      { action: "security.incident.npc.notified", entityType: "IncidentResponseRecord", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.incidentResponseRecord.update({
          where: { id },
          data: { reportableToNpc: true, npcReferenceNumber: parsed.npcReferenceNumber, npcNotifiedAt: parsed.npcNotifiedAt },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    await notifyAdmins({ type: "security.incident.npc.notified", title: "NPC breach notification recorded", body: `Reference ${parsed.npcReferenceNumber}`, linkUrl: "/security/incidents" }).catch(() => undefined);
    revalidateTag("security-incident-report", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function closeIncident(id: string, postMortemSummary: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ postMortemSummary: z.string().trim().min(20, "A post-mortem summary (min 20 chars) is required to close.") }).parse({ postMortemSummary });
    const row = await withAudit(
      { action: "security.incident.close", entityType: "IncidentResponseRecord", roles: ["ADMIN"] },
      async (tx, actor) => {
        const updated = await tx.incidentResponseRecord.update({
          where: { id },
          data: { status: "CLOSED", closedAt: new Date(), closedById: actor.id, postMortemSummary: parsed.postMortemSummary },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    await notifyAdmins({ type: "security.incident.closed", title: "Security incident closed", body: parsed.postMortemSummary.slice(0, 200), linkUrl: "/security/incidents" }).catch(() => undefined);
    revalidateTag("security-incident-report", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function attachEvidence(id: string, files: Array<{ name: string; bytes: number[]; type: string }>): Promise<ActionResult<{ attached: number }>> {
  try {
    const actor = await requireUser();
    if (!(INCIDENT_ROLES as readonly string[]).includes(actor.role)) throw Object.assign(new Error("Insufficient role."), { code: "FORBIDDEN", status: 403 });
    const parsed = z.array(z.object({ name: z.string().min(1), bytes: z.array(z.number()), type: z.string() })).min(1).max(10).parse(files);
    const urls: string[] = [];
    for (const f of parsed) {
      const url = await storeFile(`security/incidents/${id}/${f.name}`, new Uint8Array(f.bytes), f.type).catch(() => null);
      if (url) urls.push(url);
    }
    await writeAudit({ actorId: actor.id, action: "security.incident.evidence.attach", entityType: "IncidentResponseRecord", entityId: id, after: { attached: urls } }).catch(() => undefined);
    return { ok: true, data: { attached: urls.length } };
  } catch (err) { return fail(err); }
}

