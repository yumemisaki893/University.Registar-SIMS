import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ApproveBudgetButton, AssignRoleControl, JoinLeaveButtons, OrgAttendanceButton, OrgBudgetForm, OrgEventApproveButtons, OrgEventForm, OrgRecognitionButtons, OrgTransactionForm } from "@/components/campus/forms";

async function OrgDetailPageContent({ params }: PageProps<"/orgs/[id]">) {
  const user = await requireRole("ADMIN", "STUDENT_AFFAIRS_COORDINATOR", "REGISTRAR", "STUDENT", "FACULTY");
  const { id } = await params;
  const org = await prisma.studentOrg.findUnique({
    where: { id },
    include: {
      adviser: { select: { firstName: true, lastName: true } },
      memberships: {
        where: { status: "ACTIVE", leftAt: null },
        include: { student: { select: { studentId: true, lastName: true, firstName: true } } },
        orderBy: { joinedAt: "asc" },
      },
      events: { orderBy: { eventDate: "desc" }, take: 20 },
      budgets: { include: { transactions: { orderBy: { transactionDate: "desc" }, take: 10 } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!org) return <p className="text-sm text-destructive">Org not found.</p>;
  let myStudentId: string | null = null;
  if (user.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: user.id }, select: { linkedStudentId: true } }).catch(() => null);
    myStudentId = me?.linkedStudentId ?? null;
  }
  const joined = myStudentId ? org.memberships.some((m) => m.studentId === myStudentId) : false;
  const canRecognize = user.role === "ADMIN" || user.role === "STUDENT_AFFAIRS_COORDINATOR";
  const approval = (org.approvalStatusJson as Record<string, unknown> | null) ?? {};

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{org.name}</h1>
        <span className="font-mono text-sm">{org.code}</span>
        <Badge variant={org.status === "RECOGNIZED" ? "default" : "secondary"}>{org.status.replace(/_/g, " ")}</Badge>
        <span className="text-muted-foreground">Adviser: {org.adviser.lastName}, {org.adviser.firstName}</span>
        {myStudentId && <span className="ml-auto"><JoinLeaveButtons orgId={org.id} joined={joined} /></span>}
      </div>
      {org.description && <p className="text-sm text-muted-foreground">{org.description}</p>}
      {org.status === "PENDING_RECOGNITION" && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Recognition pipeline</p>
          <p className="text-muted-foreground">Adviser confirmed: {approval.adviserConfirmedAt ? String(approval.adviserConfirmedAt).slice(0, 10) : "pending"} · Coordinator recognized: {approval.coordinatorApprovedAt ? String(approval.coordinatorApprovedAt).slice(0, 10) : "pending"}</p>
          {canRecognize && <div className="mt-2"><OrgRecognitionButtons orgId={org.id} /></div>}
        </div>
      )}

      <div className="space-y-2">
        <h2 className="font-semibold">Members ({org.memberships.length})</h2>
        {org.memberships.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span>{m.student.lastName}, {m.student.firstName} ({m.student.studentId})</span>
            <Badge variant={m.role === "MEMBER" ? "outline" : "default"}>{m.role}{m.position ? ` · ${m.position}` : ""}</Badge>
            <span className="ml-auto"><AssignRoleControl membershipId={m.id} /></span>
          </div>
        ))}
        {org.memberships.length === 0 && <p className="text-sm text-muted-foreground">No active members.</p>}
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold">Events</h2>
        <OrgEventForm orgId={org.id} />
        {org.events.map((e) => (
          <div key={e.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{e.title}</span>
              <Badge variant={e.status === "APPROVED" ? "default" : "secondary"}>{e.status}</Badge>
              <span className="text-muted-foreground">{e.eventDate.toISOString().slice(0, 10)}{e.venue ? ` · ${e.venue}` : ""} · {e.attendanceCount} attended</span>
              <span className="ml-auto inline-flex gap-1">
                <OrgEventApproveButtons eventId={e.id} />
                <OrgAttendanceButton eventId={e.id} studentIds={org.memberships.map((m) => m.studentId)} />
              </span>
            </div>
            {e.approvalStatusJson ? <p className="text-xs text-muted-foreground">Approvals: {JSON.stringify(e.approvalStatusJson)}</p> : null}
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold">Budgets</h2>
        <OrgBudgetForm orgId={org.id} />
        {org.budgets.map((b) => (
          <div key={b.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{b.academicYear} {b.semester}</span>
              <Badge variant={b.approvalStatus === "APPROVED" ? "default" : "secondary"}>{b.approvalStatus}</Badge>
              <span className="text-muted-foreground">Allocated ₱{b.allocatedAmount.toFixed(2)} · Spent ₱{b.spentAmount.toFixed(2)} · Remaining ₱{b.remainingAmount.toFixed(2)}</span>
              {b.approvalStatus === "PENDING" && <span className="ml-auto"><ApproveBudgetButton budgetId={b.id} /></span>}
            </div>
            {b.approvalStatus === "APPROVED" && <OrgTransactionForm budgetId={b.id} />}
            {b.transactions.map((t) => (
              <p key={t.id} className="text-xs text-muted-foreground">{t.transactionDate.toISOString().slice(0, 10)} · {t.type} ₱{t.amount.toFixed(2)} — {t.description}</p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function OrgDetailPage(props: Parameters<typeof OrgDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OrgDetailPageContent {...props} />
    </Suspense>
  );
}
