BEGIN;

CREATE UNIQUE INDEX "Attendance_daily_key"
ON "Attendance"("studentId", "classId", "date")
WHERE "timetableEntryId" IS NULL;

CREATE UNIQUE INDEX "Attendance_session_key"
ON "Attendance"("studentId", "classId", "date", "timetableEntryId")
WHERE "timetableEntryId" IS NOT NULL;

ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_timetableEntryId_fkey",
ADD CONSTRAINT "Attendance_timetableEntryId_fkey" FOREIGN KEY ("timetableEntryId")
REFERENCES "TimetableEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP INDEX "Attendance_studentId_classId_date_key";

COMMIT;
