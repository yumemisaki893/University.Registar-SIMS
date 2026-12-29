import { NextResponse } from "next/server";
import { authenticateClient, issueClientToken, issueUserToken, logApiRequest } from "@/lib/api/auth";
import { prisma } from "@/lib/prisma";
import { jwtVerify } from "jose";
import { writeAudit } from "@/lib/audit/log";

function jwtSecret(): Uint8Array {
  return new TextEncoder().encode(process.env.API_JWT_SECRET ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-api-secret-change-me");
}

/** POST /api/v1/oauth/token — client_credentials (server-to-server) or authorization_code (delegated, code = short-lived JWT from /authorize). */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const form = await request.formData().catch(() => null);
  const grantType = String(form?.get("grant_type") ?? "");
  const clientId = String(form?.get("client_id") ?? "");
  const clientSecret = String(form?.get("client_secret") ?? "");
  const scopeParam = String(form?.get("scope") ?? "");

  const client = await authenticateClient(clientId, clientSecret);
  if (!client) {
    return NextResponse.json({ error: "invalid_client" }, { status: 401 });
  }

  const issue = async (token: string) => {
    await logApiRequest(client.id, "POST", "/api/v1/oauth/token", 200, startedAt);
    await writeAudit({
      actorId: null,
      action: "api.token.issue",
      entityType: "ApiClient",
      entityId: client.id,
      after: { actorKind: "api", grantType, clientId },
    }).catch(() => undefined);
    return NextResponse.json({ access_token: token, token_type: "Bearer", expires_in: grantType === "client_credentials" ? 3600 : 1800, scope: (client.scopesJson as string[]).join(" ") });
  };

  if (grantType === "client_credentials") {
    const token = await issueClientToken(client);
    return issue(token);
  }
  if (grantType === "authorization_code") {
    const code = String(form?.get("code") ?? "");
    try {
      const { payload } = await jwtVerify(code, jwtSecret());
      if (String(payload.clientDbId) !== client.id) throw new Error("code client mismatch");
      const scopes = (payload.scopes as string[]) ?? [];
      const token = await issueUserToken(String(payload.userId), client.id, client.clientId, scopes);
      return issue(token);
    } catch {
      return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
    }
  }
  void scopeParam;
  void prisma;
  return NextResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
}
