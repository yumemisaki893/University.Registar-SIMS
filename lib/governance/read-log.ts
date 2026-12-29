import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

export type ReadAccessInput = {
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  entityOwnerId?: string | null;
  departmentId?: string | null;
  campusId?: string | null;
  outcome?: "ALLOWED" | "DENIED";
  reason?: string | null;
};

async function requestMeta(): Promise<{ requestId: string | null; ipHash: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "";
    return {
      requestId: h.get("x-request-id"),
      ipHash: fwd ? createHash("sha256").update(fwd).digest("hex").slice(0, 32) : null,
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    };
  } catch {
    return { requestId: null, ipHash: null, userAgent: null };
  }
}

/** Mandatory read-access log (spec §7). Fire-and-forget on allow; callers await on deny paths. */
export async function logReadAccess(input: ReadAccessInput): Promise<void> {
  const meta = await requestMeta();
  const created = await prisma.readAccessLog.create({
    data: {
      actorId: input.actorId,
      actorRole: input.actorRole,
      departmentId: input.departmentId ?? null,
      campusId: input.campusId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      entityOwnerId: input.entityOwnerId ?? null,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
      outcome: input.outcome ?? "ALLOWED",
      reason: input.reason ?? null,
    },
  }).then((r) => r).catch(() => null);
  if (created) {
    try {
      const { enqueueSiemEvents } = await import("@/lib/siem/forwarder");
      await enqueueSiemEvents(prisma as never, [{
        eventType: "ReadAccessLog",
        eventId: created.id,
        payload: {
          timestamp: created.accessedAt.toISOString(),
          actorId: input.actorId, actorRole: input.actorRole,
          departmentId: input.departmentId ?? null, campusId: input.campusId ?? null,
          action: input.action, entityType: input.entityType, entityId: input.entityId,
          outcome: input.outcome ?? "ALLOWED", requestId: meta.requestId, ipHash: meta.ipHash,
        },
      }]);
    } catch { /* SIEM must never break read logging */ }
  }
}

export function logReadSafe(input: ReadAccessInput): void {
  void logReadAccess(input);
}
