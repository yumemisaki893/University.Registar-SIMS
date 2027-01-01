"use server";

import { z } from "zod";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { withAudit } from "@/lib/audit/wrap";
import { toActionError, type ActionError } from "@/lib/auth/errors";
import { APPEARANCE_MANAGER_ROLES, HEX_COLOR, type AppearanceSettings } from "@/lib/appearance/access";

export type AppearanceResult<T> = { ok: true; data: T } | ActionError;

const colorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR, "Pick a color with the color wheel (hex64 required).")
  .transform((v) => v.toLowerCase())
  .nullable()
  .optional();

const appearanceSchema = z.object({
  logoText: z.string().trim().max(60).nullable().optional(),
  primaryColor: colorSchema,
  accentColor: colorSchema,
  sidebarColor: colorSchema,
  sidebarForegroundColor: colorSchema,
  headerColor: colorSchema,
  headerForegroundColor: colorSchema,
});

const BG_MAX_BYTES = 3 * 1024 * 1024;
const BG_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

function coded(message: string, status = 422): ActionError {
  return { ok: false, error: { code: status === 409 ? "CONFLICT" : "VALIDATION_ERROR", status, message } };
}

async function saveSettings(
  data: { loginBackgroundUrl?: string | null; appBackgroundUrl?: string | null; sidebarBackgroundUrl?: string | null; headerBackgroundUrl?: string | null; primaryColor?: string | null; accentColor?: string | null; logoUrl?: string | null; logoText?: string | null; brandFontUrl?: string | null; brandFontName?: string | null; sidebarColor?: string | null; sidebarForegroundColor?: string | null; headerColor?: string | null; headerForegroundColor?: string | null },
): Promise<AppearanceSettings> {
  const row = await withAudit(
    { action: "appearance.update", entityType: "SystemSettings", roles: [...APPEARANCE_MANAGER_ROLES] },
    async (tx, actor) => {
      const updated = await tx.systemSettings.upsert({
        where: { id: "singleton" },
        update: { ...data, updatedById: actor.id },
        create: { id: "singleton", ...data, updatedById: actor.id },
      });
      return { entityId: "singleton", value: updated };
    },
  );
  return {
    loginBackgroundUrl: row.loginBackgroundUrl,
    appBackgroundUrl: row.appBackgroundUrl,
    sidebarBackgroundUrl: row.sidebarBackgroundUrl,
    headerBackgroundUrl: row.headerBackgroundUrl,
    primaryColor: row.primaryColor,
    accentColor: row.accentColor,
    logoUrl: row.logoUrl,
    logoText: row.logoText,
    brandFontUrl: row.brandFontUrl,
    brandFontName: row.brandFontName,
    sidebarColor: row.sidebarColor,
    sidebarForegroundColor: row.sidebarForegroundColor,
    headerColor: row.headerColor,
    headerForegroundColor: row.headerForegroundColor,
  };
}

/** Save theme colors picked with the color wheel (ICT only). */
export async function updateAppearance(input: unknown): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const data = appearanceSchema.parse(input);
    const settings = await saveSettings({
      ...(data.logoText !== undefined ? { logoText: data.logoText?.trim() ? data.logoText.trim() : null } : {}),
      ...(data.primaryColor !== undefined ? { primaryColor: data.primaryColor } : {}),
      ...(data.accentColor !== undefined ? { accentColor: data.accentColor } : {}),
      ...(data.sidebarColor !== undefined ? { sidebarColor: data.sidebarColor } : {}),
      ...(data.sidebarForegroundColor !== undefined ? { sidebarForegroundColor: data.sidebarForegroundColor } : {}),
      ...(data.headerColor !== undefined ? { headerColor: data.headerColor } : {}),
      ...(data.headerForegroundColor !== undefined ? { headerForegroundColor: data.headerForegroundColor } : {}),
    });
    return { ok: true, data: settings };
  } catch (err) {
    if (err instanceof z.ZodError) return coded(err.issues[0]?.message ?? "Invalid input.");
    return toActionError(err);
  }
}

export type BackgroundKind = "login" | "app" | "sidebar" | "header";

const BACKGROUND_FIELDS: Record<BackgroundKind, "loginBackgroundUrl" | "appBackgroundUrl" | "sidebarBackgroundUrl" | "headerBackgroundUrl"> = {
  login: "loginBackgroundUrl",
  app: "appBackgroundUrl",
  sidebar: "sidebarBackgroundUrl",
  header: "headerBackgroundUrl",
};

/** Upload a background image — "login" (before sign-in) or "app" (after sign-in). ICT only. */
export async function uploadBackground(kind: BackgroundKind, file: File): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    if (!(BG_MIME as readonly string[]).includes(file.type)) return coded("Background must be JPEG, PNG, or WebP.");
    if (file.size > BG_MAX_BYTES) return coded("Background image must be at most 3 MB.");

    const field = BACKGROUND_FIELDS[kind];
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { loginBackgroundUrl: true, appBackgroundUrl: true, sidebarBackgroundUrl: true, headerBackgroundUrl: true } });
    let storedUrl: string;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const blob = await put(`appearance/${kind}-bg-${Date.now()}.${ext}`, file, { access: "public", contentType: file.type });
      storedUrl = blob.url;
    } else {
      // No Blob token configured (local template default): store inline as a data URL.
      const buf = Buffer.from(await file.arrayBuffer());
      storedUrl = `data:${file.type};base64,${buf.toString("base64")}`;
    }
    const settings = await saveSettings({ [field]: storedUrl });
    const prevUrl = before?.[field];
    if (prevUrl && prevUrl !== storedUrl && prevUrl.startsWith("http")) {
      await del(prevUrl).catch(() => undefined);
    }
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

/** Remove a background image by kind (ICT only). */
export async function removeBackground(kind: BackgroundKind): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const field = BACKGROUND_FIELDS[kind];
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { loginBackgroundUrl: true, appBackgroundUrl: true, sidebarBackgroundUrl: true, headerBackgroundUrl: true } });
    const settings = await saveSettings({ [field]: null });
    const prevUrl = before?.[field];
    if (prevUrl?.startsWith("http")) await del(prevUrl).catch(() => undefined);
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Upload the brand logo shown at the top-left of the sidebar (ICT only). */
export async function uploadLogo(file: File): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    if (!(BG_MIME as readonly string[]).includes(file.type)) return coded("Logo must be JPEG, PNG, or WebP.");
    if (file.size > LOGO_MAX_BYTES) return coded("Logo must be at most 2 MB.");
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { logoUrl: true } });
    let storedUrl: string;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const blob = await put(`appearance/logo-${Date.now()}.${ext}`, file, { access: "public", contentType: file.type });
      storedUrl = blob.url;
    } else {
      const buf = Buffer.from(await file.arrayBuffer());
      storedUrl = `data:${file.type};base64,${buf.toString("base64")}`;
    }
    const settings = await saveSettings({ logoUrl: storedUrl });
    if (before?.logoUrl && before.logoUrl !== storedUrl && before.logoUrl.startsWith("http")) {
      await del(before.logoUrl).catch(() => undefined);
    }
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

/** Remove the custom logo, restoring the built-in icon + wordmark (ICT only). */
export async function removeLogo(): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { logoUrl: true } });
    const settings = await saveSettings({ logoUrl: null });
    if (before?.logoUrl?.startsWith("http")) await del(before.logoUrl).catch(() => undefined);
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

const FONT_MAX_BYTES = 2 * 1024 * 1024;
const FONT_MIME = ["font/woff2", "font/woff", "application/x-font-ttf", "font/ttf", "application/x-font-otf", "font/otf"] as const;

function fontFamilyFromFile(file: File): string {
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9' -]+/g, "-").replace(/^-+|-+$/g, "");
  return (base || "BrandFont").slice(0, 50);
}

/** Upload a brand font applied to the sidebar wordmark (ICT only). */
export async function uploadBrandFont(file: File): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const extOk = /\.(woff2|woff|ttf|otf)$/i.test(file.name);
    if (!(FONT_MIME as readonly string[]).includes(file.type) && !extOk) return coded("Font must be WOFF2, WOFF, TTF, or OTF.");
    if (file.size > FONT_MAX_BYTES) return coded("Font file must be at most 2 MB.");
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { brandFontUrl: true } });
    const family = fontFamilyFromFile(file);
    let storedUrl: string;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "woff2";
      const blob = await put(`appearance/font-${Date.now()}.${ext}`, file, { access: "public", contentType: file.type || "font/woff2" });
      storedUrl = blob.url;
    } else {
      const buf = Buffer.from(await file.arrayBuffer());
      storedUrl = `data:${file.type || "font/woff2"};base64,${buf.toString("base64")}`;
    }
    const settings = await saveSettings({ brandFontUrl: storedUrl, brandFontName: family });
    if (before?.brandFontUrl && before.brandFontUrl !== storedUrl && before.brandFontUrl.startsWith("http")) {
      await del(before.brandFontUrl).catch(() => undefined);
    }
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

/** Remove the custom brand font, restoring the built-in font (ICT only). */
export async function removeBrandFont(): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { brandFontUrl: true } });
    const settings = await saveSettings({ brandFontUrl: null, brandFontName: null });
    if (before?.brandFontUrl?.startsWith("http")) await del(before.brandFontUrl).catch(() => undefined);
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}

/** Reset all appearance settings to the built-in theme (ICT only). */
export async function resetAppearance(): Promise<AppearanceResult<AppearanceSettings>> {
  try {
    const before = await prisma.systemSettings.findUnique({ where: { id: "singleton" }, select: { loginBackgroundUrl: true, appBackgroundUrl: true, sidebarBackgroundUrl: true, headerBackgroundUrl: true, logoUrl: true, brandFontUrl: true } });
    const settings = await saveSettings({ loginBackgroundUrl: null, appBackgroundUrl: null, sidebarBackgroundUrl: null, headerBackgroundUrl: null, primaryColor: null, accentColor: null, logoUrl: null, logoText: null, brandFontUrl: null, brandFontName: null, sidebarColor: null, sidebarForegroundColor: null, headerColor: null, headerForegroundColor: null });
    if (before?.loginBackgroundUrl?.startsWith("http")) await del(before.loginBackgroundUrl).catch(() => undefined);
    if (before?.appBackgroundUrl?.startsWith("http")) await del(before.appBackgroundUrl).catch(() => undefined);
    if (before?.sidebarBackgroundUrl?.startsWith("http")) await del(before.sidebarBackgroundUrl).catch(() => undefined);
    if (before?.headerBackgroundUrl?.startsWith("http")) await del(before.headerBackgroundUrl).catch(() => undefined);
    if (before?.logoUrl?.startsWith("http")) await del(before.logoUrl).catch(() => undefined);
    if (before?.brandFontUrl?.startsWith("http")) await del(before.brandFontUrl).catch(() => undefined);
    return { ok: true, data: settings };
  } catch (err) {
    return toActionError(err);
  }
}
