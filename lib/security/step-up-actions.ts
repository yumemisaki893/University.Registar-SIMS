"use server";

import { verifyStepUpChallenge as verifyInternal, createStepUpChallenge as createInternal } from "@/lib/security/step-up";
import { requireUser } from "@/lib/auth/guards";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

export async function verifyStepUpChallenge(challengeId: string, code: string): Promise<ActionResult<{ verified: boolean }>> {
  const actor = await requireUser();
  void actor;
  const result = await verifyInternal(challengeId, code);
  if (!result.verified) {
    return { ok: false, error: { code: "STEPUP_FAILED", status: 422, message: result.reason ?? "Verification failed." } };
  }
  revalidateTag("devices", "max");
  return { ok: true, data: { verified: true } };
}

export async function createStepUpChallengeAction(action: string): Promise<ActionResult<{ challengeId: string }>> {
  const actor = await requireUser();
  const challenge = await createInternal(actor.id, { action, type: "EMAIL_OTP" });
  return { ok: true, data: { challengeId: challenge.id } };
}
