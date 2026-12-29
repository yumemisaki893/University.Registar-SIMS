import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { signIn } from "@/lib/auth";
import { handleOidcCallback } from "@/lib/identity/oidc";
import { handleSamlCallback } from "@/lib/identity/saml";
import { writeAudit } from "@/lib/audit/log";

async function finishSignIn(req: Request, userId: string, email: string, providerCode: string): Promise<NextResponse> {
  const token = randomBytes(24).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await prisma.user.update({
    where: { id: userId },
    data: { passwordResetTokenHash: hash, passwordResetExpiresAt: new Date(Date.now() + 5 * 60000) },
  });
  const res = await signIn("credentials", { email, ssoToken: token, redirect: false }).catch(() => null);
  void res;
  await writeAudit({ actorId: userId, action: "auth.idp.signin", entityType: "User", entityId: userId, after: { providerCode } }).catch(() => undefined);
  return NextResponse.redirect(new URL("/dashboard", req.url));
}

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const store = await cookies();
    const raw = store.get("idp-oidc-state")?.value;
    if (!raw) return NextResponse.redirect(new URL("/login?error=idp", req.url));
    const expected = JSON.parse(raw) as { verifier: string; state: string; nonce: string };
    const result = await handleOidcCallback(code, req.url, expected);
    store.delete("idp-oidc-state");
    return finishSignIn(req, result.userId, result.email, code);
  } catch {
    return NextResponse.redirect(new URL("/login?error=idp", req.url));
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const fd = await req.formData();
    const samlResponse = String(fd.get("SAMLResponse") ?? "");
    if (!samlResponse) return NextResponse.redirect(new URL("/login?error=idp", req.url));
    const result = await handleSamlCallback(code, samlResponse);
    return finishSignIn(req, result.userId, result.email, code);
  } catch {
    return NextResponse.redirect(new URL("/login?error=idp", req.url));
  }
}
