import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { ConsentControls } from "@/components/parent/consent-controls";
import { PushSubscribeButton } from "@/components/pwa/push-subscribe";

async function MySettingsPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const links = me?.linkedStudentId
    ? await prisma.studentGuardian.findMany({
        where: { studentId: me.linkedStudentId },
        include: { guardian: { select: { firstName: true, lastName: true, relationship: true } } },
      })
    : [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Push notifications</h2>
        <p className="mb-2 text-sm text-muted-foreground">Get notified on enrollment confirmations, payments, grades, and issued documents.</p>
        <PushSubscribeButton />
      </div>
      <div className="space-y-3">
        <h2 className="font-semibold">Parent / guardian sharing</h2>
        <p className="text-sm text-muted-foreground">You control what guardians can see. Revoking takes effect immediately.</p>
        {links.map((link) => (
          <div key={link.id} className="space-y-2">
            <p className="text-sm font-medium">
              {link.guardian.firstName} {link.guardian.lastName} ({link.guardian.relationship})
            </p>
            <ConsentControls
              linkId={link.id}
              initial={link.consentToShare && !link.consentRevokedAt}
              shared={(link.sharedResourcesJson as string[] | null) ?? []}
            />
          </div>
        ))}
        {links.length === 0 && <p className="text-sm text-muted-foreground">No guardians linked. Ask the Registrar to link a parent/guardian account.</p>}
      </div>
    </section>
  );
}

export default function MySettingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MySettingsPageContent />
    </Suspense>
  );
}
