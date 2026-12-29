-- Phase 11 warehouse materialized views.
-- Apply manually / via scripts/apply-warehouse-views.ts (not part of migrate deploy,
-- because REFRESH CONCURRENTLY requires pre-existing indexes handled here idempotently).
-- Re-runnable: drops and recreates each view.

DROP MATERIALIZED VIEW IF EXISTS vw_student_cohort CASCADE;
CREATE MATERIALIZED VIEW vw_student_cohort AS
SELECT
  s.id AS student_record_id,
  s."studentId" AS student_id,
  s.lrn,
  s.program,
  s."curriculumVersion" AS curriculum_version,
  s."campusId" AS campus_id,
  split_part(s."studentId", '-', 1)::int AS enrollment_year,
  s.status AS current_status,
  s."yearLevel" AS current_year_level,
  (SELECT count(*) FROM "Enrollment" e WHERE e."studentId" = s.id AND e."softDeleted" = false AND e.status = 'COMPLETED') AS units_completed,
  da.gwa AS latest_gwa,
  da.status AS latest_audit_status,
  al."graduatedAt" AS graduation_date,
  al.honors,
  CASE WHEN al.id IS NOT NULL THEN EXTRACT(YEAR FROM age(al."graduatedAt", s."createdAt")) END AS time_to_degree_years,
  (SELECT min(t."startDate") FROM "Enrollment" e JOIN "Term" t ON t.id = e."termId" WHERE e."studentId" = s.id) AS first_term_enrolled,
  (SELECT max(t."endDate") FROM "Enrollment" e JOIN "Term" t ON t.id = e."termId" WHERE e."studentId" = s.id AND e."softDeleted" = false) AS last_term_enrolled,
  s."createdAt" AS created_at
FROM "Student" s
LEFT JOIN LATERAL (
  SELECT * FROM "DegreeAudit" d WHERE d."studentId" = s.id ORDER BY d."computedAt" DESC LIMIT 1
) da ON true
LEFT JOIN "AlumniRecord" al ON al."studentId" = s.id
WHERE s."softDeleted" = false;
CREATE UNIQUE INDEX vw_student_cohort_pk ON vw_student_cohort (student_record_id);

DROP MATERIALIZED VIEW IF EXISTS vw_enrollment_term_summary CASCADE;
CREATE MATERIALIZED VIEW vw_enrollment_term_summary AS
SELECT
  t.id AS term_id,
  t.code AS term_code,
  t."academicYear" AS academic_year,
  t.semester,
  s.program,
  sub."yearLevel" AS subject_year_level,
  count(*) FILTER (WHERE e.status = 'ENROLLED') AS enrolled_count,
  count(*) FILTER (WHERE e.status = 'ENROLLED' AND e."enrolledAt" >= t."startDate" AND e."enrolledAt" < t."startDate" + interval '60 days') AS new_entrants,
  count(*) FILTER (WHERE e.status = 'DROPPED') AS dropouts,
  count(*) FILTER (WHERE e.status = 'COMPLETED') AS completions,
  avg(sub.units) AS average_units
FROM "Enrollment" e
JOIN "Term" t ON t.id = e."termId"
JOIN "Section" sec ON sec.id = e."sectionId"
JOIN "Subject" sub ON sub.id = sec."subjectId"
JOIN "Student" s ON s.id = e."studentId"
WHERE e."softDeleted" = false
GROUP BY t.id, t.code, t."academicYear", t.semester, s.program, sub."yearLevel";
CREATE INDEX vw_enrollment_term_summary_ix ON vw_enrollment_term_summary (academic_year, program);

DROP MATERIALIZED VIEW IF EXISTS vw_grade_distribution CASCADE;
CREATE MATERIALIZED VIEW vw_grade_distribution AS
SELECT
  t.id AS term_id,
  t.code AS term_code,
  t."academicYear" AS academic_year,
  sub.program,
  sub.code AS subject_code,
  count(*) AS graded_count,
  count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric <= 3.0 AND e.grade::numeric > 0) AS passing_count,
  CASE WHEN count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$') > 0
       THEN count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric <= 3.0)::numeric
            / count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$') END AS pass_rate,
  avg(e.grade::numeric) FILTER (WHERE e.grade ~ '^[0-9.]+$') AS average_grade,
  count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric < 1.75) AS bucket_1_0_1_75,
  count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric >= 1.75 AND e.grade::numeric < 2.25) AS bucket_1_75_2_25,
  count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric >= 2.25 AND e.grade::numeric <= 3.0) AS bucket_2_25_3_0,
  count(*) FILTER (WHERE e.grade ~ '^[0-9.]+$' AND e.grade::numeric > 3.0) AS bucket_above_3_0,
  count(*) FILTER (WHERE e.grade = '5.0' OR e.grade = 'INC' OR e.grade = 'DRP') AS bucket_fail_special
FROM "Enrollment" e
JOIN "Term" t ON t.id = e."termId"
JOIN "Section" sec ON sec.id = e."sectionId"
JOIN "Subject" sub ON sub.id = sec."subjectId"
WHERE e."softDeleted" = false AND e.grade IS NOT NULL AND e."gradeApproved" = true
GROUP BY t.id, t.code, t."academicYear", sub.program, sub.code;
CREATE INDEX vw_grade_distribution_ix ON vw_grade_distribution (academic_year, program);

DROP MATERIALIZED VIEW IF EXISTS vw_obe_attainment_cohort CASCADE;
CREATE MATERIALIZED VIEW vw_obe_attainment_cohort AS
-- Program-outcome exposure counts from assessed scores: each AssessmentScore whose
-- course outcomes (Assessment.outcomeMappingsJson) map (via Subject.outcomeMappingsJson)
-- to program outcomes counts once per mapped PO. students_below_threshold counts
-- distinct students with at least one mapped score below 60% of max (proxy threshold;
-- authoritative attainment remains Phase 6 computeOutcomeAttainment).
SELECT
  s.program,
  t."academicYear" AS academic_year,
  po.value AS outcome_code,
  count(DISTINCT s.id) FILTER (WHERE sc."rawScore" IS NOT NULL AND a."maxScore" > 0 AND sc."rawScore" < 0.6 * a."maxScore") AS students_below_threshold,
  count(*) AS mapped_score_rows,
  avg(sc."rawScore" / NULLIF(a."maxScore", 0)) AS average_score_ratio
FROM "AssessmentScore" sc
JOIN "Assessment" a ON a.id = sc."assessmentId"
JOIN "Section" sec ON sec.id = a."sectionId"
JOIN "Term" t ON t.id = sec."termId"
JOIN "Subject" sub ON sub.id = sec."subjectId"
JOIN "Student" s ON s.id = sc."studentId"
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(sub."outcomeMappingsJson") = 'array' THEN sub."outcomeMappingsJson" ELSE '[]'::jsonb END
) AS m
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(m -> 'programOutcomes') = 'array' THEN (m -> 'programOutcomes') ELSE '[]'::jsonb END
) AS po(value)
WHERE jsonb_typeof(a."outcomeMappingsJson") = 'array'
  AND (a."outcomeMappingsJson" ? (m ->> 'courseOutcome'))
GROUP BY s.program, t."academicYear", po.value;
CREATE INDEX vw_obe_attainment_cohort_ix ON vw_obe_attainment_cohort (program, academic_year);

DROP MATERIALIZED VIEW IF EXISTS vw_faculty_workload CASCADE;
CREATE MATERIALIZED VIEW vw_faculty_workload AS
SELECT
  t.id AS term_id,
  t.code AS term_code,
  t."academicYear" AS academic_year,
  f.id AS faculty_id,
  f."employeeId" AS employee_id,
  f.department,
  count(DISTINCT sec.id) AS sections_taught,
  coalesce(sum(sub.units), 0) AS total_units,
  count(DISTINCT e."studentId") AS unique_students,
  (SELECT avg(fer."overallRating") FROM "FacultyEvaluationResponse" fer
     JOIN "Section" s2 ON s2.id = fer."sectionId"
    WHERE fer."facultyId" = f.id AND s2."termId" = t.id) AS average_evaluation_rating
FROM "Faculty" f
JOIN "Section" sec ON sec."facultyId" = f.id
JOIN "Term" t ON t.id = sec."termId"
JOIN "Subject" sub ON sub.id = sec."subjectId"
LEFT JOIN "Enrollment" e ON e."sectionId" = sec.id AND e."softDeleted" = false
GROUP BY t.id, t.code, t."academicYear", f.id, f."employeeId", f.department;
CREATE INDEX vw_faculty_workload_ix ON vw_faculty_workload (academic_year, faculty_id);

DROP MATERIALIZED VIEW IF EXISTS vw_finance_collections CASCADE;
CREATE MATERIALIZED VIEW vw_finance_collections AS
SELECT
  t.id AS term_id,
  t.code AS term_code,
  t."academicYear" AS academic_year,
  s.program,
  sum(fa."totalAssessed") AS assessed,
  sum(fa."amountPaid") AS collected,
  sum(fa.balance) AS outstanding,
  sum(fa."scholarshipAmount") AS scholarship_coverage,
  sum(fa."discountAmount") AS discount_impact,
  CASE WHEN sum(fa."totalAssessed") > 0 THEN sum(fa."amountPaid") / sum(fa."totalAssessed") END AS collection_rate
FROM "FeeAssessment" fa
JOIN "Term" t ON t.id = fa."termId"
JOIN "Student" s ON s.id = fa."studentId"
GROUP BY t.id, t.code, t."academicYear", s.program;
CREATE INDEX vw_finance_collections_ix ON vw_finance_collections (academic_year, program);

DROP MATERIALIZED VIEW IF EXISTS vw_admissions_funnel CASCADE;
CREATE MATERIALIZED VIEW vw_admissions_funnel AS
SELECT
  c.id AS cycle_id,
  c.code AS cycle_code,
  a.program,
  count(*) AS applications,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "EntranceExamSchedule" es WHERE es."applicationId" = a.id)) AS exam_scheduled,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "EntranceExamScore" xs WHERE xs."applicationId" = a.id)) AS exam_completed,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Interview" iv WHERE iv."applicationId" = a.id AND iv.status = 'COMPLETED')) AS interviews_completed,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "AdmissionDecision" d WHERE d."applicationId" = a.id AND d.decision IN ('ADMIT','CONDITIONAL_ADMIT') AND d."revokedAt" IS NULL)) AS admitted,
  count(*) FILTER (WHERE o."acceptedAt" IS NOT NULL) AS offers_accepted,
  count(*) FILTER (WHERE a.status = 'CONVERTED') AS conversions
FROM "Application" a
JOIN "ApplicationCycle" c ON c.id = a."cycleId"
LEFT JOIN "Offer" o ON o."applicationId" = a.id
GROUP BY c.id, c.code, a.program;
CREATE INDEX vw_admissions_funnel_ix ON vw_admissions_funnel (cycle_code, program);

DROP MATERIALIZED VIEW IF EXISTS vw_retention_cohort CASCADE;
CREATE MATERIALIZED VIEW vw_retention_cohort AS
WITH cohort AS (
  SELECT split_part(s."studentId", '-', 1)::int AS cohort_year, s.program, s.id AS student_id, s.status
  FROM "Student" s WHERE s."softDeleted" = false
),
enrolled_years AS (
  SELECT DISTINCT e."studentId", date_part('year', t."startDate")::int AS yr
  FROM "Enrollment" e JOIN "Term" t ON t.id = e."termId"
  WHERE e."softDeleted" = false AND e.status IN ('ENROLLED','COMPLETED','PENDING')
)
SELECT
  c.cohort_year,
  c.program,
  count(*) AS cohort_size,
  count(*) FILTER (WHERE ey.yr >= c.cohort_year + 1) AS retained_year_2,
  count(*) FILTER (WHERE ey.yr >= c.cohort_year + 2) AS retained_year_3,
  count(*) FILTER (WHERE ey.yr >= c.cohort_year + 3) AS retained_year_4,
  count(*) FILTER (WHERE c.status = 'GRADUATED') AS graduated,
  CASE WHEN count(*) > 0 THEN count(*) FILTER (WHERE ey.yr >= c.cohort_year + 1)::numeric / count(*) END AS retention_rate_y2,
  CASE WHEN count(*) > 0 THEN count(*) FILTER (WHERE c.status = 'GRADUATED')::numeric / count(*) END AS graduation_rate
FROM cohort c
LEFT JOIN enrolled_years ey ON ey."studentId" = c.student_id AND ey.yr >= c.cohort_year + 1
GROUP BY c.cohort_year, c.program;
CREATE INDEX vw_retention_cohort_ix ON vw_retention_cohort (cohort_year, program);

DROP MATERIALIZED VIEW IF EXISTS vw_accreditation_progress CASCADE;
CREATE MATERIALIZED VIEW vw_accreditation_progress AS
SELECT
  cy.id AS cycle_id,
  cy."cycleLabel" AS cycle_label,
  cy.program,
  cy.status AS cycle_status,
  cy."visitAt" AS visit_at,
  (cy."visitAt" - now()) AS days_to_visit,
  count(cr.id) AS total_requirements,
  count(*) FILTER (WHERE cr.status = 'NOT_STARTED') AS not_started,
  count(*) FILTER (WHERE cr.status = 'IN_PROGRESS') AS in_progress,
  count(*) FILTER (WHERE cr.status IN ('EVIDENCE_COMPLETE','READY_FOR_REVIEW','REVIEWED')) AS evidence_complete_or_better,
  count(*) FILTER (WHERE cr.status = 'DEFICIENT') AS deficient,
  count(ev.id) AS evidence_rows
FROM "AccreditationCycle" cy
LEFT JOIN "AccreditationCycleRequirement" cr ON cr."cycleId" = cy.id
LEFT JOIN "AccreditationEvidence" ev ON ev."cycleRequirementId" = cr.id AND ev."isArchived" = false
GROUP BY cy.id, cy."cycleLabel", cy.program, cy.status, cy."visitAt";
CREATE INDEX vw_accreditation_progress_ix ON vw_accreditation_progress (cycle_status);
