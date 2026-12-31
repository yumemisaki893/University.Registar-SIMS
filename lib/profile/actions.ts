"use server";

import { z } from "zod";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { toActionError, type ActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { normalizeUsername, usernameSchema } from "@/lib/auth/username";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME,
  parseContactNumbers,
  parseSecondaryEmails,
  parseSocialAccounts,
  profileUpdateSchema,
  type ContactNumber,
  type SecondaryEmail,
  type SocialAccount,
} from "@/lib/profile/schema";
import { Prisma, type Role } from "@/generated/prisma/client";

export type ProfileDto = {
  name: string | null;
  username: string | null;
  email: string;
  image: string | null;
  contactNumbers: ContactNumber[];
  secondaryEmails: SecondaryEmail[];
  socialAccounts: SocialAccount[];
};

export type ProfileResult<T> = { ok: true; data: T } | ActionError;

function coded(message: string, status = 409): ActionError {
  return { ok: false, error: { code: status === 409 ? "CONFLICT" : "VALIDATION_ERROR", status, message } };
}

const profileSelect = {
  name: true,
  username: true,
  email: true,
  image: true,
  contactNumbersJson: true,
  secondaryEmailsJson: true,
  socialAccountsJson: true,
} satisfies Prisma.UserSelect;

type ProfileRow = Prisma.UserGetPayload<{ select: typeof profileSelect }>;

function toDto(row: ProfileRow): ProfileDto {
  return {
    name: row.name,
    username: row.username,
    email: row.email,
    image: row.image,
    contactNumbers: parseContactNumbers(row.contactNumbersJson),
    secondaryEmails: parseSecondaryEmails(row.secondaryEmailsJson),
    socialAccounts: parseSocialAccounts(row.socialAccountsJson),
  };
}

async function audit(action: "profile.update" | "profile.photo.update" | "profile.photo.remove", actorId: string, actorRole: Role, userId: string) {
  try {
    await writeAudit({ actorId, action, entityType: "User", entityId: userId, actorRole });
  } catch {
    // Audit must never block a self-service profile change.
  }
}

/** Update display name, username, contact numbers, additional emails, and social accounts. */
export async function updateProfile(input: unknown): Promise<ProfileResult<ProfileDto>> {
  try {
    const actor = await requireUser();
    const data = profileUpdateSchema.parse(input);

    const current = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, username: true } });
    if (!current) return coded("Account not found.", 404);

    const username = data.username ? normalizeUsername(data.username) : null;
    if (username && username !== current.username) {
      const clash = await prisma.user.findUnique({ where: { username }, select: { id: true } });
      if (clash && clash.id !== actor.id) return coded("That username is already taken.");
    }

    // Secondary emails: deduped, and never duplicating the primary login email.
    const seen = new Set<string>([current.email.toLowerCase()]);
    const secondaryEmails = data.secondaryEmails.filter((e) => {
      const key = e.email.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const updated = await prisma.user.update({
      where: { id: actor.id },
      data: {
        name: data.name,
        username,
        contactNumbersJson: data.contactNumbers.length ? data.contactNumbers : Prisma.JsonNull,
        secondaryEmailsJson: secondaryEmails.length ? secondaryEmails : Prisma.JsonNull,
        socialAccountsJson: data.socialAccounts.length ? data.socialAccounts : Prisma.JsonNull,
      },
      select: profileSelect,
    });
    await audit("profile.update", actor.id, actor.role, actor.id);
    return { ok: true, data: toDto(updated) };
  } catch (err) {
    if (err instanceof z.ZodError) return coded(err.issues[0]?.message ?? "Invalid input.", 422);
    return toActionError(err);
  }
}

/** Live availability check for the username field (signed-in users only). */
export async function checkUsernameAvailability(raw: string): Promise<ProfileResult<{ available: boolean; username: string }>> {
  try {
    const actor = await requireUser();
    const parsed = usernameSchema.safeParse(raw);
    if (!parsed.success) return coded(parsed.error.issues[0]?.message ?? "Invalid username.", 422);
    const username = parsed.data;
    const clash = await prisma.user.findUnique({ where: { username }, select: { id: true } });
    return { ok: true, data: { available: !clash || clash.id === actor.id, username } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Upload a profile picture (JPEG/PNG, ≤2 MB) to Vercel Blob and set it as the account image. */
export async function uploadProfilePicture(file: File): Promise<ProfileResult<{ image: string }>> {
  try {
    const actor = await requireUser();
    if (!(AVATAR_MIME as readonly string[]).includes(file.type)) return coded("Profile picture must be JPEG or PNG.", 422);
    if (file.size > AVATAR_MAX_BYTES) return coded("Profile picture must be at most 2 MB.", 422);

    const before = await prisma.user.findUnique({ where: { id: actor.id }, select: { image: true } });
    if (!before) return coded("Account not found.", 404);

    const ext = file.type === "image/png" ? "png" : "jpg";
    const blob = await put(`users/${actor.id}/avatar-${Date.now()}.${ext}`, file, {
      access: "public",
      contentType: file.type,
    });
    const updated = await prisma.user.update({
      where: { id: actor.id },
      data: { image: blob.url },
      select: { image: true },
    });
    if (before.image && before.image !== blob.url) {
      await del(before.image).catch(() => undefined); // best-effort cleanup of the replaced picture
    }
    await audit("profile.photo.update", actor.id, actor.role, actor.id);
    return { ok: true, data: { image: updated.image ?? blob.url } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Remove the profile picture. */
export async function removeProfilePicture(): Promise<ProfileResult<{ image: string | null }>> {
  try {
    const actor = await requireUser();
    const before = await prisma.user.findUnique({ where: { id: actor.id }, select: { image: true } });
    await prisma.user.update({ where: { id: actor.id }, data: { image: null } });
    if (before?.image) await del(before.image).catch(() => undefined);
    await audit("profile.photo.remove", actor.id, actor.role, actor.id);
    return { ok: true, data: { image: null } };
  } catch (err) {
    return toActionError(err);
  }
}
