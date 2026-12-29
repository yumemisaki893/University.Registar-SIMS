import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { decryptSecret } from "@/lib/enterprise/crypto";
import { storeFile } from "@/lib/admissions/storage";

export type SiemEvent = {
  eventType: string;
  eventId: string;
  payload: Record<string, unknown>;
};

type Client = Pick<typeof prisma, "siemForwardQueue" | "siemConfiguration">;

/** Enqueue inside the caller's transaction (same client) — never blocks on network. */
export async function enqueueSiemEvents(client: Client, events: SiemEvent[]): Promise<void> {
  if (!events.length) return;
  const configs = await client.siemConfiguration.findMany({
    where: { isActive: true },
    select: { id: true, includeCategoriesJson: true },
  }).catch(() => []);
  if (!configs.length) return;
  for (const config of configs) {
    const cats = (config.includeCategoriesJson as string[] | null) ?? null;
    for (const ev of events) {
      if (cats?.length) {
        const key = ev.eventType.toLowerCase();
        const hit = cats.some((c) => key.includes(c.toLowerCase().replace(/s$/, "")) || c.toLowerCase().includes(key.replace(/log$/, "")));
        if (!hit) continue;
      }
      await client.siemForwardQueue.create({
        data: { configurationId: config.id, eventType: ev.eventType, eventId: ev.eventId, payloadJson: ev.payload as never },
      }).catch(() => undefined);
    }
  }
}

function cefLine(payload: Record<string, unknown>): string {
  const ext = Object.entries(payload).map(([k, v]) => `${k}=${String(v ?? "").replace(/[\r\n=]/g, " ")}`).join(" ");
  return `CEF:0|UniversityRegistrar|SIS|1|${String(payload.action ?? "event")}|${String(payload.action ?? "event")}|5|${ext}`;
}

async function postBatch(configId: string, protocol: string, endpoint: string, apiKey: string | null, format: string, rows: Array<{ id: string; payloadJson: unknown }>): Promise<{ ok: boolean; error?: string }> {
  try {
    if (protocol === "SYSLOG_TCP" || protocol === "SYSLOG_TLS") {
      return { ok: false, error: "Syslog transport requires a local syslog relay in this deployment; configure WEBHOOK/SPLUNK_HEC instead." };
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) {
      if (protocol === "SPLUNK_HEC") headers["Authorization"] = `Splunk ${apiKey}`;
      else headers["Authorization"] = `Bearer ${apiKey}`;
    }
    let body: string;
    if (format === "CEF") {
      body = rows.map((r) => cefLine(r.payloadJson as Record<string, unknown>)).join("\n");
      headers["Content-Type"] = "text/plain";
    } else if (protocol === "ELASTIC_BULK") {
      body = rows.map((r) => `${JSON.stringify({ index: {} })}\n${JSON.stringify(r.payloadJson)}`).join("\n");
    } else {
      body = JSON.stringify({ events: rows.map((r) => r.payloadJson) });
    }
    const res = await fetch(endpoint, { method: "POST", headers, body, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
    void configId;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "fetch failed" };
  }
}

/** Drain queued events (cron / manual flush). Batches ≤1000 per config. */
export async function drainSiemQueue(maxPerConfig = 1000): Promise<{ forwarded: number; failed: number; configs: number }> {
  const configs = await prisma.siemConfiguration.findMany({ where: { isActive: true } }).catch(() => []);
  let forwarded = 0;
  let failed = 0;
  for (const config of configs) {
    const rows = await prisma.siemForwardQueue.findMany({
      where: { configurationId: config.id, forwardedAt: null, attempts: { lt: 5 } },
      orderBy: { queuedAt: "asc" },
      take: maxPerConfig,
    }).catch(() => []);
    if (!rows.length) continue;
    const apiKey = decryptSecret(config.apiKeyEncrypted);
    const result = await postBatch(config.id, config.protocol, config.endpointUrl, apiKey, config.format, rows.map((r) => ({ id: r.id, payloadJson: r.payloadJson })));
    if (result.ok) {
      await prisma.siemForwardQueue.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { forwardedAt: new Date(), attemptedAt: new Date() },
      }).catch(() => undefined);
      forwarded += rows.length;
      await prisma.siemConfiguration.update({ where: { id: config.id }, data: { lastFlushAt: new Date(), lastError: null } }).catch(() => undefined);
      await writeAudit({ actorId: null, action: "siem.forward", entityType: "SiemConfiguration", entityId: config.id, after: { forwarded: rows.length } }).catch(() => undefined);
    } else {
      failed += rows.length;
      for (const r of rows) {
        const attempts = r.attempts + 1;
        let lastError = result.error ?? "delivery failed";
        if (attempts >= 5) {
          const backupUrl = await storeFile(`siem/backups/${r.id}.json`, new Uint8Array(Buffer.from(JSON.stringify(r.payloadJson), "utf8")), "application/json").catch(() => null);
          if (backupUrl) lastError = `BLOB_BACKUP:${backupUrl} after 5 failures: ${lastError}`;
        }
        await prisma.siemForwardQueue.update({ where: { id: r.id }, data: { attempts, attemptedAt: new Date(), lastError: lastError.slice(0, 500) } }).catch(() => undefined);
      }
      await prisma.siemConfiguration.update({ where: { id: config.id }, data: { lastError: (result.error ?? "delivery failed").slice(0, 500) } }).catch(() => undefined);
      await writeAudit({ actorId: null, action: "siem.forward.failed", entityType: "SiemConfiguration", entityId: config.id, outcome: "FAILURE", after: { failed: rows.length, error: result.error ?? null } }).catch(() => undefined);
    }
  }
  return { forwarded, failed, configs: configs.length };
}
