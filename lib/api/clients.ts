"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { hashSecret, newClientSecret } from "@/lib/api/auth";
import { notify } from "@/lib/notifications/send";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const clientSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  ownerOrg: z.string().trim().min(1),
  scopes: z.array(z.string()).min(1),
  redirectUris: z.array(z.string().url()).default([]),
  webhookUrl: z.string().url().optional(),
  webhookSecret: z.string().optional(),
  rateLimitPerMin: z.coerce.number().int().min(1).max(10000).default(60),
});

export async function createApiClient(input: unknown): Promise<ActionResult<{ id: string; clientId: string; clientSecret: string }>> {
  try {
    await requireRole("ADMIN");
    const data = clientSchema.parse(input);
    const secret = newClientSecret();
    const clientId = `client_${randomBytes(9).toString("base64url")}`;
    const result = await withAudit(
      { action: "api.client.create", entityType: "ApiClient", roles: ["ADMIN"] },
      async (tx, actor) => {
        const row = await tx.apiClient.create({
          data: {
            clientId,
            clientSecretHash: hashSecret(secret),
            name: data.name,
            description: data.description ?? null,
            ownerOrg: data.ownerOrg,
            scopesJson: data.scopes as never,
            redirectUrisJson: data.redirectUris as never,
            webhookUrl: data.webhookUrl ?? null,
            webhookSecret: data.webhookSecret ?? null,
            rateLimitPerMin: data.rateLimitPerMin,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id, clientId, clientSecret: secret } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function rotateApiClientSecret(id: string): Promise<ActionResult<{ clientSecret: string }>> {
  try {
    await requireRole("ADMIN");
    const before = await prisma.apiClient.findUniqueOrThrow({ where: { id } });
    const secret = newClientSecret();
    await withAudit(
      { action: "api.client.rotate", entityType: "ApiClient", roles: ["ADMIN"], loadBefore: async () => ({ clientId: before.clientId }) },
      async (tx) => {
        await tx.apiClient.update({ where: { id }, data: { clientSecretHash: hashSecret(secret) } });
        return { entityId: id, value: { clientSecret: secret } };
      },
    );
    await notify({
      recipientId: before.createdById,
      type: "api.client.rotated",
      title: "API client secret rotated",
      body: `Secret for client ${before.clientId} was rotated.`,
      linkUrl: "/admin/api-clients",
    }).catch(() => undefined);
    return { ok: true, data: { clientSecret: secret } };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteApiClient(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const before = await prisma.apiClient.findUniqueOrThrow({ where: { id } });
    await withAudit(
      { action: "api.client.delete", entityType: "ApiClient", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.apiClient.update({ where: { id }, data: { isActive: false } });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

/** Fire signed webhooks for document events to registered clients (best-effort). */
export async function fireDocumentWebhook(event: "document.issued" | "document.revoked", payload: Record<string, unknown>): Promise<void> {
  const { createHmac } = await import("node:crypto");
  const clients = await prisma.apiClient.findMany({ where: { isActive: true, webhookUrl: { not: null } } });
  for (const client of clients) {
    if (!client.webhookUrl) continue;
    const body = JSON.stringify({ event, ...payload, at: new Date().toISOString() });
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Webhook-Event": event };
    if (client.webhookSecret) {
      headers["X-Webhook-Signature"] = createHmac("sha256", client.webhookSecret).update(body).digest("hex");
    }
    await fetch(client.webhookUrl, { method: "POST", headers, body }).catch(() => undefined);
  }
}
