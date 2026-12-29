import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { decryptSecret } from "@/lib/enterprise/crypto";
import { notify } from "@/lib/notifications/send";

export type IdpClaims = {
  externalId: string;
  email: string;
  emailVerified?: boolean;
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  raw?: Record<string, unknown>;
};

function domainAllowed(provider: { allowedEmailDomainsJson: unknown }, email: string): boolean {
  const domains = provider.allowedEmailDomainsJson as string[] | null;
  if (!domains?.length) return true;
  const domain = email.split("@")[1]?.toLowerCase();
  return Boolean(domain && domains.map((d) => d.toLowerCase()).includes(domain));
}

/** Map IdP claims through attributeMappingJson ({ userField: claimName }). */
export function mapClaims(provider: { attributeMappingJson: unknown }, claims: Record<string, unknown>): IdpClaims {
  const mapping = (provider.attributeMappingJson as Record<string, string> | null) ?? {};
  const pick = (field: string, fallback: string) => {
    const claimKey = mapping[field] ?? fallback;
    const v = claims[claimKey];
    return typeof v === "string" ? v : undefined;
  };
  const email = pick("email", "email") ?? "";
  return {
    externalId: String(claims.sub ?? claims.nameID ?? claims.nameId ?? ""),
    email,
    emailVerified: claims.email_verified === true || claims.emailVerified === true,
    firstName: pick("firstName", "given_name") ?? null,
    lastName: pick("lastName", "family_name") ?? null,
    name: pick("name", "name") ?? null,
    raw: claims,
  };
}

/**
 * JIT provisioning / linking (shared by OIDC + SAML callbacks).
 * Returns the resolved User id. Throws coded errors:
 * EMAIL_DOMAIN_NOT_ALLOWED / EMAIL_NOT_VERIFIED / JIT_DISABLED / CLAIMS_INCOMPLETE.
 */
export async function provisionFromClaims(providerCode: string, claims: IdpClaims): Promise<{ userId: string; email: string; created: boolean; linked: boolean }> {
  const provider = await prisma.identityProvider.findUnique({ where: { code: providerCode } });
  if (!provider || !provider.isActive) {
    const e = new Error(`Identity provider ${providerCode} is not configured/active.`);
    Object.assign(e, { code: "IDP_NOT_CONFIGURED", status: 503 });
    throw e;
  }
  if (!claims.externalId || !claims.email) {
    const e = new Error("IdP claims missing subject or email.");
    Object.assign(e, { code: "CLAIMS_INCOMPLETE", status: 422 });
    throw e;
  }
  if (!domainAllowed(provider, claims.email)) {
    const e = new Error("Email domain is not allowed for this identity provider.");
    Object.assign(e, { code: "EMAIL_DOMAIN_NOT_ALLOWED", status: 403 });
    throw e;
  }
  if (provider.requireVerifiedEmail && claims.emailVerified === false) {
    const e = new Error("IdP email is not verified.");
    Object.assign(e, { code: "EMAIL_NOT_VERIFIED", status: 403 });
    throw e;
  }

  const existingLink = await prisma.userIdentityLink.findUnique({
    where: { identityProviderId_externalId: { identityProviderId: provider.id, externalId: claims.externalId } },
    select: { userId: true },
  }).catch(() => null);
  if (existingLink) {
    await prisma.userIdentityLink.updateMany({
      where: { identityProviderId: provider.id, externalId: claims.externalId },
      data: { lastUsedAt: new Date(), attributesJson: (claims.raw ?? {}) as never },
    }).catch(() => undefined);
    return { userId: existingLink.userId, email: claims.email, created: false, linked: false };
  }

  const byEmail = await prisma.user.findUnique({ where: { email: claims.email.toLowerCase() }, select: { id: true } }).catch(() => null);
  if (byEmail) {
    await prisma.userIdentityLink.create({
      data: {
        userId: byEmail.id, identityProviderId: provider.id, externalId: claims.externalId,
        externalEmail: claims.email, attributesJson: (claims.raw ?? {}) as never, lastUsedAt: new Date(),
      },
    });
    await writeAudit({ actorId: byEmail.id, action: "identity.link", entityType: "UserIdentityLink", entityId: byEmail.id, actorRole: null, after: { providerCode, externalId: claims.externalId } }).catch(() => undefined);
    return { userId: byEmail.id, email: claims.email, created: false, linked: true };
  }

  if (!provider.jitProvisioningEnabled) {
    const e = new Error("JIT provisioning is disabled for this provider and no account exists for this email.");
    Object.assign(e, { code: "JIT_DISABLED", status: 403 });
    throw e;
  }
  const defaultRole = (provider.jitDefaultRole ?? "STUDENT") as never;
  const fullName = claims.name ?? [claims.firstName, claims.lastName].filter(Boolean).join(" ") ?? claims.email;
  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: claims.email.toLowerCase(), name: fullName, role: defaultRole, isActive: true },
      select: { id: true, email: true },
    });
    // Non-STUDENT default roles require ADMIN approval (SoD): PENDING_APPROVAL until approved.
    const pending = (provider.jitDefaultRole ?? "STUDENT") !== "STUDENT";
    await tx.roleAssignment.create({
      data: {
        userId: user.id, role: (provider.jitDefaultRole ?? "STUDENT") as never,
        reason: `JIT provisioning via ${provider.code}`,
        status: pending ? "PENDING_APPROVAL" : "ACTIVE",
        requiresApproval: pending,
        assignedById: user.id,
      },
    });
    await tx.userIdentityLink.create({
      data: {
        userId: user.id, identityProviderId: provider.id, externalId: claims.externalId,
        externalEmail: claims.email, attributesJson: (claims.raw ?? {}) as never, lastUsedAt: new Date(),
      },
    });
    await writeAudit({
      actorId: user.id, action: "identity.jit.provision", entityType: "User", entityId: user.id,
      contextJson: { providerCode: provider.code, defaultRole: provider.jitDefaultRole ?? "STUDENT", pendingApproval: pending, actorKind: "SYSTEM" },
    }).then(() => undefined).catch(() => undefined);
    return user;
  });
  await writeAudit({ actorId: created.id, action: "auth.idp.jit.provision", entityType: "User", entityId: created.id, after: { providerCode: provider.code } }).catch(() => undefined);
  await notify({ recipientId: created.id, type: "identity.jit.provisioned", title: "Your account was created via single sign-on", body: `An account was provisioned for ${claims.email} via ${provider.name}.`, linkUrl: "/dashboard" }).catch(() => undefined);
  return { userId: created.id, email: created.email, created: true, linked: true };
}

export { decryptSecret };
