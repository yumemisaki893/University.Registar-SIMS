"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { siemConfigurationSchema } from "@/lib/enterprise/schemas";
import { encryptSecret } from "@/lib/enterprise/crypto";
import { drainSiemQueue } from "@/lib/siem/forwarder";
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

const SIEM_ROLES = ["ICT_ADMIN", "ADMIN"] as const;

export async function createSiemConfiguration(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = siemConfigurationSchema.parse(input);
    const row = await withAudit(
      { action: "siem.config.create", entityType: "SiemConfiguration", roles: [...SIEM_ROLES] },
      async (tx, actor) => {
        const created = await tx.siemConfiguration.create({
          data: {
            code: data.code, name: data.name, protocol: data.protocol, endpointUrl: data.endpointUrl,
            apiKeyEncrypted: data.apiKey ? encryptSecret(data.apiKey) : null,
            format: data.format,
            includeCategoriesJson: (data.includeCategoriesJson ?? null) as never,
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

export async function updateSiemConfiguration(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      endpointUrl: z.string().url().optional(),
      apiKey: z.string().optional(),
      isActive: z.boolean().optional(),
      includeCategoriesJson: z.array(z.string()).optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "siem.config.update", entityType: "SiemConfiguration", roles: [...SIEM_ROLES] },
      async (tx) => {
        const updated = await tx.siemConfiguration.update({
          where: { id },
          data: {
            ...(data.endpointUrl !== undefined ? { endpointUrl: data.endpointUrl } : {}),
            ...(data.apiKey ? { apiKeyEncrypted: encryptSecret(data.apiKey) } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.includeCategoriesJson !== undefined ? { includeCategoriesJson: data.includeCategoriesJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function flushSiemQueue(): Promise<ActionResult<{ forwarded: number; failed: number }>> {
  try {
    await requireRole(...SIEM_ROLES);
    const result = await drainSiemQueue(1000);
    revalidateTag("siem-queue", "max");
    return { ok: true, data: { forwarded: result.forwarded, failed: result.failed } };
  } catch (err) { return fail(err); }
}

export async function listSiemQueue(): Promise<Array<Record<string, unknown>>> {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const rows = await prisma.siemForwardQueue.findMany({
    orderBy: { queuedAt: "desc" },
    take: 100,
    select: { id: true, eventType: true, eventId: true, queuedAt: true, forwardedAt: true, attempts: true, lastError: true, configuration: { select: { code: true } } },
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}
