import { prisma } from "@/lib/prisma";
import { ipInCidr } from "@/lib/security/network";

export type PolicyContext = {
  actorRole: string;
  actorDepartmentCodes?: string[];
  action: string;
  mfaSatisfied: boolean;
  hasMfaEnrolled: boolean;
  trustedDevice: boolean;
  networkInternal: boolean;
  ip: string | null;
  country: string | null;
  hourPht: number;
  riskScore?: number;
};

export type PolicyDecision = {
  effect: "ALLOW" | "BLOCK" | "REQUIRE_STEP_UP" | "DENY_AND_ALERT";
  policyId: string | null;
  policyCode: string | null;
  reason: string;
  unsatisfied: string[];
};

type PolicyRow = {
  id: string; code: string; priority: number; effect: string;
  appliesToRolesJson: unknown; appliesToDepartmentsJson: unknown; appliesToActionsJson: unknown;
  conditionJson: unknown;
};

function includesOrNull(list: unknown, value: string): boolean {
  if (list === null || list === undefined) return true;
  const arr = list as string[];
  return Array.isArray(arr) && arr.includes(value);
}

/**
 * Pure-ish policy evaluation (spec §4): active policies ordered by priority asc;
 * first policy whose appliesTo* matches wins. Unsatisfied requirements escalate:
 * ALLOW→REQUIRE_STEP_UP, others keep their effect.
 */
export function evaluatePolicies(policies: PolicyRow[], ctx: PolicyContext): PolicyDecision {
  const sorted = [...policies].sort((a, b) => a.priority - b.priority);
  for (const p of sorted) {
    if (!includesOrNull(p.appliesToRolesJson, ctx.actorRole)) continue;
    if (p.appliesToDepartmentsJson && Array.isArray(p.appliesToDepartmentsJson) && (p.appliesToDepartmentsJson as string[]).length) {
      const depts = ctx.actorDepartmentCodes ?? [];
      if (!depts.some((d) => (p.appliesToDepartmentsJson as string[]).includes(d))) continue;
    }
    if (!includesOrNull(p.appliesToActionsJson, ctx.action)) continue;
    const cond = ((p.conditionJson as { requires?: Record<string, unknown> } | null)?.requires ?? {}) as Record<string, unknown>;
    const unsatisfied: string[] = [];
    if (cond.mfa === true && !ctx.mfaSatisfied) unsatisfied.push(ctx.hasMfaEnrolled ? "mfa_not_verified" : "mfa_not_enrolled");
    if (cond.trustedDevice === true && !ctx.trustedDevice) unsatisfied.push("trusted_device_required");
    if (cond.network === "internal" && !ctx.networkInternal) unsatisfied.push("internal_network_required");
    if (Array.isArray(cond.countryAllowList) && cond.countryAllowList.length && (!ctx.country || !(cond.countryAllowList as string[]).includes(ctx.country))) unsatisfied.push("country_not_allowed");
    if (Array.isArray(cond.ipAllowListCidrs) && cond.ipAllowListCidrs.length && !(cond.ipAllowListCidrs as string[]).some((c) => ipInCidr(ctx.ip, c))) unsatisfied.push("ip_not_allowed");
    if (Array.isArray(cond.timeOfDayRange) && cond.timeOfDayRange.length === 2) {
      const [from, to] = cond.timeOfDayRange as [number, number];
      if (!(ctx.hourPht >= from && ctx.hourPht <= to)) unsatisfied.push("outside_allowed_hours");
    }
    if (typeof cond.riskScoreMax === "number" && (ctx.riskScore ?? 0) > cond.riskScoreMax) unsatisfied.push("risk_score_too_high");

    if (!unsatisfied.length) {
      return { effect: "ALLOW", policyId: p.id, policyCode: p.code, reason: `Policy ${p.code} satisfied.`, unsatisfied };
    }
    const effect = p.effect === "ALLOW" ? "REQUIRE_STEP_UP" : p.effect;
    return {
      effect: effect as PolicyDecision["effect"],
      policyId: p.id,
      policyCode: p.code,
      reason: `Policy ${p.code} requirements unsatisfied: ${unsatisfied.join(", ")}.`,
      unsatisfied,
    };
  }
  return { effect: "ALLOW", policyId: null, policyCode: null, reason: "No matching conditional access policy.", unsatisfied: [] };
}

export async function loadActivePolicies(): Promise<PolicyRow[]> {
  return prisma.conditionalAccessPolicy.findMany({
    where: { isActive: true },
    orderBy: { priority: "asc" },
    select: { id: true, code: true, priority: true, effect: true, appliesToRolesJson: true, appliesToDepartmentsJson: true, appliesToActionsJson: true, conditionJson: true },
  }).catch(() => []);
}
