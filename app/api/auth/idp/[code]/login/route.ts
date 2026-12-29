import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { beginOidcLogin } from "@/lib/identity/oidc";
import { beginSamlLogin } from "@/lib/identity/saml";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const provider = await prisma.identityProvider.findUnique({ where: { code }, select: { protocol: true, isActive: true } });
    if (!provider?.isActive) return NextResponse.redirect(new URL("/login?error=idp", _req.url));
    if (provider.protocol === "OIDC") {
      const { url, verifier, state, nonce } = await beginOidcLogin(code);
      const store = await cookies();
      store.set("idp-oidc-state", JSON.stringify({ code, verifier, state, nonce }), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
      return NextResponse.redirect(url);
    }
    const url = await beginSamlLogin(code);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(new URL("/login?error=idp", _req.url));
  }
}
