import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { unsubscribeToken } from "@/lib/notifications/send";

/** Email unsubscribe: flips NotificationPreference.emailEnabled=false (HMAC-checked). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId") ?? "";
  const token = url.searchParams.get("token") ?? "";
  if (!userId || token !== unsubscribeToken(userId)) {
    return NextResponse.json({ error: "Invalid unsubscribe token" }, { status: 403 });
  }
  await prisma.notificationPreference.upsert({
    where: { userId },
    update: { emailEnabled: false },
    create: { userId, emailEnabled: false, inAppEnabled: true },
  });
  return NextResponse.json({ ok: true, message: "Email notifications disabled." });
}
