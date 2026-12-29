import "server-only";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { ForbiddenError, UnauthorizedError } from "@/lib/auth/errors";
import type { Role } from "@/generated/prisma/client";

export { UnauthorizedError, ForbiddenError };

/** Throws UnauthorizedError when there is no signed-in user. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Throws UnauthorizedError if signed out, ForbiddenError if the role is not allowed. */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) {
    throw new ForbiddenError(`This action requires one of: ${roles.join(", ")}.`);
  }
  return user;
}

/**
 * Higher-order Server Action wrapper:
 * validates role server-side, then injects the actor into the handler.
 * Usage: `export const doThing = withRole(["ADMIN"], async (actor) => { ... })`
 */
export function withRole<TArgs extends unknown[], TValue>(
  roles: Role[],
  handler: (actor: CurrentUser, ...args: TArgs) => Promise<TValue>,
) {
  return async (...args: TArgs): Promise<TValue> => {
    const actor = await requireRole(...roles);
    return handler(actor, ...args);
  };
}
