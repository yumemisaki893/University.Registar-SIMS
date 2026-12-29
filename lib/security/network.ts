import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export function clientIp(headers: Headers): string | null {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? headers.get("cf-connecting-ip");
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

export function ipInCidr(ip: string | null, cidr: string): boolean {
  if (!ip) return false;
  const [base, bitsStr] = cidr.split("/");
  const bits = Number(bitsStr ?? 32);
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null) {
    // IPv6: simple prefix containment on normalized strings (good enough for allowlists).
    if (ip.includes(":") && base.includes(":")) {
      return ip.toLowerCase().startsWith(base.toLowerCase().replace(/::.*$/, "").slice(0, Math.max(1, base.length - 2)));
    }
    return false;
  }
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~0 << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

export type NetworkClass = { ip: string | null; ipHash: string | null; internal: boolean; country: string | null; matchedNetworkId: string | null };

export async function classifyRequestNetwork(headers: Headers): Promise<NetworkClass> {
  const ip = clientIp(headers);
  const networks = await prisma.trustedNetwork.findMany({ where: { isActive: true }, select: { id: true, cidr: true, isInternal: true } }).catch(() => []);
  let matched: { id: string; isInternal: boolean } | null = null;
  for (const n of networks) {
    if (ipInCidr(ip, n.cidr)) { matched = n; break; }
  }
  return {
    ip,
    ipHash: hashIp(ip),
    internal: Boolean(matched?.isInternal) || networks.some((n) => ipInCidr(ip, n.cidr)),
    country: headers.get("cf-ipcountry") ?? headers.get("x-vercel-ip-country"),
    matchedNetworkId: matched?.id ?? null,
  };
}

export function manilaHour(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "numeric", hour12: false }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return h % 24;
}
