"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { dataDatasetSchema, dataDomainSchema } from "@/lib/enterprise/schemas";
import { buildCube, queryCubeRows, safeIdent } from "@/lib/warehouse/cubes";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { logReadAccess } from "@/lib/governance/read-log";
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

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const STEWARD_ROLES = ["ADMIN", "INSTITUTIONAL_RESEARCHER", "ICT_SENIOR"] as const;
const VIEW_ROLES = ["ADMIN", "INSTITUTIONAL_RESEARCHER", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN"] as const;

async function assertDatasetAccess(actor: { id: string; role: string }, datasetCode: string, classification: string): Promise<void> {
  if (classification === "PHI" && actor.role !== "ADMIN") {
    throw coded("CLASSIFICATION_FORBIDDEN", 403, "PHI datasets are queryable only by ADMIN.");
  }
  if (classification === "PII" && actor.role !== "ADMIN") {
    const grant = await prisma.dataAccessRequest.findFirst({
      where: { requesterId: actor.id, datasetCode, status: "APPROVED", grantExpiresAt: { gt: new Date() } },
      select: { id: true },
    }).catch(() => null);
    if (!grant) throw coded("DATA_ACCESS_REQUEST_REQUIRED", 403, "PII dataset access requires an approved DataAccessRequest grant.");
  }
}

export async function registerDomain(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = dataDomainSchema.parse(input);
    const row = await withAudit(
      { action: "warehouse.domain.create", entityType: "DataDomain", roles: [...STEWARD_ROLES] },
      async (tx) => {
        const created = await tx.dataDomain.create({
          data: {
            code: data.code, name: data.name, description: data.description ?? null,
            ownerUserId: data.ownerUserId, classification: data.classification, defaultRetentionYears: data.defaultRetentionYears,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("warehouse-catalog", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function registerDataset(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = dataDatasetSchema.parse(input);
    const row = await withAudit(
      { action: "warehouse.dataset.register", entityType: "DataDataset", roles: [...STEWARD_ROLES] },
      async (tx) => {
        const created = await tx.dataDataset.create({
          data: {
            domainId: data.domainId, code: data.code, kind: data.kind, description: data.description ?? null,
            sourceQuerySql: data.sourceQuerySql ?? null, classification: data.classification,
            pii: data.pii, phi: data.phi, containsMinorData: data.containsMinorData,
            refreshCadence: data.refreshCadence ?? null, ownerUserId: data.ownerUserId,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("warehouse-catalog", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function requestDataAccess(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      datasetCode: z.string().min(2),
      reason: z.string().trim().min(10),
      intendedUse: z.string().trim().min(10),
    }).parse(input);
    const actor = await requireUser();
    const row = await withAudit(
      { action: "warehouse.access.request", entityType: "DataAccessRequest", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN"] },
      async (tx) => {
        const created = await tx.dataAccessRequest.create({
          data: { datasetCode: data.datasetCode, requesterId: actor.id, reason: data.reason, intendedUse: data.intendedUse, status: "PENDING" },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function decideDataAccess(requestId: string, decision: "APPROVED" | "REJECTED", grantDays = 7): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const parsed = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), grantDays: z.coerce.number().int().min(1).max(90).default(7) }).parse({ decision, grantDays });
    const actor = await requireUser();
    const req = await prisma.dataAccessRequest.findUniqueOrThrow({ where: { id: requestId } });
    const dataset = await prisma.dataDataset.findUnique({ where: { code: req.datasetCode }, select: { domain: { select: { ownerUserId: true } } } }).catch(() => null);
    const isSteward = dataset?.domain.ownerUserId === actor.id;
    if (!isSteward && actor.role !== "ADMIN") {
      throw Object.assign(new Error("Only the domain steward or ADMIN may decide access requests."), { code: "FORBIDDEN", status: 403 });
    }
    const row = await withAudit(
      { action: parsed.decision === "APPROVED" ? "warehouse.access.grant" : "warehouse.access.deny", entityType: "DataAccessRequest", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER", "REGISTRAR_DIRECTOR", "ICT_SENIOR"] },
      async (tx) => {
        const updated = await tx.dataAccessRequest.update({
          where: { id: requestId },
          data: {
            status: parsed.decision,
            decidedById: actor.id,
            decidedAt: new Date(),
            grantExpiresAt: parsed.decision === "APPROVED" ? new Date(Date.now() + parsed.grantDays * 86400000) : null,
          },
          select: { id: true, status: true },
        });
        return { entityId: requestId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function previewDataset(datasetCode: string): Promise<ActionResult<{ columns: string[]; rows: Array<Record<string, unknown>> }>> {
  try {
    const actor = await requireRole(...VIEW_ROLES);
    const dataset = await prisma.dataDataset.findUnique({ where: { code: datasetCode } });
    if (!dataset) throw coded("DATASET_NOT_FOUND", 404, "Dataset not found.");
    await assertDatasetAccess(actor, datasetCode, dataset.classification);
    const table = safeIdent(datasetCode);
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM "${table}" LIMIT 100`).catch(() => null);
    if (!rows) throw coded("DATASET_UNAVAILABLE", 503, `Underlying view/table ${datasetCode} is not materialized in this environment.`);
    const columns = rows.length ? Object.keys(rows[0]!) : [];
    await writeAudit({ actorId: actor.id, action: "warehouse.preview", entityType: "DataDataset", entityId: dataset.id, actorRole: actor.role, after: { datasetCode, rows: rows.length } }).catch(() => undefined);
    await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "warehouse.preview", entityType: "DataDataset", entityId: dataset.id, outcome: "ALLOWED" });
    return { ok: true, data: { columns, rows: JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>> } };
  } catch (err) { return fail(err); }
}

export async function buildCubeAction(code: string): Promise<ActionResult<{ rows: number }>> {
  try {
    const actor = await requireRole(...STEWARD_ROLES);
    const result = await buildCube(code, actor.id);
    revalidateTag(`cube-${code}`, "max");
    revalidateTag("executive-dashboard", "max");
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function queryCubeAction(code: string, query: unknown): Promise<ActionResult<{ columns: string[]; rows: Array<Record<string, unknown>> }>> {
  try {
    const actor = await requireRole(...VIEW_ROLES);
    const parsed = z.object({
      dimensions: z.array(z.string()).optional(),
      measures: z.array(z.string()).optional(),
      filters: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      limit: z.coerce.number().int().min(1).max(5000).optional(),
    }).parse(query);
    const cube = await prisma.olapCube.findUnique({ where: { code }, select: { id: true, classification: true, factDatasetCode: true } });
    if (!cube) throw coded("CUBE_NOT_FOUND", 404, "Cube not found.");
    await assertDatasetAccess(actor, code, cube.classification);
    const result = await queryCubeRows(code, parsed);
    if (result.rows.length > 1000 || cube.classification === "PII" || cube.classification === "PHI") {
      await writeAudit({ actorId: actor.id, action: "warehouse.cube.query", entityType: "OlapCube", entityId: cube.id, actorRole: actor.role, after: { code, rows: result.rows.length, classification: cube.classification } }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

/** Governed export: classification enforced, ExportAudit written, PII exports rate-limited. */
export async function exportDatasetAction(datasetCode: string, format: "CSV" | "JSON" = "CSV"): Promise<ActionResult<{ content: string; rowCount: number }>> {
  try {
    const actor = await requireRole(...VIEW_ROLES);
    const dataset = await prisma.dataDataset.findUnique({ where: { code: datasetCode } });
    let classification = dataset?.classification ?? "CONFIDENTIAL";
    let cubeCode: string | null = null;
    if (!dataset) {
      const cube = await prisma.olapCube.findUnique({ where: { code: datasetCode }, select: { classification: true } }).catch(() => null);
      if (!cube) throw coded("DATASET_NOT_FOUND", 404, "Dataset/cube not found.");
      classification = cube.classification;
      cubeCode = datasetCode;
    }
    await assertDatasetAccess(actor, datasetCode, classification);
    const isPii = classification === "PII" || classification === "PHI" || Boolean(dataset?.pii || dataset?.phi);
    if (isPii) await enforceAccessLimit(actor, "export.pii.csv");
    let rows: Array<Record<string, unknown>>;
    if (cubeCode) {
      rows = (await queryCubeRows(cubeCode, { limit: 5000 })).rows;
    } else {
      const table = safeIdent(datasetCode);
      rows = JSON.parse(JSON.stringify(await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM "${table}" LIMIT 5000`))) as Array<Record<string, unknown>>;
    }
    let content: string;
    if (format === "JSON") {
      content = JSON.stringify(rows, null, 2);
    } else {
      const cols = rows.length ? Object.keys(rows[0]!) : [];
      const esc = (v: unknown) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      content = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
    }
    await prisma.exportAudit.create({
      data: {
        actorId: actor.id, actorRole: actor.role, datasetCode,
        queryJson: { format } as never, rowCount: rows.length,
        byteSize: Buffer.byteLength(content, "utf8"),
        format, destination: "DOWNLOAD",
        classification: classification as never, containsPii: isPii,
        accessLimitHit: false,
      },
    }).catch(() => undefined);
    await writeAudit({
      actorId: actor.id, action: format === "CSV" ? "warehouse.export.csv" : "warehouse.export.json",
      entityType: "DataDataset", entityId: datasetCode, actorRole: actor.role,
      after: { rows: rows.length, classification, containsPii: isPii },
    }).catch(() => undefined);
    return { ok: true, data: { content, rowCount: rows.length } };
  } catch (err) { return fail(err); }
}
