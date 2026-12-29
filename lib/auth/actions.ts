"use server";

import { signOut } from "@/lib/auth";
import { requireUser } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit/log";
import { redirect } from "next/navigation";

/** Sign-out Server Action. Audits `auth.logout` best-effort (session is still valid here). */
export async function signOutAction() {
  const actor = await requireUser();
  try {
    await writeAudit({ actorId: actor.id, action: "auth.logout", entityType: "User", entityId: actor.id });
  } catch {
    // Audit must never block sign-out; the Auth.js `signOut` event also records it.
  }
  await signOut({ redirect: false });
  redirect("/login");
}
