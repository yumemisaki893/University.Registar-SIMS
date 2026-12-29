-- Append-only enforcement for AuditLog (Postgres trigger).
-- Apply MANUALLY once after migrations (no auto-apply path in this repo):
--   psql "$DIRECT_URL" -f prisma/audit-append-only.sql
-- Guarantee: UPDATE/DELETE on "AuditLog" raise an error for every role,
-- including the app user. Dropping the trigger requires table-owner rights.

CREATE OR REPLACE FUNCTION forbid_audit_log_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only (% not permitted)', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS audit_log_append_only ON "AuditLog";

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_log_mutation();
