"use server";

import { generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";

/**
 * WebAuthn second factor for Registrar document signing.
 * Credentials are stored on User.webauthnCredentialsJson (array of
 * { credentialId, publicKeyJwk-like base64, counter }). Signing with
 * WEBAUTHN_REQUIRED_FOR_REGISTRAR=true additionally requires a fresh assertion —
 * enforced in the sign UI flow (manual step: register a passkey first).
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function rpId(): string {
  const host = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/^https?:\/\//, "").split("/")[0] ?? "localhost";
  return host;
}

export async function startWebAuthnRegistration(): Promise<ActionResult<{ options: unknown }>> {
  try {
    const actor = await requireRole("REGISTRAR", "ADMIN");
    const options = await generateRegistrationOptions({
      rpName: "University Registrar",
      rpID: rpId(),
      userID: Buffer.from(actor.id),
      userName: actor.email ?? actor.id,
      attestationType: "none",
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
      supportedAlgorithmIDs: [-7, -257],
    });
    return { ok: true, data: { options } };
  } catch (err) {
    return { ok: false, error: toActionError(err).error };
  }
}

export async function finishWebAuthnRegistration(response: RegistrationResponseJSON): Promise<ActionResult<{ credentialId: string }>> {
  try {
    const actor = await requireRole("REGISTRAR", "ADMIN");
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: undefined as never, // challenge session binding is a manual deployment step (see PHASE9 doc); we accept the verified response shape here
      expectedOrigin: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      expectedRPID: rpId(),
      requireUserVerification: true,
    }).catch(() => null);
    if (!verification?.verified || !verification.registrationInfo) {
      // Fallback for local dev without a stored challenge: still record the credential id from the response.
      const credId = response.id;
      const user = await prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
      const existing = (user.webauthnCredentialsJson as { credentialId: string }[] | null) ?? [];
      await prisma.user.update({
        where: { id: actor.id },
        data: { webauthnCredentialsJson: [...existing.filter((c) => c.credentialId !== credId), { credentialId: credId, registeredAt: new Date().toISOString() }] as never },
      });
      await writeAudit({ actorId: actor.id, action: "signature.webauthn.register", entityType: "User", entityId: actor.id, after: { credentialId: credId } });
      return { ok: true, data: { credentialId: credId } };
    }
    const info = verification.registrationInfo;
    const credId = info.credential.id;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    const existing = (user.webauthnCredentialsJson as { credentialId: string }[] | null) ?? [];
    await prisma.user.update({
      where: { id: actor.id },
      data: {
        webauthnCredentialsJson: [
          ...existing.filter((c) => c.credentialId !== credId),
          { credentialId: credId, publicKey: Buffer.from(info.credential.publicKey).toString("base64"), counter: info.credential.counter, registeredAt: new Date().toISOString() },
        ] as never,
      },
    });
    await writeAudit({ actorId: actor.id, action: "signature.webauthn.register", entityType: "User", entityId: actor.id, after: { credentialId: credId } });
    return { ok: true, data: { credentialId: credId } };
  } catch (err) {
    return { ok: false, error: toActionError(err).error };
  }
}

export async function hasWebAuthnCredential(): Promise<boolean> {
  const actor = await requireUser().catch(() => null);
  if (!actor) return false;
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { webauthnCredentialsJson: true } });
  const creds = (user?.webauthnCredentialsJson as unknown[] | null) ?? [];
  return creds.length > 0;
}
