"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { hardwareDeviceSchema } from "@/lib/enterprise/schemas";
import { encryptSecret } from "@/lib/enterprise/crypto";
import { driverFor } from "@/lib/hardware/driver";
import { notify } from "@/lib/notifications/send";
import { storeFile } from "@/lib/admissions/storage";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const HW_ROLES = ["ICT_ADMIN", "ADMIN"] as const;

export async function createHardwareDevice(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = hardwareDeviceSchema.parse(input);
    const row = await withAudit(
      { action: "hardware.device.create", entityType: "HardwareDevice", roles: [...HW_ROLES], campusId: data.campusId, departmentId: data.departmentId ?? null },
      async (tx) => {
        const clash = await tx.hardwareDevice.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw Object.assign(new Error(`Device code ${data.code} already exists.`), { code: "CODE_EXISTS", status: 409 });
        const created = await tx.hardwareDevice.create({
          data: {
            code: data.code, name: data.name, deviceType: data.deviceType,
            campusId: data.campusId, departmentId: data.departmentId ?? null,
            manufacturer: data.manufacturer ?? null, model: data.model ?? null,
            serialNumber: data.serialNumber ?? null, ipAddress: data.ipAddress ?? null,
            firmwareVersion: data.firmwareVersion ?? null, apiEndpointUrl: data.apiEndpointUrl ?? null,
            apiKeyEncrypted: data.apiKey ? encryptSecret(data.apiKey) : null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("hardware-health", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitHardwareJob(deviceId: string, input: unknown): Promise<ActionResult<{ id: string; status: string; outputBlobUrl: string | null }>> {
  try {
    const actor = await requireRole(...HW_ROLES);
    const parsed = z.object({
      jobType: z.string().trim().min(1),
      payload: z.record(z.string(), z.unknown()).default({}),
    }).parse(input);
    const device = await prisma.hardwareDevice.findUniqueOrThrow({ where: { id: deviceId } });
    if (!device.isActive) throw Object.assign(new Error("Device is inactive."), { code: "DEVICE_INACTIVE", status: 409 });
    const job = await withAudit(
      { action: "hardware.job.submit", entityType: "HardwareJob", roles: [...HW_ROLES], campusId: device.campusId, departmentId: device.departmentId, contextJson: { jobType: parsed.jobType, deviceCode: device.code } },
      async (tx) => {
        const created = await tx.hardwareJob.create({
          data: { deviceId, jobType: parsed.jobType, payloadJson: parsed.payload as never, initiatedById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    // Synchronous driver run (60s budget): poll until terminal.
    const driver = driverFor(device.deviceType);
    const deviceLike = { id: device.id, code: device.code, deviceType: device.deviceType, apiEndpointUrl: device.apiEndpointUrl, apiKeyEncrypted: device.apiKeyEncrypted };
    let status: string = "IN_PROGRESS";
    let outputBlobUrl: string | null = null;
    let errorMessage: string | null = null;
    try {
      const submitted = await driver.submitJob(deviceLike, { id: job.id, jobType: parsed.jobType, payload: parsed.payload });
      await prisma.hardwareJob.update({ where: { id: job.id }, data: { status: "IN_PROGRESS", startedAt: new Date() } }).catch(() => undefined);
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        const poll = await driver.pollJob(deviceLike, submitted.jobId);
        if (poll.status !== "IN_PROGRESS") {
          status = poll.status;
          outputBlobUrl = poll.outputBlobUrl ?? null;
          errorMessage = poll.error ?? null;
          break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (status === "IN_PROGRESS") { status = "TIMEOUT"; errorMessage = "Timed out after 60s."; }
      // Simulated transport acknowledgement: echo the job payload as the output artifact.
      if (status === "SUCCESS" && !outputBlobUrl && !device.apiEndpointUrl) {
        outputBlobUrl = await storeFile(
          `hardware/jobs/${job.id}-output.json`,
          new Uint8Array(Buffer.from(JSON.stringify({ simulated: true, jobType: parsed.jobType, payload: parsed.payload, completedAt: new Date().toISOString() }), "utf8")),
          "application/json",
        ).catch(() => null);
      }
    } catch (err) {
      status = "FAILURE";
      errorMessage = err instanceof Error ? err.message : "driver error";
    }
    await prisma.hardwareJob.update({
      where: { id: job.id },
      data: { status: status as never, completedAt: new Date(), outputBlobUrl, errorMessage },
    }).catch(() => undefined);
    await writeAudit({
      actorId: actor.id, action: status === "SUCCESS" ? "hardware.job.completed" : "hardware.job.failed",
      entityType: "HardwareJob", entityId: job.id, actorRole: actor.role, outcome: status === "SUCCESS" ? "SUCCESS" : "FAILURE",
      after: { status, outputBlobUrl },
    }).catch(() => undefined);
    if (status !== "SUCCESS") {
      await requireUser().then((a) => notify({ recipientId: a.id, type: "hardware.job.failed", title: "Hardware job failed", body: `${device.code}: ${errorMessage ?? status}`, linkUrl: "/ict/hardware" })).catch(() => undefined);
    }
    revalidateTag("hardware-health", "max");
    return { ok: true, data: { id: job.id, status, outputBlobUrl } };
  } catch (err) { return fail(err); }
}

export async function runHardwareHealthSweep(): Promise<{ checked: number; unhealthy: number }> {
  const devices = await prisma.hardwareDevice.findMany({ where: { isActive: true }, take: 500 }).catch(() => []);
  let unhealthy = 0;
  for (const device of devices) {
    const driver = driverFor(device.deviceType);
    const health = await driver.healthCheck({ id: device.id, code: device.code, deviceType: device.deviceType, apiEndpointUrl: device.apiEndpointUrl, apiKeyEncrypted: device.apiKeyEncrypted }).catch(() => ({ ok: false, detail: "driver error" }));
    await prisma.hardwareDevice.update({
      where: { id: device.id },
      data: { lastHealthCheckAt: new Date(), lastHealthStatus: health.ok ? "healthy" : `unhealthy: ${health.detail}` },
    }).catch(() => undefined);
    await writeAudit({ actorId: null, action: "hardware.device.health", entityType: "HardwareDevice", entityId: device.id, outcome: health.ok ? "SUCCESS" : "FAILURE", after: { ok: health.ok, detail: health.detail, actorKind: "SYSTEM" } }).catch(() => undefined);
    if (!health.ok) {
      unhealthy++;
      const admins = await prisma.user.findMany({ where: { role: { in: [...HW_ROLES] } }, select: { id: true } }).catch(() => []);
      for (const a of admins) {
        await notify({ recipientId: a.id, type: "hardware.device.unhealthy", title: `Device unhealthy: ${device.code}`, body: health.detail, linkUrl: "/ict/hardware" }).catch(() => undefined);
      }
    }
  }
  revalidateTag("hardware-health", "max");
  return { checked: devices.length, unhealthy };
}

