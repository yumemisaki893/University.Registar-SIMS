import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit/log";
import { ConditionalAccessBlockedError, StepUpRequiredError } from "@/lib/governance/errors";
import { evaluatePolicies, loadActivePolicies, type PolicyContext } from "@/lib/security/conditional-access";
import { classifyRequestNetwork, manilaHour } from "@/lib/security/network";
import { createStepUpChallenge, isStepUpFresh } from "@/lib/security/step-up";
import { createIncidentInternal } from "@/lib/security/incidents";
import type { Role } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/auth/session";

export const DEVICE_FP_COOKIE = "device-fp";

export async function currentDeviceFingerprint(): Promise<string | null> {
  try {
    const store = await cookies();
    return store.get(DEVICE_FP_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

async function buildContext(actor: CurrentUser, action: string): Promise<PolicyContext> {
  const h = await headers();
  const network = await classifyRequestNetwork(h);
  const fp = await currentDeviceFingerprint();
  const [userRow, device, scopes] = await Promise.all([
    prisma.user.findUnique({ where: { id: actor.id }, select: { webauthnCredentialsJson: true } }).catch(() => null),
    fp ? prisma.deviceRegistration.findFirst({ where: { userId: actor.id, deviceFingerprint: fp, revokedAt: null }, select: { isTrusted: true } }).catch(() => null) : Promise.resolve(null),
    prisma.userDepartmentScope.findMany({ where: { userId: actor.id, isActive: true }, include: { department: { select: { code: true } } } }).catch(() => []),
  ]);
  const hasMfaEnrolled = Boolean(userRow?.webauthnCredentialsJson);
  const mfaSatisfied = (await isStepUpFresh(actor.id)) || hasMfaEnrolled;
  return {
    actorRole: actor.role,
    actorDepartmentCodes: scopes.map((s) => s.department.code),
    action,
    mfaSatisfied,
    hasMfaEnrolled,
    trustedDevice: Boolean(device?.isTrusted),
    networkInternal: network.internal,
    ip: network.ip,
    country: network.country,
    hourPht: manilaHour(),
    riskScore: 0,
  };
}

/**
 * Evaluate conditional access for an already-authenticated actor.
 * No active policies → ALLOW (identical to Phase 15 behaviour).
 * BLOCK/DENY_AND_ALERT: audit DENIED (+ incident for DENY_AND_ALERT), throw.
 * REQUIRE_STEP_UP: create EMAIL_OTP challenge, throw StepUpRequiredError.
 */
export async function evaluateAccess(actor: CurrentUser, action: string, entityId?: string | null): Promise<{ effect: string; policyCode: string | null }> {
  const policies = await loadActivePolicies();
  if (!policies.length) return { effect: "ALLOW", policyCode: null };
  const ctx = await buildContext(actor, action);
  const decision = evaluatePolicies(policies, ctx);
  if (decision.effect === "ALLOW") return { effect: decision.effect, policyCode: decision.policyCode };
  if (decision.effect === "REQUIRE_STEP_UP") {
    const challenge = await createStepUpChallenge(actor.id, { action, entityId, type: "EMAIL_OTP" }).catch(() => null);
    await writeAudit({
      actorId: actor.id, action: "security.policy.block", entityType: "ConditionalAccessPolicy", entityId: decision.policyId,
      actorRole: actor.role, outcome: "DENIED", after: { policyCode: decision.policyCode, reason: decision.reason, unsatisfied: decision.unsatisfied, challengeId: challenge?.id ?? null },
    }).catch(() => undefined);
    throw new StepUpRequiredError(challenge?.id ?? null, `Step-up verification required (${decision.policyCode ?? "conditional access"}): ${decision.unsatisfied.join(", ")}.`);
  }
  // BLOCK or DENY_AND_ALERT
  await writeAudit({
    actorId: actor.id, action: "security.policy.block", entityType: "ConditionalAccessPolicy", entityId: decision.policyId,
    actorRole: actor.role, outcome: "DENIED", after: { policyCode: decision.policyCode, reason: decision.reason, unsatisfied: decision.unsatisfied },
  }).catch(() => undefined);
  if (decision.effect === "DENY_AND_ALERT") {
    await createIncidentInternal({
      category: "UNAUTHORIZED_ACCESS",
      severity: "HIGH",
      description: `Conditional access ${decision.policyCode} denied ${action} for ${actor.role} (${decision.unsatisfied.join(", ")}).`,
      detectedBy: "system",
      openedById: actor.id,
      affectedUserId: actor.id,
    }).catch(() => undefined);
  }
  throw new ConditionalAccessBlockedError(decision.policyId, `Blocked by conditional access policy ${decision.policyCode ?? ""}: ${decision.unsatisfied.join(", ")}.`);
}

/** requireRole + zero-trust evaluation (spec §4). Use for new sensitive actions. */
export async function requireRoleWithContext(roles: Role[], action: string, entityId?: string | null): Promise<CurrentUser> {
  const actor = await requireRole(...roles);
  await evaluateAccess(actor, action, entityId ?? null);
  return actor;
}

export async function requireCurrentUser(): Promise<CurrentUser> {
  return requireUser();
}
