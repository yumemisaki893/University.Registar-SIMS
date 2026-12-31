import { Suspense } from "react";
import Link from "next/link";
import { ClipboardList, FileWarning, IdCard, LayoutGrid, Loader2, Target, UserPlus, Users, type LucideIcon } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getDashboardStats } from "@/lib/dashboard/stats";
import { getOutcomeAttainmentSummary } from "@/lib/obe/attainment";

const ROLE_BLURB: Record<string, string> = {
  ADMIN: "Full access: students, enrollment, templates, ID generation, and privacy tools.",
  SENIOR_ADMIN: "Full access, plus creating accounts of every role, including other senior admins.",
  REGISTRAR: "Students, enrollment, and ID generation for your registrar office.",
  STUDENT: "Your profile and your generated school ID.",
};

// Stat-card icons match the sidebar NAV icon for the same destination, so a
// glyph learned in the sidebar reads the same on the dashboard.
function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  iconClassName = "bg-primary/10 text-primary",
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: LucideIcon;
  iconClassName?: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${iconClassName}`}>
        <Icon className="size-5" aria-hidden />
      </span>
    </>
  );
  const className =
    "flex items-start justify-between gap-3 rounded-lg border bg-card p-4 shadow-sm" +
    (href ? " transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : "");
  return href ? (
    <Link href={href} className={className} aria-label={`${label}: ${value}`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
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
          <StatCard label="Active students" value={stats.totalActiveStudents} icon={Users} href="/students" iconClassName="bg-blue-500/10 text-blue-600 dark:text-blue-400" />
          <StatCard
            label="Enrolled this term"
            value={stats.enrolledThisTerm}
            hint={stats.currentTerm ? `Term ${stats.currentTerm} (latest enrollment)` : "No enrollments yet (Phase 3)"}
            icon={ClipboardList}
            href="/enrollment"
            iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          />
          <StatCard
            label="Pending rectifications"
            value={stats.pendingRectifications}
            hint="See Rectifications queue"
            icon={FileWarning}
            href="/rectifications"
            iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
          />
          <StatCard
            label="New students (7 days)"
            value={stats.recentCreations7d}
            hint="Student records created in the last 7 days"
            icon={UserPlus}
            href="/students"
            iconClassName="bg-violet-500/10 text-violet-600 dark:text-violet-400"
          />
          <StatCard
            label="Sections at capacity"
            value={stats.sectionsAtCapacity}
            icon={LayoutGrid}
            href="/admin/sections"
            iconClassName="bg-rose-500/10 text-rose-600 dark:text-rose-400"
          />
          <StatCard
            label="Avg. outcome attainment"
            value={obe ? `${Math.round(obe.averageRatio * 100)}%` : "—"}
            hint={obe ? `${obe.studentsMeasured} student(s) measured (OBE)` : undefined}
            icon={Target}
            iconClassName="bg-teal-500/10 text-teal-600 dark:text-teal-400"
          />
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border bg-card p-4 shadow-sm">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <IdCard className="size-5" aria-hidden />
          </span>
          <p className="text-sm text-muted-foreground">Your profile and ID sections are in the sidebar.</p>
        </div>
      )}
    </section>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading dashboard…
        </p>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
