import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { StartApplicationForm } from "@/components/admissions/applicant-forms";

export const metadata = { title: "Start application — Admissions" };

async function ApplyStartPageContent() {
  const [cycles, slots] = await Promise.all([
    prisma.applicationCycle.findMany({ where: { isActive: true }, orderBy: { opensAt: "desc" }, select: { id: true, label: true, code: true } }).catch(() => []),
    prisma.programSlot.findMany({ where: { isActive: true }, select: { program: true }, distinct: ["program"] }).catch(() => []),
  ]);
  const programs = [...new Set(slots.map((s) => s.program))].sort();
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6 py-12">
      <h1 className="text-2xl font-semibold">Start your application</h1>
      <p className="text-sm text-muted-foreground">
        We will email you a secure link to your personal applicant portal. Your email is your identity —
        we never share whether an application already exists for an address.
      </p>
      <StartApplicationForm cycles={cycles} programs={programs.length ? programs : ["BS Computer Science"]} />
    </main>
  );
}

export default function ApplyStartPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApplyStartPageContent />
    </Suspense>
  );
}
