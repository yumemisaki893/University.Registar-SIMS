import { NextResponse } from "next/server";

/** Describes the institution's document signature scheme for third-party verifiers. */
export async function GET() {
  return NextResponse.json({
    scheme: "Ed25519 over SHA-256(document-bytes), INSTITUTION_SIGNING_KEY",
    hashAlgorithm: "SHA-256",
    signatureAlgorithm: "Ed25519",
    keysUrl: "/.well-known/institution-keys.json",
    verifyUrlPattern: "/verify-doc/{verificationCode}",
    signatureProof: "Downloadable per-document proof JSON contains signatureId, documentHash, signatureValue, publicKeyJwk, kid.",
    offlineVerification: "Fetch the PDF bytes, compute SHA-256 hex, verify Ed25519 signature against the JWK whose kid matches chainAnchor.",
  });
}
