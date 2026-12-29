"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { isWarehouseView } from "@/lib/warehouse/views";
import { buildViewQuery, querySchema, type ReportQuery } from "@/lib/research/query-builder";
import { logger } from "@/lib/log";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

export async function runViewQuery(viewName: string, query: ReportQuery, page = 1, pageSize = 100): Promise<Record<string, unknown>[]> {
  const { sql, params } = buildViewQuery(viewName, query);
  const safePage = Math.max(1, page);
  const safeSize = Math.max(1, Math.min(pageSize, 500));
  const paged = `${sql} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(paged, ...params, safeSize, (safePage - 1) * safeSize);
  return JSON.parse(JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? Number(v) : v))) as Record<string, unknown>[];
}

const createSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  viewName: z.string().min(1),
  queryJson: querySchema,
  scheduleJson: z.object({
    cadence: z.enum(["WEEKLY", "MONTHLY"]),
    recipients: z.array(z.email()).min(1),
    dayOfWeek: z.coerce.number().min(0).max(6).optional(),
    dayOfMonth: z.coerce.number().min(1).max(28).optional(),
  }).optional(),
});

export async function createSavedReport(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    const data = createSchema.parse(input);
    if (!isWarehouseView(data.viewName)) {
      return { ok: false, error: { code: "UNKNOWN_VIEW", status: 422, message: "View not in allowlist." } };
    }
    buildViewQuery(data.viewName, data.queryJson as ReportQuery); // validates columns eagerly
    const row = await withAudit(
      { action: "research.saved.create", entityType: "SavedReport", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER"] },
      async (tx) => {
        const created = await tx.savedReport.create({
          data: {
            name: data.name, description: data.description ?? null, viewName: data.viewName,
            queryJson: data.queryJson as never, scheduleJson: (data.scheduleJson ?? null) as never,
            ownerId: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function runSavedReport(reportId: string, page = 1): Promise<ActionResult<{ rows: Record<string, unknown>[]; viewName: string }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    const report = await prisma.savedReport.findUniqueOrThrow({ where: { id: reportId } });
    const rows = await runViewQuery(report.viewName, report.queryJson as unknown as ReportQuery, page);
    await prisma.savedReport.update({ where: { id: reportId }, data: { lastRunAt: new Date() } });
    await writeAudit({
      actorId: actor.id, action: "research.saved.run", entityType: "SavedReport", entityId: reportId,
      after: { viewName: report.viewName, rows: rows.length },
    }).catch(() => undefined);
    return { ok: true, data: { rows, viewName: report.viewName } };
  } catch (err) { return fail(err); }
}

export async function scheduleSavedReport(reportId: string, scheduleJson: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    const parsed = createSchema.shape.scheduleJson.unwrap().parse(scheduleJson);
    const row = await withAudit(
      { action: "research.saved.schedule", entityType: "SavedReport", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER"] },
      async (tx) => {
        const updated = await tx.savedReport.update({
          where: { id: reportId },
          data: { scheduleJson: parsed as never },
          select: { id: true },
        });
        return { entityId: reportId, value: updated };
      },
    );
    void actor;
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Daily cron: email due scheduled reports as CSV. */
export async function emailScheduledReports(): Promise<{ sent: number }> {
  const now = new Date();
  const day = now.getDay();
  const dom = now.getDate();
  const reports = (await prisma.savedReport.findMany()).filter((r) => r.scheduleJson != null);
  let sent = 0;
  for (const r of reports) {
    const sched = r.scheduleJson as { cadence: string; recipients: string[]; dayOfWeek?: number; dayOfMonth?: number } | null;
    if (!sched) continue;
    const due = sched.cadence === "WEEKLY" ? (sched.dayOfWeek ?? 1) === day : (sched.dayOfMonth ?? 1) === dom;
    if (!due) continue;
    try {
      const rows = await runViewQuery(r.viewName, r.queryJson as unknown as ReportQuery, 1, 500);
      const headers = rows[0] ? Object.keys(rows[0]) : [];
      const esc = (v: unknown) => {
        const s = String(v ?? "");
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csv = [headers.join(","), ...rows.map((row) => headers.map((h) => esc(row[h])).join(","))].join("\n");
      const apiKey = process.env.RESEND_API_KEY;
      if (apiKey) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.RESEND_FROM ?? "Institutional Research <research@example.edu>",
            to: sched.recipients,
            subject: `Scheduled report: ${r.name}`,
            text: `Attached CSV report "${r.name}" (${r.viewName}).\n\n${csv.slice(0, 4000)}`,
          }),
        });
        if (!res.ok) logger.warn("scheduled report email failed", { action: "research.report.email", status: res.status });
      }
      await prisma.savedReport.update({ where: { id: r.id }, data: { lastRunAt: new Date() } });
      await writeAudit({
        actorId: null, action: "research.report.email", entityType: "SavedReport", entityId: r.id,
        after: { recipients: sched.recipients.length, rows: rows.length },
      }).catch(() => undefined);
      sent++;
    } catch (err) {
      logger.warn("scheduled report failed", { action: "research.report.email", error: String(err) });
    }
  }
  return { sent };
}

