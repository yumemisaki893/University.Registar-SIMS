import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { getDashboardStats } from "@/lib/dashboard/stats";
import { getOutcomeAttainmentSummary } from "@/lib/obe/attainment";

const ROLE_BLURB: Record<string, string> = {
  ADMIN: "Full access: students, enrollment, templates, ID generation, and privacy tools.",
  SENIOR_ADMIN: "Full access, plus creating accounts of every role, including other senior admins.",
  REGISTRAR: "Students, enrollment, and ID generation for your registrar office.",
  STUDENT: "Your profile and your generated school ID.",
};

function StatCard({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-md border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

async function DashboardContent() {
  const user = await getCurrentUser();
  const staff = user?.role === "ADMIN" || user?.role === "REGISTRAR";
  const [stats, obe] = staff ? await Promise.all([getDashboardStats(), getOutcomeAttainmentSummary()]) : [null, null];

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome{user?.name ? `, ${user.name}` : ""}.</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as <span className="font-medium text-foreground">{user?.role}</span>
          {user?.email ? ` (${user.email})` : ""}. {user ? ROLE_BLURB[user.role] : ""}
        </p>
      </div>

      {stats ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Active students" value={stats.totalActiveStudents} />
          <StatCard
            label="Enrolled this term"
            value={stats.enrolledThisTerm}
            hint={stats.currentTerm ? `Term ${stats.currentTerm} (latest enrollment)` : "No enrollments yet (Phase 3)"}
          />
          <StatCard label="Pending rectifications" value={stats.pendingRectifications} hint="See Rectifications queue" />
          <StatCard label="Created last 7 days" value={stats.recentCreations7d} />
          <StatCard label="Sections at capacity" value={stats.sectionsAtCapacity} />
          <StatCard
            label="Avg. outcome attainment"
            value={obe ? `${Math.round(obe.averageRatio * 100)}%` : "—"}
            hint={obe ? `${obe.studentsMeasured} student(s) measured (OBE)` : undefined}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Your profile and ID sections are in the sidebar.</p>
      )}
    </section>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DashboardContent />
    </Suspense>
  );
}
