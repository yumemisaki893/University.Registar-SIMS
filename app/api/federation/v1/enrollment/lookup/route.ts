import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { recordInboundFederation } from "@/lib/federation/inbound";

/** POST /api/federation/v1/enrollment/lookup { studentNumber } → minimal cross-enrollment status (no grades/PII). */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "enrollment:read:count_only", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ studentNumber: z.string().min(1) }).safeParse(body);
  const studentNumber = parsed.success ? parsed.data.studentNumber : "";
  const student = studentNumber
    ? await prisma.student.findUnique({
        where: { studentId: studentNumber },
        select: { id: true, status: true, campus: { select: { code: true } }, _count: { select: { enrollments: true } } },
      }).catch(() => null)
    : null;
  await recordInboundFederation({
    clientId: guard.token.clientId, transactionType: "enrollment.lookup",
    subjectReference: studentNumber, payload: body, actorId: guard.token.userId ?? null,
  });
  await logApiRequest(guard.token.clientDbId, "POST", "/api/federation/v1/enrollment/lookup", 200, startedAt);
  return apiJson({
    exists: Boolean(student),
    studentNumber,
    status: student?.status ?? null,
    campusCode: student?.campus?.code ?? null,
    enrollmentCount: student?._count.enrollments ?? 0,
  }, 200, guard.rateLimitPerMin);
}
