import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/api/auth";
import { issueUserToken } from "@/lib/api/auth";

/**
 * GET /api/v1/oauth/authorize — minimal consent screen (session required).
 * On confirm it redirects to the client's registered redirect_uri with a
 * short-lived code JWT (30m), exchanged at /oauth/token.
 */
export async function GET(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const url = new URL(request.url);
  const clientId = url.searchParams.get("client_id") ?? "";
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  const scope = (url.searchParams.get("scope") ?? "").split(/\s+/).filter(Boolean);
  const client = await prisma.apiClient.findUnique({ where: { clientId } });
  if (!client || !client.isActive) {
    return NextResponse.json({ error: "unknown_client" }, { status: 400 });
  }
  const allowedUris = (client.redirectUrisJson as string[]) ?? [];
  if (!allowedUris.includes(redirectUri)) {
    return NextResponse.json({ error: "redirect_uri_not_registered" }, { status: 400 });
  }
  const allowedScopes = (client.scopesJson as string[]) ?? [];
  const granted = scope.length ? scope.filter((s) => allowedScopes.includes(s)) : allowedScopes;

  if (url.searchParams.get("consent") === "approve") {
    const code = await issueUserToken(user.id, client.id, client.clientId, granted);
    const target = new URL(redirectUri);
    target.searchParams.set("code", code);
    target.searchParams.set("state", url.searchParams.get("state") ?? "");
    return NextResponse.redirect(target);
  }

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = `<!doctype html><html><head><title>Authorize ${esc(client.name)}</title></head><body style="font-family:system-ui;max-width:32rem;margin:3rem auto">
    <h1>Authorize ${esc(client.name)} (${esc(client.ownerOrg)})</h1>
    <p>This application will be able to access, within its approved scopes: <strong>${granted.map(esc).join(", ")}</strong></p>
    <p>Signed in as ${esc(user.email ?? user.id)}.</p>
    <form method="get">
      <input type="hidden" name="client_id" value="${esc(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${esc(redirectUri)}" />
      <input type="hidden" name="scope" value="${esc(granted.join(" "))}" />
      <input type="hidden" name="state" value="${esc(url.searchParams.get("state") ?? "")}" />
      <input type="hidden" name="consent" value="approve" />
      <button type="submit" style="padding:.5rem 1rem">Approve</button>
    </form></body></html>`;
  return new NextResponse(html, { headers: { "Content-Type": "text/html" } });
}
