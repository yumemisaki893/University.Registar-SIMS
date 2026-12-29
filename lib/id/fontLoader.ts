/**
 * Bundled-font loading for the compositor.
 * Fonts are expected in `public/fonts/` (Inter, Roboto, Oswald — add woff2 files
 * there and they will be picked up; see PHASE4_ID.md manual steps). If a font file
 * is missing, `document.fonts.load` simply rejects/empties and we fall back.
 */
export const BUNDLED_FONTS = [
  { family: "Inter", weight: "400 700", src: "/fonts/inter-var.woff2" },
  { family: "Roboto", weight: "400 700", src: "/fonts/roboto-var.woff2" },
  { family: "Oswald", weight: "400 600", src: "/fonts/oswald-var.woff2" },
] as const;

export const FALLBACK_FONT_FAMILIES = ["Inter", "Roboto", "Oswald"] as const;

let fontsReadyPromise: Promise<void> | null = null;

/** Resolves once bundled fonts are loaded (or definitively unavailable). Never rejects. */
export function awaitFontsReady(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  fontsReadyPromise ??= (async () => {
    const loads: Promise<unknown>[] = [];
    for (const f of BUNDLED_FONTS) {
      try {
        const face = new FontFace(f.family, `url(${f.src})`, { weight: f.weight });
        await face.load();
        document.fonts.add(face);
      } catch {
        // Missing font file (manual step) — fall through to document.fonts.load below.
      }
      loads.push(document.fonts.load(`600 32px ${f.family}`).catch(() => []));
      loads.push(document.fonts.load(`400 32px ${f.family}`).catch(() => []));
    }
    try {
      await Promise.allSettled(loads);
      await document.fonts.ready;
    } catch {
      /* fonts are best-effort */
    }
  })();
  return fontsReadyPromise;
}

/** True if the family is usable in canvas right now. */
export function isFontAvailable(family: string): boolean {
  if (typeof document === "undefined") return false;
  try {
    return document.fonts.check(`16px "${family}"`);
  } catch {
    return false;
  }
}
