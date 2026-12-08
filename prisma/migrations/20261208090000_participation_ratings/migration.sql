CREATE TABLE "ParticipationRating" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "english" INTEGER,
    "presence" INTEGER,
    "extracurricular" INTEGER,
    "respect" INTEGER,
    "cookingOverride" INTEGER,
    "cleaningOverride" INTEGER,
    "overrideReason" TEXT,
    "comment" TEXT,
    "ratedById" TEXT,
    "ratedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParticipationRating_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ParticipationRubric" (
    "criterion" TEXT NOT NULL,
    "guidance" TEXT,
    "descriptors" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParticipationRubric_pkey" PRIMARY KEY ("criterion")
);

CREATE UNIQUE INDEX "ParticipationRating_studentId_month_key" ON "ParticipationRating"("studentId", "month");

CREATE INDEX "ParticipationRating_month_idx" ON "ParticipationRating"("month");

ALTER TABLE "ParticipationRating" ADD CONSTRAINT "ParticipationRating_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ParticipationRating" ADD CONSTRAINT "ParticipationRating_score_range" CHECK (
  ("english" IS NULL OR "english" BETWEEN 1 AND 5) AND
  ("presence" IS NULL OR "presence" BETWEEN 1 AND 5) AND
  ("extracurricular" IS NULL OR "extracurricular" BETWEEN 1 AND 5) AND
  ("respect" IS NULL OR "respect" BETWEEN 1 AND 5) AND
  ("cookingOverride" IS NULL OR "cookingOverride" BETWEEN 1 AND 5) AND
  ("cleaningOverride" IS NULL OR "cleaningOverride" BETWEEN 1 AND 5)
);
