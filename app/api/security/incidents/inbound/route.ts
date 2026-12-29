import { NextResponse } from "next/server";
import { z } from "zod";
import { createIncidentInternal } from "@/lib/security/incidents";

/** POST /api/security/incidents/inbound — SIEM-originated incident (shared-secret signed header). */
export async function POST(request: Request) {
  const secret = process.env.SIEM_INBOUND_SECRET;
  if (!secret || request.headers.get("x-siem-secret") !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({
    category: z.enum(["DATA_BREACH", "UNAUTHORIZED_ACCESS", "DOS_ATTACK", "MALWARE", "INSIDER_THREAT", "PHISHING", "CREDENTIAL_STUFFING", "ACCOUNT_COMPROMISE", "PHYSICAL_SECURITY", "SYSTEM_OUTAGE", "OTHER"]).default("OTHER"),
    severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
    description: z.string().min(5),
    affectedUserId: z.string().optional(),
  }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "validation_error" }, { status: 422 });
  const created = await createIncidentInternal({
    category: parsed.data.category,
    severity: parsed.data.severity,
    description: parsed.data.description,
    detectedBy: "siem-inbound",
    openedById: parsed.data.affectedUserId ?? "system",
    affectedUserId: parsed.data.affectedUserId ?? null,
  });
  if (!created) return NextResponse.json({ error: "create_failed" }, { status: 500 });
  return NextResponse.json({ ok: true, incidentNumber: created.incidentNumber }, { status: 201 });
}
