import { NextResponse } from "next/server";
import { cookies } from "next/headers";

/** GET /api/orcid/authorize — start ORCID OAuth (requires ORCID_CLIENT_ID). */
export async function GET(request: Request) {
  const clientId = process.env.ORCID_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: "orcid_not_configured", message: "ORCID_CLIENT_ID is not configured." }, { status: 503 });
  }
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const url = new URL("https://orcid.org/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "/authenticate");
  url.searchParams.set("redirect_uri", `${base}/api/orcid/callback`);
  const facultyId = new URL(request.url).searchParams.get("facultyId") ?? "";
  const store = await cookies();
  store.set("orcid-state", facultyId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(url.toString());
}
