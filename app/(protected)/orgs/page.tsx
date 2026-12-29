import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function OrgsDashboardPageContent() {
  await requireRole("ADMIN", "STUDENT_AFFAIRS_COORDINATOR", "REGISTRAR", "STUDENT", "FACULTY");
  const [pending, pendingEvents, pendingBudgets, recognized] = await Promise.all([
    prisma.studentOrg.count({ where: { status: "PENDING_RECOGNITION" } }).catch(() => 0),
    prisma.orgEvent.count({ where: { status: "PLANNED" } }).catch(() => 0),
    prisma.orgBudget.count({ where: { approvalStatus: "PENDING" } }).catch(() => 0),
    prisma.studentOrg.count({ where: { status: "RECOGNIZED" } }).catch(() => 0),
  ]);
  const cards: [string, string, string][] = [
    ["Pending recognitions", String(pending), "/orgs/registry"],
    ["Events awaiting approval", String(pendingEvents), "/orgs/registry"],
    ["Budgets pending", String(pendingBudgets), "/orgs/registry"],
    ["Recognized orgs", String(recognized), "/orgs/registry"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Student Organizations</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-md border p-3 hover:bg-accent">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/orgs/registry" className="rounded-md border px-3 py-1.5 hover:bg-accent">Registry</Link>
        <Link href="/my-orgs" className="rounded-md border px-3 py-1.5 hover:bg-accent">My orgs</Link>
        <Link href="/faculty/advising" className="rounded-md border px-3 py-1.5 hover:bg-accent">Adviser view</Link>
      </div>
      <Badge variant="outline">Recognition requires adviser confirmation + coordinator recognition (dual approval, no shortcut)</Badge>
    </section>
  );
}

export default function OrgsDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OrgsDashboardPageContent />
    </Suspense>
  );
}
