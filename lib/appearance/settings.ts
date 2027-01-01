import "server-only";
import { prisma } from "@/lib/prisma";
import { DEFAULT_APPEARANCE, HEX_COLOR, type AppearanceSettings } from "@/lib/appearance/access";

/** Reads the singleton appearance settings; falls back to defaults when unset/unavailable. */
export async function getAppearanceSettings(): Promise<AppearanceSettings> {
  try {
    const row = await prisma.systemSettings.findUnique({ where: { id: "singleton" } });
    if (!row) return DEFAULT_APPEARANCE;
    const hex = (v: string | null) => (v && HEX_COLOR.test(v) ? v.toLowerCase() : null);
    return {
      loginBackgroundUrl: row.loginBackgroundUrl,
      appBackgroundUrl: row.appBackgroundUrl,
      sidebarBackgroundUrl: row.sidebarBackgroundUrl,
      headerBackgroundUrl: row.headerBackgroundUrl,
      primaryColor: hex(row.primaryColor),
      accentColor: hex(row.accentColor),
      logoUrl: row.logoUrl,
      logoText: row.logoText?.trim() ? row.logoText : null,
      brandFontUrl: row.brandFontUrl,
      brandFontName: row.brandFontName?.trim() ? row.brandFontName : null,
      sidebarColor: hex(row.sidebarColor),
      sidebarForegroundColor: hex(row.sidebarForegroundColor),
      headerColor: hex(row.headerColor),
      headerForegroundColor: hex(row.headerForegroundColor),
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** CSS custom properties overriding the default theme tokens when ICT has picked colors. */
export function appearanceCssVars(settings: AppearanceSettings): React.CSSProperties | undefined {
  const vars: Record<string, string> = {};
  if (settings.primaryColor) {
    vars["--primary"] = settings.primaryColor;
    vars["--sidebar-primary"] = settings.primaryColor;
    vars["--ring"] = settings.primaryColor;
    vars["--sidebar-ring"] = settings.primaryColor;
  }
  if (settings.accentColor) {
    vars["--accent"] = settings.accentColor;
    vars["--sidebar-accent"] = settings.accentColor;
  }
  if (settings.sidebarColor) {
    vars["--sidebar"] = settings.sidebarColor;
  }
  if (settings.sidebarForegroundColor) {
    vars["--sidebar-foreground"] = settings.sidebarForegroundColor;
    vars["--sidebar-accent-foreground"] = settings.sidebarForegroundColor;
  }
  return Object.keys(vars).length ? (vars as React.CSSProperties) : undefined;
}

/** CSS `format()` hint for a stored brand font (Blob URL extension or data-URL mime). */
export function brandFontFormat(settings: AppearanceSettings): string {
  const url = settings.brandFontUrl ?? "";
  if (url.startsWith("data:")) {
    const mime = url.slice(5, url.indexOf(";"));
    if (mime.includes("woff2")) return "woff2";
    if (mime.includes("woff")) return "woff";
    if (mime.includes("opentype")) return "opentype";
    return "truetype";
  }
  if (url.endsWith(".woff2")) return "woff2";
  if (url.endsWith(".woff")) return "woff";
  if (url.endsWith(".otf")) return "opentype";
  return "truetype";
}
