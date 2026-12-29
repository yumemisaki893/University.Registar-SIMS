import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { buildHemisExtract } from "@/lib/reports/hemis";
import { writeAudit } from "@/lib/audit/log";
import { authorizeCron } from "@/lib/retention/guard";

/** Monthly 1st 05:00 UTC: persist the active term's HEMIS extract to Blob for archival. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const term = await prisma.term.findFirst({ where: { active: true } });
  if (!term) {
    return NextResponse.json({ ok: false, error: "No active term" }, { status: 200 });
  }
  const payload = await buildHemisExtract(term.id, "system");
  const date = new Date().toISOString().slice(0, 10);
  const blob = await put(`reports/hemis-${term.code}-${date}.json`, JSON.stringify(payload, null, 2), {
    access: "public",
    contentType: "application/json",
  });
  await writeAudit({
    actorId: null,
    action: "report.hemis.snapshot",
    entityType: "Term",
    entityId: term.id,
    after: { actorKind: "system", blobUrl: blob.url, termCode: term.code, date },
  });
  return NextResponse.json({ ok: true, termCode: term.code, snapshotUrl: blob.url });
}
