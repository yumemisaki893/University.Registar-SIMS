import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateFinancialHolds } from "@/lib/finance/holds";
import { authorizeCron } from "@/lib/retention/guard";

/** Daily 04:00 UTC financial-hold evaluation (system actor). */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const students = await prisma.student.findMany({
    where: { softDeleted: false, feeAssessments: { some: { balance: { gt: 0 } } } },
    select: { id: true },
  });
  let created = 0;
  let released = 0;
  for (const s of students) {
    const r = await evaluateFinancialHolds(s.id).catch(() => ({ created: 0, released: 0 }));
    created += r.created;
    released += r.released;
  }
  return NextResponse.json({ ok: true, studentsChecked: students.length, created, released });
}
