import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/errors";
import type { Role } from "@/generated/prisma/client";

export const CAMPUS_COOKIE = "active-campus-id";

/** Allowed campus ids for a user: ADMIN with empty scope = all; others = their list (or MAIN default). */
export function campusScopeFor(role: Role, campusScopeJson: unknown): string[] | null {
  const list = Array.isArray(campusScopeJson) ? (campusScopeJson as unknown[]).filter((x): x is string => typeof x === "string") : [];
  if (role === "ADMIN" && list.length === 0) return null; // null = unrestricted
  return list;
}

export async function getActiveCampus(): Promise<string | null> {
  const store = await cookies();
  return store.get(CAMPUS_COOKIE)?.value ?? null;
}

export async function setActiveCampus(campusId: string): Promise<void> {
  const store = await cookies();
  store.set(CAMPUS_COOKIE, campusId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

/** Resolve actor's allowed campuses (DB-backed scope, falls back to MAIN for legacy users). */
export async function allowedCampusIds(): Promise<string[] | null> {
  const user = await getCurrentUser();
  if (!user) return [];
  if (user.role === "ADMIN") return null;
  if (user.role === "STUDENT" || user.role === "PARENT" || user.role === "FACULTY") {
    // Students/parents/faculty are implicitly scoped to their own campus via record checks;
    // list filtering uses their record's campus where applicable.
    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { campusScopeJson: true } });
    const scope = campusScopeFor(user.role, dbUser?.campusScopeJson);
    if (scope && scope.length > 0) return scope;
    return null;
  }
  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { campusScopeJson: true } });
  return campusScopeFor(user.role, dbUser?.campusScopeJson);
}

/**
 * Cross-campus guard. `entityCampusId` null = unassigned (treated as MAIN/no restriction
 * for legacy rows). Throws ForbiddenError when the actor's scope excludes the campus.
 */
export async function assertCampusAccess(actorRole: Role, entityCampusId: string | null | undefined): Promise<void> {
  if (!entityCampusId) return;
  const allowed = await allowedCampusIds();
  if (allowed === null) return; // unrestricted (Admin)
  if (allowed.length === 0) {
    // Phase 12: unscoped staff (incl. new campus-service roles before seeding)
    // default to the main campus instead of being locked out entirely.
    const main = await prisma.institutionCampus.findFirst({ where: { isMain: true }, select: { id: true } }).catch(() => null);
    if (main && main.id === entityCampusId) return;
    if (!main) return;
    throw new ForbiddenError("This record belongs to another campus.");
  }
  if (!allowed.includes(entityCampusId)) {
    throw new ForbiddenError("This record belongs to another campus.");
  }
  void actorRole;
}

/** Prisma where fragment for campus-filtered lists (null when unrestricted/no filter needed). */
export async function campusWhereFilter(field = "campusId"): Promise<Record<string, unknown>> {
  const allowed = await allowedCampusIds();
  const active = await getActiveCampus();
  if (allowed === null) {
    return active ? { [field]: active } : {};
  }
  if (allowed.length === 0) {
    // Legacy/unscoped staff default to the main campus rather than seeing nothing.
    const main = await prisma.institutionCampus.findFirst({ where: { isMain: true }, select: { id: true } }).catch(() => null);
    return main ? { [field]: main.id } : {};
  }
  const target = active && allowed.includes(active) ? active : allowed[0]!;
  return { [field]: target };
}
