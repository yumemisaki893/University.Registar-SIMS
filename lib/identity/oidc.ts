import * as client from "openid-client";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/enterprise/crypto";
import { mapClaims, provisionFromClaims, type IdpClaims } from "@/lib/identity/provision";

async function loadProvider(code: string) {
  const provider = await prisma.identityProvider.findUnique({ where: { code } });
  if (!provider || provider.protocol !== "OIDC" || !provider.isActive) {
    const e = new Error(`OIDC provider ${code} is not configured.`);
    Object.assign(e, { code: "IDP_NOT_CONFIGURED", status: 503 });
    throw e;
  }
  return provider;
}

function redirectUri(code: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base}/api/auth/idp/${code}/callback`;
}

export async function beginOidcLogin(code: string): Promise<{ url: string; verifier: string; state: string; nonce: string }> {
  const provider = await loadProvider(code);
  const secret = decryptSecret(provider.clientSecretEncrypted) ?? "";
  const config = await client.discovery(new URL(provider.issuerUrl as string), provider.clientId as string, secret || undefined, client.ClientSecretBasic(secret), { execute: [client.allowInsecureRequests] });
  const state = client.randomState();
  const nonce = client.randomNonce();
  const verifier = client.randomPKCECodeVerifier();
  const challenge = await client.calculatePKCECodeChallenge(verifier);
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri(code),
    scope: ((provider.scopesJson as string[] | null) ?? ["openid", "email", "profile"]).join(" "),
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return { url: url.toString(), verifier, state, nonce };
}

export async function handleOidcCallback(
  code: string,
  callbackUrl: string,
  expected: { verifier: string; state: string; nonce: string },
): Promise<{ userId: string; email: string; created: boolean; claims: IdpClaims }> {
  const provider = await loadProvider(code);
  const secret = decryptSecret(provider.clientSecretEncrypted) ?? "";
  const config = await client.discovery(new URL(provider.issuerUrl as string), provider.clientId as string, secret || undefined, client.ClientSecretBasic(secret), { execute: [client.allowInsecureRequests] });
  const tokens = await client.authorizationCodeGrant(config, new URL(callbackUrl), {
    pkceCodeVerifier: expected.verifier,
    expectedState: expected.state,
    expectedNonce: expected.nonce,
  });
  const claims = tokens.claims() as Record<string, unknown>;
  const mapped = mapClaims(provider, claims);
  if (!mapped.externalId) throw Object.assign(new Error("ID token missing sub claim."), { code: "CLAIMS_INCOMPLETE", status: 422 });
  const result = await provisionFromClaims(code, mapped);
  return { ...result, claims: mapped };
}

export { mapClaims };
