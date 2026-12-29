import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import type { Role } from "@/generated/prisma/client";

/** Accept a full email or a bare username (demo accounts, e.g. "admin" → "admin@registrar.local"). */
export function normalizeLoginEmail(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (!v) return v;
  if (v.includes("@")) return v;
  const domain = (process.env.AUTH_DEFAULT_EMAIL_DOMAIN ?? "registrar.local").trim().replace(/^@/, "");
  return `${v}@${domain}`;
}

const credentialsSchema = z.object({
  email: z.string().trim().min(1).transform(normalizeLoginEmail).refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: "Enter a valid email or username." }),
  password: z.string().optional(),
  ssoToken: z.string().optional(),
}).refine((v) => Boolean(v.password || v.ssoToken), { message: "password or ssoToken required" });

/**
 * Auth.js v5 — JWT sessions, credentials provider backed by the Prisma `User` table.
 * Role + user id are baked into the JWT at sign-in and surfaced on the session.
 * (This module is server-only; `proxy.ts` intentionally does NOT import it — it must
 * stay edge-light and only decodes the session JWT via `next-auth/jwt`.)
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 }, // 8h
  pages: { signIn: "/login" },
  cookies: {
    sessionToken: {
      // Auth.js defaults already do this; spelled out per spec.
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-authjs.session-token"
          : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password, ssoToken } = parsed.data;

        let user: { id: string; email: string; name: string | null; role: Role; passwordHash: string | null; isActive?: boolean; tokenVersion?: number; passwordResetTokenHash?: string | null; passwordResetExpiresAt?: Date | null } | null = null;
        try {
          user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
        } catch {
          return null; // DB unreachable — fail closed.
        }
        if (!user) {
          await writeAudit({ actorId: null, action: "auth.login.failed", entityType: "User", entityId: null, actorRole: null, outcome: "FAILURE", contextJson: { email: email.toLowerCase(), reason: "unknown_user" } }).catch(() => undefined);
          return null;
        }
        if (user.isActive === false) return null; // Phase 15: deactivated accounts cannot sign in
        // Phase 16: one-time SSO token (OIDC/SAML bridge set by /api/auth/idp callbacks).
        if (ssoToken) {
          const { createHash } = await import("node:crypto");
          const hash = createHash("sha256").update(ssoToken).digest("hex");
          if (!user.passwordResetTokenHash || user.passwordResetTokenHash !== hash || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
            await writeAudit({ actorId: user.id, action: "auth.login.failed", entityType: "User", entityId: user.id, actorRole: user.role, outcome: "FAILURE", contextJson: { reason: "sso_token_invalid" } }).catch(() => undefined);
            return null;
          }
          await prisma.user.update({ where: { id: user.id }, data: { passwordResetTokenHash: null, passwordResetExpiresAt: null } }).catch(() => undefined);
          await writeAudit({ actorId: user.id, action: "auth.idp.signin", entityType: "User", entityId: user.id, actorRole: user.role, outcome: "SUCCESS" }).catch(() => undefined);
          return { id: user.id, email: user.email, name: user.name, role: user.role };
        }
        if (!user.passwordHash || !password) return null;
        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) {
          await writeAudit({ actorId: user.id, action: "auth.login.failed", entityType: "User", entityId: user.id, actorRole: user.role, outcome: "FAILURE", contextJson: { reason: "bad_password" } }).catch(() => undefined);
          return null;
        }
        await writeAudit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, actorRole: user.role, outcome: "SUCCESS" }).catch(() => undefined);
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role ?? "STUDENT";
        // Phase 15: tokenVersion for force-logout. Best-effort DB read.
        try {
          const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { tokenVersion: true } });
          token.tv = dbUser?.tokenVersion ?? 0;
        } catch { token.tv = 0; }
      } else if (token.sub) {
        // Phase 15: invalidate sessions after force-logout / deactivation.
        try {
          const dbUser = await prisma.user.findUnique({ where: { id: token.sub as string }, select: { tokenVersion: true, isActive: true } });
          if (!dbUser || dbUser.isActive === false || dbUser.tokenVersion !== (token.tv ?? 0)) {
            token.sub = undefined;
            token.role = undefined;
          }
        } catch { /* DB unreachable: keep token (fail-open on refresh only; authorize fails closed) */ }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.role = (token.role as Role) ?? "STUDENT";
      }
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      try {
        await writeAudit({
          actorId: user.id ?? null,
          action: "auth.login",
          entityType: "User",
          entityId: user.id ?? null,
        });
      } catch {
        // Best-effort: never break sign-in on audit failure.
      }
    },
  },
});

// Re-exports for Phase 0 call sites; canonical implementations live in lib/auth/*.
export { getCurrentUser } from "@/lib/auth/session";
export { requireRole } from "@/lib/auth/guards";
