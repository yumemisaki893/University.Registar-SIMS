import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function ParentLandingPageContent() {
  const actor = await requireUser();
  const links = await prisma.studentGuardian.findMany({
    where: { guardian: { userId: actor.id } },
    include: { student: { select: { id: true, studentId: true, firstName: true, lastName: true, program: true, status: true } } },
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Parent Portal</h1>
      {links.length === 0 && <p className="text-sm text-muted-foreground">No students are linked to your account. Ask the Registrar to link your guardian record.</p>}
      <div className="space-y-2">
        {links.map((link) => {
          const resources = (link.sharedResourcesJson as string[] | null) ?? [];
          const active = link.consentToShare && !link.consentRevokedAt;
          return (
            <div key={link.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{link.student.lastName}, {link.student.firstName} ({link.student.studentId})</span>
                <Badge variant={active ? "default" : "destructive"}>{active ? "sharing on" : "consent revoked/off"}</Badge>
                <span className="text-muted-foreground">{link.student.program} · {link.student.status} · shared: {resources.join(", ") || "none"}</span>
              </div>
              {active ? (
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                  {resources.includes("grades") && <Link className="underline" href={`/parent/students/${link.studentId}/grades`}>Grades</Link>}
                  {resources.includes("attendance") && <Link className="underline" href={`/parent/students/${link.studentId}/attendance`}>Attendance</Link>}
                  {resources.includes("finances") && <Link className="underline" href={`/parent/students/${link.studentId}/finances`}>Finances</Link>}
                  {resources.includes("conduct") && <Link className="underline" href={`/parent/students/${link.studentId}/conduct`}>Conduct</Link>}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Consent revoked — the student controls sharing. Contact them or the Registrar.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function ParentLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ParentLandingPageContent />
    </Suspense>
  );
}
