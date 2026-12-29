import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";

const IDENT = /^[a-z_][a-z0-9_]*$/i;

export function safeIdent(v: string): string {
  if (!IDENT.test(v)) throw Object.assign(new Error(`Invalid SQL identifier: ${v}`), { code: "INVALID_IDENTIFIER", status: 422 });
  return v;
}

export type CubeDef = {
  code: string; name: string; factDatasetCode: string;
  dimensions: Array<{ name: string; keyField: string }>;
  measures: Array<{ name: string; aggregation: string; field: string }>;
  classification: string;
};

export const FLAGSHIP_CUBES: CubeDef[] = [
  {
    code: "enrollment_cube", name: "Enrollment Cube", factDatasetCode: "vw_enrollment_term_summary", classification: "CONFIDENTIAL",
    dimensions: [
      { name: "term", keyField: "term_code" }, { name: "academicYear", keyField: "academic_year" },
      { name: "semester", keyField: "semester" }, { name: "program", keyField: "program" },
      { name: "yearLevel", keyField: "subject_year_level" },
    ],
    measures: [
      { name: "enrolledCount", aggregation: "SUM", field: "enrolled_count" },
      { name: "averageUnits", aggregation: "AVG", field: "average_units" },
      { name: "newEntrants", aggregation: "SUM", field: "new_entrants" },
      { name: "dropouts", aggregation: "SUM", field: "dropouts" },
      { name: "completions", aggregation: "SUM", field: "completions" },
    ],
  },
  {
    code: "finance_cube", name: "Finance Cube", factDatasetCode: "vw_finance_collections", classification: "CONFIDENTIAL",
    dimensions: [
      { name: "term", keyField: "term_code" }, { name: "academicYear", keyField: "academic_year" }, { name: "program", keyField: "program" },
    ],
    measures: [
      { name: "assessedTotal", aggregation: "SUM", field: "assessed" },
      { name: "collectedTotal", aggregation: "SUM", field: "collected" },
      { name: "outstanding", aggregation: "SUM", field: "outstanding" },
      { name: "collectionRate", aggregation: "AVG", field: "collection_rate" },
    ],
  },
  {
    code: "obe_cube", name: "OBE Attainment Cube", factDatasetCode: "vw_obe_attainment_cohort", classification: "INTERNAL",
    dimensions: [
      { name: "program", keyField: "program" }, { name: "academicYear", keyField: "academic_year" }, { name: "programOutcome", keyField: "outcome_code" },
    ],
    measures: [
      { name: "belowThresholdCount", aggregation: "SUM", field: "students_below_threshold" },
      { name: "attainmentAvg", aggregation: "AVG", field: "average_score_ratio" },
      { name: "mappedScoreRows", aggregation: "SUM", field: "mapped_score_rows" },
    ],
  },
  {
    code: "academic_cube", name: "Academic Grades Cube", factDatasetCode: "vw_grade_distribution", classification: "CONFIDENTIAL",
    dimensions: [
      { name: "term", keyField: "term_code" }, { name: "academicYear", keyField: "academic_year" },
      { name: "program", keyField: "program" }, { name: "subject", keyField: "subject_code" },
    ],
    measures: [
      { name: "passRate", aggregation: "AVG", field: "pass_rate" },
      { name: "averageGrade", aggregation: "AVG", field: "average_grade" },
      { name: "gradedCount", aggregation: "SUM", field: "graded_count" },
    ],
  },
];

/** Materialize cube_<code> from the fact view (CREATE OR REPLACE TABLE ... AS SELECT). */
export async function buildCube(code: string, actorId: string): Promise<{ rows: number }> {
  const cube = await prisma.olapCube.findUnique({ where: { code } });
  if (!cube) throw Object.assign(new Error(`Cube ${code} not found.`), { code: "CUBE_NOT_FOUND", status: 404 });
  const fact = safeIdent(cube.factDatasetCode);
  const table = safeIdent(`cube_${cube.code}`);
  await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "${table}"`);
  await prisma.$executeRawUnsafe(`CREATE TABLE "${table}" AS SELECT * FROM "${fact}"`);
  const [{ count }] = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT count(*)::bigint AS count FROM "${table}"`);
  await prisma.olapCube.update({ where: { id: cube.id }, data: { lastBuiltAt: new Date(), rowCount: Number(count) } });
  await writeAudit({ actorId, action: "warehouse.cube.build", entityType: "OlapCube", entityId: cube.id, after: { rows: Number(count), code } }).catch(() => undefined);
  return { rows: Number(count) };
}

export async function buildAllCubes(actorId: string): Promise<Array<{ code: string; rows: number }>> {
  const out: Array<{ code: string; rows: number }> = [];
  for (const def of FLAGSHIP_CUBES) {
    try {
      const r = await buildCube(def.code, actorId);
      out.push({ code: def.code, rows: r.rows });
    } catch { /* missing view in this env — skip */ }
  }
  return out;
}

export type CubeQuery = {
  dimensions?: string[];
  measures?: string[];
  filters?: Record<string, string | number>;
  limit?: number;
};

/** Aggregated cube query with identifier whitelisting against the cube definition. */
export async function queryCubeRows(code: string, query: CubeQuery): Promise<{ columns: string[]; rows: Array<Record<string, unknown>> }> {
  const cube = await prisma.olapCube.findUnique({ where: { code } });
  if (!cube) throw Object.assign(new Error(`Cube ${code} not found.`), { code: "CUBE_NOT_FOUND", status: 404 });
  const dims = (cube.dimensionsJson as Array<{ name: string; keyField: string }>) ?? [];
  const measures = (cube.measuresJson as Array<{ name: string; aggregation: string; field: string }>) ?? [];
  const dimByName = new Map(dims.map((d) => [d.name, safeIdent(d.keyField)]));
  const measByName = new Map(measures.map((m) => [m.name, m]));
  const selDims = (query.dimensions?.length ? query.dimensions : dims.map((d) => d.name)).filter((n) => dimByName.has(n));
  const selMeas = (query.measures?.length ? query.measures : measures.map((m) => m.name)).filter((n) => measByName.has(n));
  if (!selMeas.length) throw Object.assign(new Error("At least one valid measure is required."), { code: "VALIDATION_ERROR", status: 422 });
  const table = safeIdent(`cube_${cube.code}`);
  const selectParts = [
    ...selDims.map((n) => `"${dimByName.get(n)}" AS "${n}"`),
    ...selMeas.map((n) => {
      const m = measByName.get(n)!;
      const agg = ["SUM", "COUNT", "AVG", "MIN", "MAX"].includes(m.aggregation) ? m.aggregation : "SUM";
      return `${agg}("${safeIdent(m.field)}") AS "${n}"`;
    }),
  ];
  const where: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(query.filters ?? {})) {
    const field = dimByName.get(k);
    if (!field) continue;
    params.push(v);
    where.push(`"${field}" = $${params.length}`);
  }
  const groupBy = selDims.map((n) => `"${dimByName.get(n)}"`).join(", ");
  const limit = Math.min(5000, Math.max(1, query.limit ?? 1000));
  const sql = `SELECT ${selectParts.join(", ")} FROM "${table}"${where.length ? ` WHERE ${where.join(" AND ")}` : ""}${groupBy ? ` GROUP BY ${groupBy}` : ""} ORDER BY 1 LIMIT ${limit}`;
  const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sql, ...params);
  return { columns: [...selDims, ...selMeas], rows: JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>> };
}
