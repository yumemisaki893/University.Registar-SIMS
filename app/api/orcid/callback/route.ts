import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { getCurrentUser } from "@/lib/auth/session";

/** GET /api/orcid/callback?code=… — exchange code, store ORCID iD on the faculty profile. */
export async function GET(request: Request) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/research/faculty?orcidError=${reason}`, base));
  const clientId = process.env.ORCID_CLIENT_ID;
  const clientSecret = process.env.ORCID_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail("not_configured");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return fail("missing_code");
  const store = await cookies();
  const facultyId = store.get("orcid-state")?.value ?? "";
  const user = await getCurrentUser().catch(() => null);
  const faculty = facultyId
    ? await prisma.faculty.findUnique({ where: { id: facultyId }, select: { id: true, userId: true } }).catch(() => null)
    : user
      ? await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true, userId: true } }).catch(() => null)
      : null;
  if (!faculty) return fail("faculty_not_found");

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: `${base}/api/orcid/callback`,
  });
  const res = await fetch("https://orcid.org/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res?.ok) return fail("token_exchange_failed");
  const tokens = (await res.json().catch(() => ({}))) as { orcid?: string };
  const orcidId = tokens.orcid;
  if (!orcidId || !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(orcidId)) return fail("bad_orcid_id");

  const clash = await prisma.facultyResearchProfile.findUnique({ where: { orcidId }, select: { facultyId: true } }).catch(() => null);
  if (clash && clash.facultyId !== faculty.id) return fail("orcid_taken");
  const profile = await prisma.facultyResearchProfile.upsert({
    where: { facultyId: faculty.id },
    update: { orcidId },
    create: { facultyId: faculty.id, orcidId, expertiseJson: [] as never },
    select: { id: true },
  });
  await writeAudit({
    actorId: user?.id ?? faculty.userId ?? null, action: "research.facultyprofile.orcid.link",
    entityType: "FacultyResearchProfile", entityId: profile.id, actorRole: user?.role ?? null,
    after: { orcidId },
  }).catch(() => undefined);
  await writeAudit({
    actorId: user?.id ?? null, action: "research.orcid.link",
    entityType: "FacultyResearchProfile", entityId: profile.id,
    after: { orcidId },
  }).catch(() => undefined);
  store.delete("orcid-state");
  return NextResponse.redirect(new URL(`/research/faculty/${faculty.id}?orcidLinked=1`, base));
}
