import { Suspense } from "react";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { LoginSubmitButton } from "./submit-button";
import { getAppearanceSettings, appearanceCssVars } from "@/lib/appearance/settings";

async function loginAction(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (err) {
    if (err instanceof AuthError) {
      redirect("/login?error=CredentialsSignin");
    }
    throw err; // NEXT_REDIRECT from signIn propagates
  }
}

async function LoginForm({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const hasError = typeof params?.error === "string" && params.error.length > 0;

  return (
    <form action={loginAction} className="w-full max-w-sm space-y-4 rounded-lg border bg-card/95 p-6 shadow-sm backdrop-blur">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">University Registrar — authorized users only.</p>
      </div>
      {hasError && (
        <p id="login-error" role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Invalid email or password.
        </p>
      )}
      <div className="space-y-1">
        <label htmlFor="login-email" className="block text-sm font-medium">Email or username</label>
        <Input
          id="login-email"
          name="email"
          type="text"
          required
          autoComplete="username"
          placeholder="admin@registrar.local or admin"
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "login-error" : undefined}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="login-password" className="block text-sm font-medium">Password</label>
        <Input
          id="login-password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "login-error" : undefined}
        />
      </div>
      <LoginSubmitButton />
    </form>
  );
}

async function IdpButtons() {
  const { prisma } = await import("@/lib/prisma");
  const providers = await prisma.identityProvider.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { code: true, name: true, protocol: true },
  }).catch(() => []);
  if (!providers.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-center text-xs text-muted-foreground">— or continue with —</p>
      {providers.map((p) => (
        <Button key={p.code} asChild variant="outline" className="w-full">
          <a href={`/api/auth/idp/${p.code}/login`}>Sign in with {p.name} ({p.protocol})</a>
        </Button>
      ))}
    </div>
  );
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const appearance = await getAppearanceSettings();
  const themedVars = appearanceCssVars(appearance);
  const bgStyle: React.CSSProperties = appearance.loginBackgroundUrl
    ? { backgroundImage: `url(${appearance.loginBackgroundUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
    : appearance.primaryColor
      ? { backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${appearance.primaryColor} 22%, white), color-mix(in srgb, ${appearance.accentColor ?? appearance.primaryColor} 10%, white))` }
      : {};
  return (
    <main className="relative flex min-h-screen items-center justify-center p-4" style={{ ...bgStyle, ...themedVars }}>
      {appearance.loginBackgroundUrl && <div aria-hidden className="absolute inset-0 bg-black/35" />}
      <div className="relative w-full max-w-sm space-y-4">
        <Suspense fallback={<p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Loading sign-in…</p>}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={null}>
          <IdpButtons />
        </Suspense>
      </div>
    </main>
  );
}
