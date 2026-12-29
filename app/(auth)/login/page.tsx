import { Suspense } from "react";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { Button } from "@/components/ui/button";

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
    <form action={loginAction} className="w-full max-w-sm space-y-4 rounded-lg border p-6 shadow-sm">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">University Registrar — authorized users only.</p>
      </div>
      {hasError && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Invalid email or password.
        </p>
      )}
      <label className="block space-y-1 text-sm font-medium">
        Email or username
        <input
          name="email"
          type="text"
          required
          autoComplete="username"
          placeholder="admin@registrar.local or admin"
          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        Password
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
        />
      </label>
      <Button type="submit" className="w-full">
        Sign in
      </Button>
      <p className="text-xs text-muted-foreground">
        Local demo accounts — full email or just the username before <code>@registrar.local</code>:
        <br />Admin: <code>admin</code> / <code>Admin123!</code> · Registrar: <code>registrar</code> / <code>Registrar123!</code>
        <br />Student: <code>student</code> / <code>Student123!</code> · Faculty: <code>faculty</code> / <code>Faculty123!</code>
      </p>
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

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading sign-in…</p>}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={null}>
          <IdpButtons />
        </Suspense>
      </div>
    </main>
  );
}
