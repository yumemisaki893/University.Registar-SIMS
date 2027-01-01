import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAppearanceSettings } from "@/lib/appearance/settings";
import { APPEARANCE_MANAGER_ROLES } from "@/lib/appearance/access";
import { AppearanceManager } from "@/components/appearance/appearance-manager";

async function AppearancePageContent() {
  await requireRole(...APPEARANCE_MANAGER_ROLES);
  const settings = await getAppearanceSettings();
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Appearance (ICT)</h1>
        <p className="text-sm text-muted-foreground">
          Manage only by ICT staff. Changes apply to the login page background and the system color theme (buttons, sidebar, focus rings) immediately.
        </p>
      </div>
      <AppearanceManager initial={settings} />
    </section>
  );
}

export default function AppearancePage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading appearance settings…
        </p>
      }
    >
      <AppearancePageContent />
    </Suspense>
  );
}
