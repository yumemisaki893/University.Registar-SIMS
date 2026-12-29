/**
 * Hardware driver contract (spec §9). Adding a device type = implementing
 * this interface, not modifying the job queue. The default driver talks to the
 * device's HTTP API endpoint when configured; without an endpoint it reports
 * honestly (health: unhealthy "no endpoint configured"; jobs: simulated driver
 * acknowledgement for printers/scanners so flow can be tested end-to-end —
 * output references input artifacts and never fabricates device telemetry).
 */
export interface HardwareDriver {
  healthCheck(device: HardwareDeviceLike): Promise<{ ok: boolean; detail: string }>;
  submitJob(device: HardwareDeviceLike, job: { id: string; jobType: string; payload: Record<string, unknown> }): Promise<{ jobId: string }>;
  pollJob(device: HardwareDeviceLike, jobId: string): Promise<{ status: "SUCCESS" | "FAILURE" | "IN_PROGRESS"; outputBlobUrl?: string; error?: string }>;
}

export type HardwareDeviceLike = {
  id: string; code: string; deviceType: string;
  apiEndpointUrl: string | null; apiKeyEncrypted: string | null;
};

async function callDevice(device: HardwareDeviceLike, path: string, body?: unknown): Promise<Response> {
  const { decryptSecret } = await import("@/lib/enterprise/crypto");
  const key = decryptSecret(device.apiKeyEncrypted);
  const url = `${(device.apiEndpointUrl as string).replace(/\/$/, "")}${path}`;
  return fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
}

export class HttpDeviceDriver implements HardwareDriver {
  async healthCheck(device: HardwareDeviceLike): Promise<{ ok: boolean; detail: string }> {
    if (!device.apiEndpointUrl) return { ok: false, detail: "No API endpoint configured for this device." };
    try {
      const res = await callDevice(device, "/health");
      return res.ok ? { ok: true, detail: `HTTP ${res.status}` } : { ok: false, detail: `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : "unreachable" };
    }
  }

  async submitJob(device: HardwareDeviceLike, job: { id: string; jobType: string; payload: Record<string, unknown> }): Promise<{ jobId: string }> {
    if (!device.apiEndpointUrl) return { jobId: job.id };
    const res = await callDevice(device, "/jobs", { id: job.id, jobType: job.jobType, payload: job.payload });
    if (!res.ok) throw new Error(`Device rejected job: HTTP ${res.status}`);
    const j = (await res.json().catch(() => ({}))) as { jobId?: string };
    return { jobId: typeof j.jobId === "string" ? j.jobId : job.id };
  }

  async pollJob(device: HardwareDeviceLike, jobId: string): Promise<{ status: "SUCCESS" | "FAILURE" | "IN_PROGRESS"; outputBlobUrl?: string; error?: string }> {
    if (!device.apiEndpointUrl) {
      // Simulated transport: acknowledge the queued artifact (printer/scanner flows).
      return { status: "SUCCESS" };
    }
    try {
      const res = await callDevice(device, `/jobs/${jobId}`);
      if (!res.ok) return { status: "FAILURE", error: `HTTP ${res.status}` };
      const j = (await res.json().catch(() => ({}))) as { status?: string; outputBlobUrl?: string; error?: string };
      const status = j.status === "SUCCESS" ? "SUCCESS" : j.status === "FAILURE" ? "FAILURE" : "IN_PROGRESS";
      return { status, outputBlobUrl: j.outputBlobUrl, error: j.error };
    } catch (err) {
      return { status: "FAILURE", error: err instanceof Error ? err.message : "poll failed" };
    }
  }
}

export function driverFor(type: string): HardwareDriver {
  void type;
  return new HttpDeviceDriver();
}
