import { NextResponse } from "next/server";
import { getAllPublicKeys } from "@/lib/signatures/keys";

/** Public JWKS for offline signature verification (active + historical keys). */
export async function GET() {
  const keys = getAllPublicKeys().map((k) => ({
    kty: k.kty,
    crv: k.crv,
    x: k.x,
    kid: k.kid,
    use: "sig",
    alg: "EdDSA",
  }));
  return NextResponse.json({ keys }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
