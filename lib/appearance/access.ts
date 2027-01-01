import type { Role } from "@/generated/prisma/client";

/** Appearance (login background + theme colors) is managed only by ICT staff. */
export const APPEARANCE_MANAGER_ROLES: readonly Role[] = ["ICT_ADMIN", "ICT_SENIOR", "SENIOR_ADMIN"] as const;

export function canManageAppearance(role: Role): boolean {
  return APPEARANCE_MANAGER_ROLES.includes(role);
}

export type AppearanceSettings = {
  loginBackgroundUrl: string | null;
  /** After-login app background — deliberately separate from the login background. */
  appBackgroundUrl: string | null;
  sidebarBackgroundUrl: string | null;
  headerBackgroundUrl: string | null;
  primaryColor: string | null;
  accentColor: string | null;
  logoUrl: string | null;
  logoText: string | null;
  brandFontUrl: string | null;
  brandFontName: string | null;
  sidebarColor: string | null;
  sidebarForegroundColor: string | null;
  headerColor: string | null;
  headerForegroundColor: string | null;
};

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  loginBackgroundUrl: null,
  appBackgroundUrl: null,
  sidebarBackgroundUrl: null,
  headerBackgroundUrl: null,
  primaryColor: null,
  accentColor: null,
  logoUrl: null,
  logoText: null,
  brandFontUrl: null,
  brandFontName: null,
  sidebarColor: null,
  sidebarForegroundColor: null,
  headerColor: null,
  headerForegroundColor: null,
};

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
