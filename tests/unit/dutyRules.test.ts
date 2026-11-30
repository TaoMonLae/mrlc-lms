import test from "node:test";
import assert from "node:assert/strict";
import { completionFields, parseDutyDate, planAutoAssign, rosterStatusChange, studentDutyStatusChange } from "../../shared/dutyRules";

test("students cannot overturn a reviewed duty or complete one early", () => {
  assert.equal(studentDutyStatusChange("ASSIGNED", "IN_PROGRESS", "2026-11-30", "2026-11-30"), null);
  assert.equal(studentDutyStatusChange("IN_PROGRESS", "COMPLETED", "2026-11-29", "2026-11-30"), null);
  for (const reviewed of ["FAILED", "SKIPPED", "EXCUSED", "COMPLETED"]) {
    assert.match(studentDutyStatusChange(reviewed, "COMPLETED", "2026-11-29", "2026-11-30")!, /already been reviewed/);
  }
  assert.match(studentDutyStatusChange("ASSIGNED", "FAILED", "2026-11-29", "2026-11-30")!, /only mark/);
  assert.match(studentDutyStatusChange("IN_PROGRESS", "COMPLETED", "2026-12-01", "2026-11-30")!, /Future/);
});

test("roster status only moves forward and leaves draft through publishing", () => {
  assert.equal(rosterStatusChange("PUBLISHED", "ACTIVE"), null);
  assert.equal(rosterStatusChange("ACTIVE", "ARCHIVED"), null);
  assert.equal(rosterStatusChange("COMPLETED", "COMPLETED"), null);
  assert.ok(rosterStatusChange("PUBLISHED", "DRAFT"));
  assert.ok(rosterStatusChange("DRAFT", "PUBLISHED"));
  assert.ok(rosterStatusChange("COMPLETED", "ACTIVE"));
});

test("leaving COMPLETED removes points and completion time", () => {
  assert.equal(completionFields("COMPLETED", 5).pointsEarned, 5);
  assert.deepEqual(completionFields("FAILED", 5), { completedAt: null, pointsEarned: null });
});

test("parseDutyDate accepts only real YYYY-MM-DD days", () => {
  assert.equal(parseDutyDate("2026-09-16")?.toISOString(), "2026-09-16T00:00:00.000Z");
  assert.equal(parseDutyDate("2026-09-16T00:00+08:00"), null);
  assert.equal(parseDutyDate("2026-02-30"), null);
  assert.equal(parseDutyDate(undefined), null);
});

const students = [
  { id: "s3", studentCode: "C" },
  { id: "s1", studentCode: "A" },
  { id: "s2", studentCode: "B" },
];
const base = {
  dates: ["2026-12-07", "2026-12-08"],
  startDate: "2026-12-07",
  maxWeeklyDuties: 5,
  definitions: [{ id: "cook", requiredStudents: 2 }],
  students,
};

test("auto-assign is reproducible and never double-books", () => {
  const first = planAutoAssign({ ...base, existing: [] });
  assert.deepEqual(first, planAutoAssign({ ...base, existing: [] }));
  assert.deepEqual(first.toCreate.map((row) => `${row.date}:${row.studentId}`), [
    "2026-12-07:s1", "2026-12-07:s2", "2026-12-08:s3", "2026-12-08:s1",
  ]);
  assert.deepEqual(first.unfilled, []);
});

test("running auto-assign again tops up the roster instead of doubling teams", () => {
  const first = planAutoAssign({ ...base, existing: [] });
  const existing = first.toCreate.map((row) => ({ studentId: row.studentId, dutyDefinitionId: row.dutyDefinitionId, date: row.date }));
  assert.deepEqual(planAutoAssign({ ...base, existing }).toCreate, []);

  const partial = planAutoAssign({ ...base, existing: [{ studentId: "s1", dutyDefinitionId: "cook", date: "2026-12-07" }] });
  assert.equal(partial.toCreate.filter((row) => row.date === "2026-12-07").length, 1);
  assert.ok(!partial.toCreate.some((row) => row.date === "2026-12-07" && row.studentId === "s1"));
});

test("auto-assign respects the weekly cap including existing duties", () => {
  const plan = planAutoAssign({
    ...base,
    maxWeeklyDuties: 1,
    definitions: [{ id: "cook", requiredStudents: 1 }],
    students: [{ id: "s1", studentCode: "A" }],
    existing: [{ studentId: "s1", dutyDefinitionId: "clean", date: "2026-12-07" }],
  });
  assert.deepEqual(plan.toCreate, []);
  assert.deepEqual(plan.unfilled.map((row) => row.date), ["2026-12-07", "2026-12-08"]);
});
