import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Warehouse view allowlist (Phase 11). SQL lives in
 * prisma/warehouse/manual/warehouse-views.sql (applied via
 * scripts/apply-warehouse-views.ts). Dashboards read ONLY these materialized
 * views; base-table queries in dashboards are prohibited by spec rule.
 */
export const WAREHOUSE_VIEWS = [
  "vw_student_cohort",
  "vw_enrollment_term_summary",
  "vw_grade_distribution",
  "vw_obe_attainment_cohort",
  "vw_faculty_workload",
  "vw_finance_collections",
  "vw_admissions_funnel",
  "vw_retention_cohort",
  "vw_accreditation_progress",
] as const;

export type WarehouseView = (typeof WAREHOUSE_VIEWS)[number];

export function isWarehouseView(name: string): name is WarehouseView {
  return (WAREHOUSE_VIEWS as readonly string[]).includes(name);
}

/** Column allowlists per view for the saved-report query builder (no freeform SQL). */
export const VIEW_COLUMNS: Record<WarehouseView, string[]> = {
  vw_student_cohort: ["student_record_id", "student_id", "lrn", "program", "curriculum_version", "campus_id", "enrollment_year", "current_status", "current_year_level", "units_completed", "latest_gwa", "latest_audit_status", "graduation_date", "honors", "time_to_degree_years"],
  vw_enrollment_term_summary: ["term_id", "term_code", "academic_year", "semester", "program", "subject_year_level", "enrolled_count", "new_entrants", "dropouts", "completions", "average_units"],
  vw_grade_distribution: ["term_id", "term_code", "academic_year", "program", "subject_code", "graded_count", "pass_rate", "average_grade"],
  vw_obe_attainment_cohort: ["program", "academic_year", "outcome_code", "students_below_threshold", "mapped_score_rows", "average_score_ratio"],
  vw_faculty_workload: ["term_id", "term_code", "academic_year", "faculty_id", "employee_id", "department", "sections_taught", "total_units", "unique_students", "average_evaluation_rating"],
  vw_finance_collections: ["term_id", "term_code", "academic_year", "program", "assessed", "collected", "outstanding", "scholarship_coverage", "discount_impact", "collection_rate"],
  vw_admissions_funnel: ["cycle_id", "cycle_code", "program", "applications", "exam_scheduled", "exam_completed", "interviews_completed", "admitted", "offers_accepted", "conversions"],
  vw_retention_cohort: ["cohort_year", "program", "cohort_size", "retained_year_2", "retained_year_3", "retained_year_4", "graduated", "retention_rate_y2", "graduation_rate"],
  vw_accreditation_progress: ["cycle_id", "cycle_label", "program", "cycle_status", "visit_at", "total_requirements", "not_started", "in_progress", "evidence_complete_or_better", "deficient", "evidence_rows"],
};

let cachedSql: string | null = null;

export function getViewDefinition(viewName: WarehouseView): string {
  if (!cachedSql) {
    try {
      cachedSql = readFileSync(join(process.cwd(), "prisma/warehouse/manual/warehouse-views.sql"), "utf8");
    } catch {
      cachedSql = "";
    }
  }
  // Extract the CREATE MATERIALIZED VIEW block for this view (best-effort inspection).
  const marker = `CREATE MATERIALIZED VIEW ${viewName} AS`;
  const start = cachedSql.indexOf(marker);
  if (start === -1) return `(definition for ${viewName} not found in warehouse-views.sql)`;
  const end = cachedSql.indexOf(";", start);
  return cachedSql.slice(start, end + 1);
}
