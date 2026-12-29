-- Phase 17 warehouse views (research + extension cubes). Apply after warehouse-views.sql.
DROP MATERIALIZED VIEW IF EXISTS vw_research_outputs_by_year CASCADE;
CREATE MATERIALIZED VIEW vw_research_outputs_by_year AS
SELECT
  extract(year from o.date)::int AS year,
  p."departmentId" AS department_id,
  p."projectType" AS project_type,
  o."outputType" AS output_type,
  count(*) AS output_count,
  count(*) FILTER (WHERE o."outputType" IN ('PUBLICATION')) AS publication_count,
  0::bigint AS ip_disclosure_count
FROM "ResearchOutput" o
JOIN "ResearchProject" p ON p.id = o."projectId"
GROUP BY 1, 2, 3, 4;
CREATE INDEX vw_research_outputs_by_year_ix ON vw_research_outputs_by_year (year, department_id);

DROP MATERIALIZED VIEW IF EXISTS vw_extension_beneficiaries_by_program CASCADE;
CREATE MATERIALIZED VIEW vw_extension_beneficiaries_by_program AS
SELECT
  ep.id AS program_id,
  ep.name AS program_name,
  ep."thematicArea" AS thematic_area,
  max(b.province) AS province,
  extract(year from ep."startDate")::int AS year,
  count(DISTINCT b.id) AS beneficiary_count,
  count(DISTINCT a.id) AS activity_count,
  coalesce(ep."targetBeneficiaries", 0) AS target_beneficiaries,
  count(DISTINCT b.id) AS actual_beneficiaries
FROM "ExtensionProgram" ep
LEFT JOIN "ExtensionBeneficiary" b ON b."programId" = ep.id
LEFT JOIN "ExtensionActivity" a ON a."programId" = ep.id
GROUP BY ep.id, ep.name, ep."thematicArea", year, ep."targetBeneficiaries";
CREATE INDEX vw_extension_beneficiaries_by_program_ix ON vw_extension_beneficiaries_by_program (program_id, year);
