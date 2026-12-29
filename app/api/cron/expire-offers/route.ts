import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { expireOffers } from "@/lib/admissions/offers";

/** Daily 01:00 UTC offer-expiry sweep; idempotent and concurrency-safe per offer. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { expired } = await expireOffers();
  return NextResponse.json({ ok: true, expired });
}
