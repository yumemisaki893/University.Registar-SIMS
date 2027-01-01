"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Palette, RotateCcw, Trash2, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { removeBackground, removeBrandFont, removeLogo, resetAppearance, updateAppearance, uploadBackground, uploadBrandFont, uploadLogo, type BackgroundKind } from "@/lib/appearance/actions";
import { HEX_COLOR, type AppearanceSettings } from "@/lib/appearance/access";
import { toast } from "sonner";

const PRESETS = ["#262626", "#1e40af", "#1e3a5f", "#7f1d1d", "#14532d", "#581c87", "#0f766e", "#9a3412"];

function ColorWheel({
  label,
  value,
  fallback,
  onChange,
  hint,
}: {
  label: string;
  /** Current custom color, or null to use the built-in theme value. */
  value: string | null;
  /** Approximate built-in color shown by the wheel while unset. */
  fallback: string;
  onChange: (v: string | null) => void;
  hint: string;
}) {
  const shown = value && HEX_COLOR.test(value) ? value : fallback;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        {label}
        {value ? <Badge variant="outline">Custom</Badge> : <Badge variant="secondary">Built-in</Badge>}
        {value && (
          <button
            type="button"
            aria-label={`Reset ${label} to built-in`}
            onClick={() => onChange(null)}
            className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </p>
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label={`${label} color picker`}
          value={shown}
          onChange={(e) => onChange(e.target.value)}
          className="size-14 shrink-0 cursor-pointer rounded-full border-2 border-border bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0.5 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-none"
        />
        <div className="flex-1 space-y-1">
          <Input
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`${label} hex value`}
            placeholder={fallback.toUpperCase()}
            maxLength={7}
            className="font-mono uppercase"
          />
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label={`${label} presets`}>
        {PRESETS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Preset ${c}`}
            onClick={() => onChange(c)}
            className="size-7 rounded-full border-2 border-transparent ring-offset-1 transition hover:ring-ring focus-visible:outline-none focus-visible:ring-2"
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    </div>
  );
}

function BackgroundSection({
  title,
  description,
  url,
  previewUrl,
  busy,
  disabled,
  onFile,
  onRemove,
}: {
  title: string;
  description: string;
  url: string | null;
  previewUrl: string | null;
  busy: boolean;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const shown = previewUrl ?? url;
  return (
    <section aria-label={title} className="space-y-3 rounded-md border bg-card p-4 shadow-sm">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <ImagePlus className="size-4" aria-hidden /> {title}
        {url && <Badge variant="outline">Active</Badge>}
      </p>
      <p className="text-xs text-muted-foreground">{description}</p>
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown} alt="" className="h-36 w-full rounded-md border object-cover" />
      ) : (
        <div className="flex h-36 items-center justify-center rounded-md border border-dashed bg-muted/40 text-xs text-muted-foreground">
          No image — the built-in {title.includes("login") ? "theme gradient" : "plain background"} is used.
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label={`Upload ${title} image`}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
          {busy ? "Uploading…" : url ? "Replace background" : "Upload background"}
        </Button>
        {url && (
          <Button type="button" variant="ghost" disabled={disabled} onClick={onRemove}>
            <Trash2 aria-hidden /> Remove background
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">JPEG, PNG, or WebP, at most 3 MB.</p>
    </section>
  );
}

/**
 * Miniature after-sign-in chrome preview (sidebar + top bar + content)
 * reflecting the current picks, including un-saved color/image choices.
 */
function SystemPreview({
  logoUrl,
  wordmark,
  wordmarkFontFamily,
  sidebarColor,
  sidebarFg,
  headerColor,
  headerFg,
  primary,
  appBgUrl,
  sidebarBgUrl,
  headerBgUrl,
}: {
  logoUrl: string | null;
  wordmark: string;
  wordmarkFontFamily?: string;
  sidebarColor: string;
  sidebarFg: string;
  headerColor: string;
  headerFg: string;
  primary: string;
  appBgUrl: string | null;
  sidebarBgUrl: string | null;
  headerBgUrl: string | null;
}) {
  const navItems = ["Dashboard", "Students", "Enroll", "Finance", "Settings"];
  return (
    <div aria-label="System preview (after sign-in)" className="overflow-hidden rounded-md border">
      <div className="flex">
        <div
          className="flex w-32 shrink-0 flex-col gap-1.5 p-2.5"
          style={{
            color: sidebarFg,
            backgroundColor: sidebarColor,
            backgroundImage: sidebarBgUrl ? `url(${sidebarBgUrl})` : undefined,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="mb-1.5 flex items-center gap-1.5">
            {logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" className="h-6 w-auto max-w-16 shrink-0 object-contain" />
            )}
            <p className="truncate text-[11px] font-semibold" style={wordmarkFontFamily ? { fontFamily: wordmarkFontFamily } : undefined}>
              {wordmark}
            </p>
          </div>
          {navItems.map((item, i) => (
            <span
              key={item}
              className="truncate rounded px-1.5 py-1 text-[10px] leading-tight"
              style={i === 0 ? { backgroundColor: primary, color: "#ffffff" } : undefined}
            >
              {item}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="flex h-10 items-center gap-2 border-b px-2.5"
            style={{
              color: headerFg,
              backgroundColor: headerColor,
              backgroundImage: headerBgUrl ? `url(${headerBgUrl})` : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            <span aria-hidden className="text-[11px] font-medium">Registrar Management System</span>
            <span aria-hidden className="ml-auto flex size-5 items-center justify-center rounded-full text-[8px] font-bold text-white" style={{ backgroundColor: primary }}>
              A
            </span>
          </div>
          <div
            className="relative min-h-44 p-2.5"
            style={{
              backgroundImage: appBgUrl ? `url(${appBgUrl})` : undefined,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {appBgUrl && <div aria-hidden className="absolute inset-0 bg-background/85" />}
            <div className="relative space-y-1.5">
              <div className="h-6 w-2/3 rounded bg-foreground/15" />
              <div className="grid grid-cols-2 gap-1.5">
                <div className="h-10 rounded border bg-card p-1.5">
                  <div className="h-2 w-1/2 rounded bg-muted" />
                  <div className="mt-1 h-2.5 w-1/3 rounded bg-foreground/25" />
                </div>
                <div className="h-10 rounded border bg-card p-1.5">
                  <div className="h-2 w-1/2 rounded bg-muted" />
                  <div className="mt-1 h-2.5 w-1/3 rounded bg-foreground/25" />
                </div>
              </div>
              <div className="flex h-6 w-24 items-center justify-center rounded text-[9px] font-medium text-white" style={{ backgroundColor: primary }}>
                Confirm
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearanceManager({ initial }: { initial: AppearanceSettings }) {
  const router = useRouter();
  const [primary, setPrimary] = useState<string | null>(initial.primaryColor);
  const [accent, setAccent] = useState<string | null>(initial.accentColor);
  const [sidebarColor, setSidebarColor] = useState<string | null>(initial.sidebarColor);
  const [sidebarFg, setSidebarFg] = useState<string | null>(initial.sidebarForegroundColor);
  const [headerColor, setHeaderColor] = useState<string | null>(initial.headerColor);
  const [headerFg, setHeaderFg] = useState<string | null>(initial.headerForegroundColor);
  const [logoUrl, setLogoUrl] = useState<string | null>(initial.logoUrl);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoText, setLogoText] = useState(initial.logoText ?? "");
  const [brandFontUrl, setBrandFontUrl] = useState<string | null>(initial.brandFontUrl);
  const [brandFontName, setBrandFontName] = useState<string | null>(initial.brandFontName);
  const fontFileRef = useRef<HTMLInputElement>(null);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const [loginUrl, setLoginUrl] = useState<string | null>(initial.loginBackgroundUrl);
  const [appUrl, setAppUrl] = useState<string | null>(initial.appBackgroundUrl);
  const [sidebarBgUrl, setSidebarBgUrl] = useState<string | null>(initial.sidebarBackgroundUrl);
  const [headerBgUrl, setHeaderBgUrl] = useState<string | null>(initial.headerBackgroundUrl);
  const [previews, setPreviews] = useState<Record<BackgroundKind, string | null>>({ login: null, app: null, sidebar: null, header: null });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const valid = [primary, accent, sidebarColor, sidebarFg, headerColor, headerFg].every((c) => c === null || HEX_COLOR.test(c));

  async function saveColors() {
    setBusy("colors");
    setMsg(null);
    const res = await updateAppearance({
      primaryColor: primary?.toLowerCase() ?? null,
      accentColor: accent?.toLowerCase() ?? null,
      sidebarColor: sidebarColor?.toLowerCase() ?? null,
      sidebarForegroundColor: sidebarFg?.toLowerCase() ?? null,
      headerColor: headerColor?.toLowerCase() ?? null,
      headerForegroundColor: headerFg?.toLowerCase() ?? null,
    });
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Theme colors saved");
    router.refresh();
  }

  async function onFile(kind: BackgroundKind, file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setMsg("Background must be JPEG, PNG, or WebP.");
    if (file.size > 3 * 1024 * 1024) return setMsg("Background image must be at most 3 MB.");
    setPreviews((p) => ({ ...p, [kind]: URL.createObjectURL(file) }));
    setBusy(`bg-${kind}`);
    const res = await uploadBackground(kind, file);
    setBusy(null);
    setPreviews((p) => ({ ...p, [kind]: null }));
    if (!res.ok) return setMsg(res.error.message);
    if (kind === "login") setLoginUrl(res.data.loginBackgroundUrl);
    else if (kind === "app") setAppUrl(res.data.appBackgroundUrl);
    else if (kind === "sidebar") setSidebarBgUrl(res.data.sidebarBackgroundUrl);
    else setHeaderBgUrl(res.data.headerBackgroundUrl);
    toast.success(kind === "login" ? "Login background updated" : "App background updated");
    router.refresh();
  }

  async function removeBg(kind: BackgroundKind) {
    setBusy(`bg-remove-${kind}`);
    const res = await removeBackground(kind);
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    if (kind === "login") setLoginUrl(null);
    else if (kind === "app") setAppUrl(null);
    else if (kind === "sidebar") setSidebarBgUrl(null);
    else setHeaderBgUrl(null);
    toast.success("Background removed");
    router.refresh();
  }

  async function onLogoFile(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setMsg("Logo must be JPEG, PNG, or WebP.");
    if (file.size > 2 * 1024 * 1024) return setMsg("Logo must be at most 2 MB.");
    setLogoPreview(URL.createObjectURL(file));
    setBusy("logo");
    const res = await uploadLogo(file);
    setBusy(null);
    setLogoPreview(null);
    if (!res.ok) return setMsg(res.error.message);
    setLogoUrl(res.data.logoUrl);
    toast.success("Logo updated");
    router.refresh();
  }

  async function removeLogoHandler() {
    setBusy("logo-remove");
    const res = await removeLogo();
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    setLogoUrl(null);
    setLogoText("");
    setBrandFontUrl(null);
    setBrandFontName(null);
    toast.success("Logo removed — built-in icon restored");
    router.refresh();
  }

  async function saveLogoText() {
    setBusy("logo-text");
    setMsg(null);
    const res = await updateAppearance({ logoText: logoText.trim() ? logoText.trim() : null });
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Wordmark text saved");
    router.refresh();
  }

  async function onFontFile(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!/\.(woff2|woff|ttf|otf)$/i.test(file.name) && !["font/woff2", "font/woff", "application/x-font-ttf", "font/ttf", "application/x-font-otf", "font/otf"].includes(file.type)) {
      return setMsg("Font must be WOFF2, WOFF, TTF, or OTF.");
    }
    if (file.size > 2 * 1024 * 1024) return setMsg("Font file must be at most 2 MB.");
    setBusy("font");
    const res = await uploadBrandFont(file);
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    setBrandFontUrl(res.data.brandFontUrl);
    setBrandFontName(res.data.brandFontName);
    toast.success("Brand font updated");
    router.refresh();
  }

  async function removeFontHandler() {
    setBusy("font-remove");
    const res = await removeBrandFont();
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    setBrandFontUrl(null);
    setBrandFontName(null);
    toast.success("Brand font removed — built-in font restored");
    router.refresh();
  }

  async function reset() {
    setBusy("reset");
    setMsg(null);
    const res = await resetAppearance();
    setBusy(null);
    if (!res.ok) return setMsg(res.error.message);
    setLoginUrl(null);
    setAppUrl(null);
    setSidebarBgUrl(null);
    setHeaderBgUrl(null);
    setLogoUrl(null);
    setPrimary(null);
    setAccent(null);
    setSidebarColor(null);
    setSidebarFg(null);
    setHeaderColor(null);
    setHeaderFg(null);
    toast.success("Appearance reset to the built-in theme");
    router.refresh();
  }

  const shownBg = previews.login ?? loginUrl;

  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <section aria-label="Logo" className="space-y-3 rounded-md border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <ImagePlus className="size-4" aria-hidden /> Logo (top-left of the sidebar)
            {logoUrl && <Badge variant="outline">Active</Badge>}
          </p>
          <p className="text-xs text-muted-foreground">
            Uploaded image replaces the built-in graduation-cap icon and wordmark at the top-left of the sidebar. A transparent PNG works best.
          </p>
          {(logoPreview ?? logoUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview ?? logoUrl!} alt="Current logo" className="h-16 w-auto max-w-full rounded-md border bg-white object-contain p-2" />
          ) : (
            <div className="flex h-16 items-center rounded-md border border-dashed bg-muted/40 px-3 text-xs text-muted-foreground">
              No custom logo — the built-in icon + “University Registrar” wordmark is shown.
            </div>
          )}
          <input
            ref={logoFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label="Upload logo image"
            onChange={(e) => void onLogoFile(e.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => logoFileRef.current?.click()}>
              {busy === "logo" ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
              {busy === "logo" ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
            </Button>
            {logoUrl && (
              <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => void removeLogoHandler()}>
                <Trash2 aria-hidden /> Remove logo
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">JPEG, PNG, or WebP, at most 2 MB.</p>
        </section>

        <section aria-label="Wordmark text and brand font" className="space-y-3 rounded-md border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Type className="size-4" aria-hidden /> Wordmark text &amp; brand font
            {brandFontName && <Badge variant="outline">{brandFontName}</Badge>}
          </p>
          <p className="text-xs text-muted-foreground">
            The wordmark sits beside the logo. Leave it blank to use the built-in “University Registrar”. An uploaded font is applied to the wordmark.
          </p>
          {brandFontUrl && brandFontName && (
            <style>{`@font-face{font-family:'${brandFontName}';src:url('${brandFontUrl}') format('${brandFontUrl.includes("woff2") || brandFontUrl.startsWith("data:font/woff2") ? "woff2" : brandFontUrl.endsWith(".woff") ? "woff" : brandFontUrl.endsWith(".otf") ? "opentype" : "truetype"}');font-display:swap}`}</style>
          )}
          <p
            className="truncate rounded-md border bg-muted/40 px-3 py-2 text-lg font-semibold"
            style={brandFontName ? { fontFamily: `'${brandFontName}', var(--font-geist-sans), sans-serif` } : undefined}
          >
            {logoText.trim() || "University Registrar"}
          </p>
          <label className="block max-w-md space-y-1 text-sm">
            Wordmark text
            <Input value={logoText} onChange={(e) => setLogoText(e.target.value)} placeholder="University Registrar" maxLength={60} />
          </label>
          <input
            ref={fontFileRef}
            type="file"
            accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff"
            className="hidden"
            aria-label="Upload brand font file"
            onChange={(e) => void onFontFile(e.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => fontFileRef.current?.click()}>
              {busy === "font" ? <Loader2 className="animate-spin" aria-hidden /> : <Type aria-hidden />}
              {busy === "font" ? "Uploading font…" : brandFontUrl ? "Replace font" : "Upload font"}
            </Button>
            {brandFontUrl && (
              <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => void removeFontHandler()}>
                <Trash2 aria-hidden /> Remove font
              </Button>
            )}
            <Button type="button" disabled={busy !== null} onClick={() => void saveLogoText()}>
              {busy === "logo-text" && <Loader2 className="animate-spin" aria-hidden />}
              Save wordmark text
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Font file (WOFF2, WOFF, TTF, or OTF) at most 2 MB. The family name is taken from the file name.</p>
        </section>

        <section aria-label="Theme colors" className="space-y-3 rounded-md border bg-card p-4 shadow-sm">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Palette className="size-4" aria-hidden /> Theme colors
          </p>
          <p className="text-xs text-muted-foreground">
            Pick colors with the wheel (or type a hex value). Primary drives buttons, sidebar highlights, focus rings, and the login button; accent drives hover surfaces.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <ColorWheel label="Primary color" value={primary} fallback="#262626" onChange={setPrimary} hint="Buttons, active nav, focus rings." />
            <ColorWheel label="Accent color" value={accent} fallback="#e8edf3" onChange={setAccent} hint="Hover surfaces and highlights." />
            <ColorWheel label="Sidebar background" value={sidebarColor} fallback="#fafafa" onChange={setSidebarColor} hint="Sidebar surface behind the navigation." />
            <ColorWheel label="Sidebar text" value={sidebarFg} fallback="#262626" onChange={setSidebarFg} hint="Nav labels, logo text, and icons on the sidebar." />
            <ColorWheel label="Top bar background" value={headerColor} fallback="#ffffff" onChange={setHeaderColor} hint="Header bar across the top after sign-in." />
            <ColorWheel label="Top bar text" value={headerFg} fallback="#262626" onChange={setHeaderFg} hint="Header title, badges, and controls text." />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={busy !== null || !valid} onClick={() => void saveColors()}>
              {busy === "colors" && <Loader2 className="animate-spin" aria-hidden />}
              Save colors
            </Button>
            {!valid && <span className="text-xs text-destructive">Enter colors as #RRGGBB.</span>}
          </div>
        </section>

        <BackgroundSection
          title="Login page background (before sign-in)"
          description="Shown full-bleed behind the sign-in form on /login."
          url={loginUrl}
          previewUrl={previews.login}
          busy={busy === "bg-login"}
          disabled={busy !== null}
          onFile={(f) => void onFile("login", f)}
          onRemove={() => void removeBg("login")}
        />

        <BackgroundSection
          title="App background (after sign-in)"
          description="Shown behind the sidebar and content after login, under a translucent overlay so cards stay readable."
          url={appUrl}
          previewUrl={previews.app}
          busy={busy === "bg-app"}
          disabled={busy !== null}
          onFile={(f) => void onFile("app", f)}
          onRemove={() => void removeBg("app")}
        />

        <BackgroundSection
          title="Sidebar background (after sign-in)"
          description="Shown behind the sidebar navigation, under a translucent overlay so nav labels stay readable."
          url={sidebarBgUrl}
          previewUrl={previews.sidebar}
          busy={busy === "bg-sidebar"}
          disabled={busy !== null}
          onFile={(f) => void onFile("sidebar", f)}
          onRemove={() => void removeBg("sidebar")}
        />

        <BackgroundSection
          title="Top bar background (after sign-in)"
          description="Shown behind the header bar (title, search, account controls) after sign-in."
          url={headerBgUrl}
          previewUrl={previews.header}
          busy={busy === "bg-header"}
          disabled={busy !== null}
          onFile={(f) => void onFile("header", f)}
          onRemove={() => void removeBg("header")}
        />

        <section aria-label="Reset appearance" className="space-y-2 rounded-md border p-4">
          <p className="text-sm font-semibold">Reset</p>
          <p className="text-xs text-muted-foreground">Clear the custom colors and background, returning to the built-in theme everywhere.</p>
          <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void reset()}>
            {busy === "reset" ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
            Reset appearance
          </Button>
        </section>

        {msg && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {msg}
          </p>
        )}
      </div>

      <aside aria-label="Login preview" className="self-start rounded-md border p-3 lg:sticky lg:top-4">
        <p className="mb-2 text-sm font-semibold">Login preview</p>
        <div
          className="flex min-h-72 items-center justify-center rounded-md p-4"
          style={{
            backgroundImage: shownBg ? `url(${shownBg})` : undefined,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundColor: shownBg ? undefined : (accent ?? "#e8edf3"),
          }}
        >
          <div className="w-full max-w-56 space-y-2 rounded-md bg-card/95 p-3 shadow">
            <p className="text-sm font-semibold">Sign in</p>
            <div className="h-8 rounded-md border bg-background px-2 py-1.5 text-xs text-muted-foreground">Email or username</div>
            <div className="h-8 rounded-md border bg-background px-2 py-1.5 text-xs text-muted-foreground">Password</div>
            <div className="flex h-9 items-center justify-center rounded-md text-sm font-medium text-white" style={{ backgroundColor: primary ?? "#262626" }}>
              Sign in
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Live login preview with your un-saved picks.</p>
        <p className="mb-2 mt-4 text-sm font-semibold">System preview (after sign-in)</p>
        <SystemPreview
          logoUrl={logoPreview ?? logoUrl}
          wordmark={logoText.trim() || "University Registrar"}
          wordmarkFontFamily={brandFontName ? `'${brandFontName}', var(--font-geist-sans), sans-serif` : undefined}
          sidebarColor={sidebarColor ?? "#fafafa"}
          sidebarFg={sidebarFg ?? "#262626"}
          headerColor={headerColor ?? "#ffffff"}
          headerFg={headerFg ?? "#262626"}
          primary={primary ?? "#262626"}
          appBgUrl={previews.app ?? appUrl}
          sidebarBgUrl={previews.sidebar ?? sidebarBgUrl}
          headerBgUrl={previews.header ?? headerBgUrl}
        />
        <p className="mt-2 text-xs text-muted-foreground">Sidebar, top bar, logo, and content area — exactly as after sign-in. Save to apply system-wide.</p>
      </aside>
    </div>
  );
}
