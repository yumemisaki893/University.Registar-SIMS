import { z } from "zod";

/** Canonical username rules, shared by sign-in, account creation, and the profile manager. */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,29}$/;

const RESERVED = new Set(["support", "help", "root", "system", "api", "null", "undefined", "login", "profile", "dashboard"]);

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, "").toLowerCase();
}

export function isReservedUsername(username: string): boolean {
  return RESERVED.has(username);
}

export const usernameSchema = z
  .string()
  .trim()
  .transform((v) => normalizeUsername(v))
  .refine((v) => USERNAME_PATTERN.test(v), {
    message: `Username must be ${USERNAME_MIN}–${USERNAME_MAX} characters: lowercase letters, digits, dots, underscores, or hyphens, starting with a letter or digit.`,
  })
  .refine((v) => !isReservedUsername(v), { message: "That username is reserved." });

export const optionalUsernameSchema = z
  .union([z.literal(""), z.null(), z.undefined()])
  .transform(() => undefined)
  .or(usernameSchema)
  .optional();
