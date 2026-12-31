import { z } from "zod";
import { optionalUsernameSchema } from "@/lib/auth/username";

export const SOCIAL_PLATFORMS = [
  "Facebook",
  "Instagram",
  "X (Twitter)",
  "LinkedIn",
  "YouTube",
  "TikTok",
  "Website",
  "Other",
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type ContactNumber = { label: string; number: string };
export type SecondaryEmail = { label: string; email: string };
export type SocialAccount = { platform: string; url: string };

const labelSchema = z.string().trim().max(30).default("");

export const contactNumberSchema = z.object({
  label: labelSchema,
  number: z
    .string()
    .trim()
    .min(7, "Enter a valid contact number.")
    .max(20)
    .regex(/^[+0-9][0-9\s\-()]*$/, "Contact number may contain digits, +, spaces, dashes, and parentheses."),
});

export const secondaryEmailSchema = z.object({
  label: labelSchema,
  email: z.email("Enter a valid email address."),
});

const socialUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((v) => {
    if (v.startsWith("@") || !v.includes("://")) return /^@?[A-Za-z0-9._-]+$/.test(v); // handle, e.g. @juan.delacruz
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a URL starting with https:// or a handle like @username.");

export const socialAccountSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  url: socialUrlSchema,
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  username: optionalUsernameSchema,
  contactNumbers: z.array(contactNumberSchema).max(5, "At most 5 contact numbers."),
  secondaryEmails: z.array(secondaryEmailSchema).max(5, "At most 5 additional email addresses."),
  socialAccounts: z.array(socialAccountSchema).max(10, "At most 10 social accounts."),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

/** Lenient parsers for stored JSON columns — bad legacy data degrades to []. */
export function parseContactNumbers(value: unknown): ContactNumber[] {
  const parsed = z.array(contactNumberSchema).max(5).safeParse(value);
  return parsed.success ? parsed.data : [];
}
export function parseSecondaryEmails(value: unknown): SecondaryEmail[] {
  const parsed = z.array(secondaryEmailSchema).max(5).safeParse(value);
  return parsed.success ? parsed.data : [];
}
export function parseSocialAccounts(value: unknown): SocialAccount[] {
  const parsed = z.array(socialAccountSchema).max(10).safeParse(value);
  return parsed.success ? parsed.data : [];
}

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIME = ["image/jpeg", "image/png"] as const;
