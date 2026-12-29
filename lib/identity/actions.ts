"use server";

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { identityProviderCreateSchema, scimConfigurationCreateSchema } from "@/lib/enterprise/schemas";
import { encryptSecret } from "@/lib/enterprise/crypto";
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

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const ICT = ["ICT_ADMIN", "ADMIN"] as const;

export async function createIdentityProvider(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = identityProviderCreateSchema.parse(input);
    const row = await withAudit(
      { action: "identity.provider.create", entityType: "IdentityProvider", roles: [...ICT] },
      async (tx, actor) => {
        const clash = await tx.identityProvider.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `IdentityProvider code ${data.code} already exists.`);
        const created = await tx.identityProvider.create({
          data: {
            code: data.code, name: data.name, protocol: data.protocol, kind: data.kind,
            issuerUrl: data.issuerUrl ?? null, authorizationUrl: data.authorizationUrl ?? null,
            tokenUrl: data.tokenUrl ?? null, userinfoUrl: data.userinfoUrl ?? null, jwksUrl: data.jwksUrl ?? null,
            samlEntityId: data.samlEntityId ?? null, samlSsoUrl: data.samlSsoUrl ?? null,
            samlCertificatePem: data.samlCertificatePem ?? null,
            clientId: data.clientId ?? null,
            clientSecretEncrypted: data.clientSecret ? encryptSecret(data.clientSecret) : null,
            scopesJson: (data.scopesJson ?? null) as never,
            attributeMappingJson: data.attributeMappingJson as never,
            jitProvisioningEnabled: data.jitProvisioningEnabled,
            jitDefaultRole: data.jitDefaultRole ?? null,
            requireVerifiedEmail: data.requireVerifiedEmail,
            allowedEmailDomainsJson: (data.allowedEmailDomainsJson ?? null) as never,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("identity-providers", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateIdentityProvider(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      name: z.string().trim().min(1).optional(),
      issuerUrl: z.string().url().optional(),
      clientId: z.string().optional(),
      clientSecret: z.string().optional(),
      jitProvisioningEnabled: z.boolean().optional(),
      jitDefaultRole: z.string().optional(),
      allowedEmailDomainsJson: z.array(z.string()).optional(),
      attributeMappingJson: z.record(z.string(), z.string()).optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "identity.provider.update", entityType: "IdentityProvider", roles: [...ICT] },
      async (tx) => {
        const updated = await tx.identityProvider.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.jitProvisioningEnabled !== undefined ? { jitProvisioningEnabled: data.jitProvisioningEnabled } : {}),
            ...(data.jitDefaultRole !== undefined ? { jitDefaultRole: data.jitDefaultRole } : {}),
            ...(data.clientSecret ? { clientSecretEncrypted: encryptSecret(data.clientSecret) } : {}),
            ...(data.allowedEmailDomainsJson !== undefined ? { allowedEmailDomainsJson: data.allowedEmailDomainsJson as never } : {}),
            ...(data.attributeMappingJson !== undefined ? { attributeMappingJson: data.attributeMappingJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("identity-providers", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Probe discovery endpoint reachability for OIDC providers (no credentials sent). */
export async function testIdentityProvider(id: string): Promise<ActionResult<{ ok: boolean; detail: string }>> {
  try {
    await requireRole(...ICT);
    const provider = await prisma.identityProvider.findUniqueOrThrow({ where: { id } });
    if (provider.protocol !== "OIDC" || !provider.issuerUrl) {
      return { ok: true, data: { ok: false, detail: "SAML providers are validated at first sign-in; no discovery endpoint to probe." } };
    }
    const res = await fetch(new URL("/.well-known/openid-configuration", provider.issuerUrl).toString(), { signal: AbortSignal.timeout(8000) }).catch(() => null);
    const detail = res ? (res.ok ? `Discovery reachable (HTTP ${res.status}).` : `Discovery returned HTTP ${res.status}.`) : "Discovery unreachable (network/timeout).";
    return { ok: true, data: { ok: Boolean(res?.ok), detail } };
  } catch (err) { return fail(err); }
}

export async function createScimConfiguration(input: unknown): Promise<ActionResult<{ id: string; bearerToken: string }>> {
  try {
    const data = scimConfigurationCreateSchema.parse(input);
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const row = await withAudit(
      { action: "identity.scim.config.create", entityType: "ScimConfiguration", roles: [...ICT] },
      async (tx, actor) => {
        const created = await tx.scimConfiguration.create({
          data: {
            providerName: data.providerName,
            bearerTokenHash: hash,
            basePath: data.basePath,
            attributeMappingJson: (data.attributeMappingJson ?? (data.defaultRole ? { defaultRole: data.defaultRole } : null)) as never,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: { id: created.id, bearerToken: token } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function rotateScimToken(configurationId: string): Promise<ActionResult<{ bearerToken: string }>> {
  try {
    await requireRole(...ICT);
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    await withAudit(
      { action: "identity.scim.config.create", entityType: "ScimConfiguration", roles: [...ICT], contextJson: { rotated: true } },
      async (tx) => {
        await tx.scimConfiguration.update({ where: { id: configurationId }, data: { bearerTokenHash: hash } });
        return { entityId: configurationId, value: { bearerToken: token } };
      },
    );
    return { ok: true, data: { bearerToken: token } };
  } catch (err) { return fail(err); }
}

export async function listScimLogs(configurationId?: string): Promise<Array<Record<string, unknown>>> {
  await requireRole(...ICT);
  const rows = await prisma.scimSyncLog.findMany({
    where: configurationId ? { configurationId } : {},
    orderBy: { occurredAt: "desc" },
    take: 200,
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}

export async function listIdentityProviders(): Promise<Array<Record<string, unknown>>> {
  const actor = await requireUser();
  void actor;
  const rows = await prisma.identityProvider.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true, protocol: true, kind: true, isActive: true, issuerUrl: true, jitProvisioningEnabled: true, jitDefaultRole: true } }).catch(() => []);
  return rows as Array<Record<string, unknown>>;
}
