import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";

/** GET /api/v1/students/:studentId/enrollment-summary — minimal fields only (no contact/DOB/LRN/grades). */
export async function GET(request: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const startedAt = Date.now();
  const { studentId } = await params;
  const guard = await guardApiRequest(request, "student:read:minimal", startedAt);
  if (!guard.ok) return guard.response;
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, program: true, yearLevel: true, status: true, softDeleted: true },
  });
  if (!student || student.softDeleted) {
    await logApiRequest(guard.token.clientDbId, "GET", `/api/v1/students/${studentId}/enrollment-summary`, 404, startedAt);
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  await logApiRequest(guard.token.clientDbId, "GET", `/api/v1/students/${studentId}/enrollment-summary`, 200, startedAt);
  return apiJson(
    { studentId: student.id, program: student.program, yearLevel: student.yearLevel, enrollmentStatus: student.status },
    200,
    guard.rateLimitPerMin,
  );
}
