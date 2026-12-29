import { SAML } from "@node-saml/node-saml";
import { prisma } from "@/lib/prisma";
import { mapClaims, provisionFromClaims, type IdpClaims } from "@/lib/identity/provision";

async function loadProvider(code: string) {
  const provider = await prisma.identityProvider.findUnique({ where: { code } });
  if (!provider || provider.protocol !== "SAML2" || !provider.isActive) {
    const e = new Error(`SAML provider ${code} is not configured.`);
    Object.assign(e, { code: "IDP_NOT_CONFIGURED", status: 503 });
    throw e;
  }
  return provider;
}

function spEntityId(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return process.env.SAML_SP_ENTITY_ID ?? `${base}/api/auth/saml/sp`;
}

function buildSaml(provider: { samlEntityId: string | null; samlSsoUrl: string | null; samlCertificatePem: string | null }, code: string) {
  return new SAML({
    entryPoint: provider.samlSsoUrl as string,
    issuer: spEntityId(),
    callbackUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/auth/idp/${code}/callback`,
    idpCert: provider.samlCertificatePem as string,
    acceptedClockSkewMs: 300000,
  });
}

export async function beginSamlLogin(code: string): Promise<string> {
  const provider = await loadProvider(code);
  const saml = buildSaml(provider, code);
  const url = await saml.getAuthorizeUrlAsync("", "", {});
  return url;
}

export async function handleSamlCallback(code: string, samlResponse: string): Promise<{ userId: string; email: string; created: boolean; claims: IdpClaims }> {
  const provider = await loadProvider(code);
  const saml = buildSaml(provider, code);
  const { profile } = await saml.validatePostResponseAsync({ SAMLResponse: samlResponse });
  if (!profile) throw Object.assign(new Error("SAML validation produced no profile."), { code: "SAML_VALIDATION_FAILED", status: 401 });
  const raw: Record<string, unknown> = {
    sub: (profile as { nameID?: string }).nameID ?? "",
    nameID: (profile as { nameID?: string }).nameID ?? "",
    ...(profile as Record<string, unknown>),
  };
  const get = (k: string) => {
    const v = raw[k];
    return Array.isArray(v) ? String(v[0] ?? "") : typeof v === "string" ? v : undefined;
  };
  raw.email = get("email") ?? get("mail") ?? get("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress");
  const mapped = mapClaims(provider, raw);
  mapped.emailVerified = true; // SAML assertion from a verified IdP is treated as verified email.
  const result = await provisionFromClaims(code, mapped);
  return { ...result, claims: mapped };
}
