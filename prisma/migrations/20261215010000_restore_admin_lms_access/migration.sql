WITH repaired AS (
  UPDATE "User"
  SET "isExternalLearner" = false
  WHERE "role" = 'ADMIN' AND "isExternalLearner" = true
  RETURNING "id"
)
UPDATE "AuthSession"
SET "revokedAt" = CURRENT_TIMESTAMP
WHERE "userId" IN (SELECT "id" FROM repaired) AND "revokedAt" IS NULL;
