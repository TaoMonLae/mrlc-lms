CREATE INDEX IF NOT EXISTS "GeneratedDocument_studentId_type_term_status_idx"
ON "GeneratedDocument"("studentId", "type", "term", "status");

DROP INDEX IF EXISTS "GeneratedDocument_studentId_type_term_status_key";
