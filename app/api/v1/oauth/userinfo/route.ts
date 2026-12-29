import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";

export async function GET(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "student:read:minimal", startedAt);
  if (!guard.ok) return guard.response;
  if (!guard.token.userId) {
    await logApiRequest(guard.token.clientDbId, "GET", "/api/v1/oauth/userinfo", 400, startedAt);
    return NextResponse.json({ error: "client_credentials tokens have no user" }, { status: 400 });
  }
  const user = await prisma.user.findUnique({
    where: { id: guard.token.userId },
    select: { id: true, email: true, name: true, role: true },
  });
  await logApiRequest(guard.token.clientDbId, "GET", "/api/v1/oauth/userinfo", user ? 200 : 404, startedAt);
  if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  return apiJson({ sub: user.id, email: user.email, name: user.name, role: user.role }, 200, guard.rateLimitPerMin);
}
