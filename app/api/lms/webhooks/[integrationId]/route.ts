import { NextResponse } from "next/server";
import { processLmsWebhook } from "@/lib/lms/actions";

/** LMS webhook receiver: HMAC-verified, idempotent on event ID. */
export async function POST(request: Request, { params }: { params: Promise<{ integrationId: string }> }) {
  const { integrationId } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const eventId = String(body.eventId ?? body.id ?? "");
  const eventType = String(body.eventType ?? body.type ?? "unknown");
  if (!eventId) return NextResponse.json({ error: "eventId required" }, { status: 400 });
  const signature = request.headers.get("x-lms-signature");
  const result = await processLmsWebhook(integrationId, eventId, eventType, body, signature);
  if (!result.processed) return NextResponse.json({ error: result.error ?? "rejected" }, { status: 401 });
  return NextResponse.json({ ok: true, duplicate: !!result.duplicate });
}
