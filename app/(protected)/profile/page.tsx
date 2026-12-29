import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";

async function ProfilePageContent() {
  const user = await getCurrentUser();
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold">My Profile</h1>
      <p className="text-sm text-muted-foreground">
        Placeholder for your own profile (Phase 1: session identity only — student record linking arrives with the SIS
        module).
      </p>
      <dl className="max-w-sm space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">Name</dt><dd>{user?.name ?? "—"}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Email</dt><dd>{user?.email ?? "—"}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Role</dt><dd>{user?.role}</dd></div>
      </dl>
    </section>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ProfilePageContent />
    </Suspense>
  );
}
