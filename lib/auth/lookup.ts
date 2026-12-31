import { prisma } from "@/lib/prisma";

/** Legacy bare-username → email mapping (demo accounts, e.g. "admin" → "admin@registrar.local"). */
export function normalizeLoginEmail(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (!v) return v;
  if (v.includes("@")) return v;
  const domain = (process.env.AUTH_DEFAULT_EMAIL_DOMAIN ?? "registrar.local").trim().replace(/^@/, "");
  return `${v}@${domain}`;
}

/**
 * Resolves a sign-in identifier to a user, in order:
 * 1. exact `username` column match (identifier without "@", or "@handle")
 * 2. `email` column match (full email, or legacy `${name}@${AUTH_DEFAULT_EMAIL_DOMAIN}`)
 */
export async function findUserByLoginIdentifier(identifier: string) {
  const v = identifier.trim().toLowerCase();
  if (!v) return null;
  const isHandle = v.startsWith("@") || !v.includes("@");
  const bare = v.replace(/^@/, "");
  if (isHandle) {
    const byUsername = await prisma.user.findUnique({ where: { username: bare } });
    if (byUsername) return byUsername;
  }
  return prisma.user.findUnique({ where: { email: normalizeLoginEmail(bare) } });
}
