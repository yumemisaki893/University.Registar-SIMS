import "server-only";
import { io } from "next/cache";
import { auth } from "@/lib/auth";
import type { Role } from "@/generated/prisma/client";

export type CurrentUser = {
  id: string;
  userId: string;
  email: string | null;
  username: string | null;
  name: string | null;
  image: string | null;
  role: Role;
};

/** Thin wrapper over Auth.js `auth()` — the only place server code reads the session. */
export async function getServerSession() {
  return auth();
}

/** Returns the enriched session user (id + role from the JWT), or null when signed out. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  await io();
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;
  return {
    id: user.id,
    userId: user.id,
    email: user.email ?? null,
    username: user.username ?? null,
    name: user.name ?? null,
    image: user.image ?? null,
    role: user.role ?? "STUDENT",
  };
}
