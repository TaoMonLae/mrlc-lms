import test from "node:test";
import assert from "node:assert/strict";
import {
  ageOn, attendanceWindow, dateRangeLabel, familyAccess, isResultReleased, learnerName, toExamResults, toFamilyFees,
  toStudyDays, toTeacherRoster, toTimetableSlots, utcDay,
} from "../../lib/familyPortal";

const noConsent = { learnerConsentScopes: [], learnerConsentAt: null };

test("utcDay rejects impossible calendar dates", () => {
  assert.equal(utcDay("2026-02-30"), null);
  assert.equal(utcDay("2026-11-30")?.toISOString(), "2026-11-30T00:00:00.000Z");
});

test("ageOn counts a birthday only once it has arrived", () => {
  const dob = new Date(Date.UTC(2008, 11, 1));
  assert.equal(ageOn(dob, "2026-11-30"), 17);
  assert.equal(ageOn(dob, "2026-12-01"), 18);
  assert.equal(ageOn(null, "2026-12-01"), null);
});

test("familyAccess shares everything for minors and nothing for adults until they consent", () => {
  const minor = new Date(Date.UTC(2015, 0, 1));
  const adult = new Date(Date.UTC(1990, 0, 1));
  assert.deepEqual(familyAccess(minor, noConsent).scopes, ["LEARNING", "ATTENDANCE", "FEES"]);
  assert.equal(familyAccess(null, noConsent).basis, "AGE_UNKNOWN");
  assert.deepEqual(familyAccess(adult, noConsent), { basis: "ADULT_NO_CONSENT", scopes: [], age: familyAccess(adult, noConsent).age, adultFrom: new Date(Date.UTC(2008, 0, 1)) });
  const consented = familyAccess(adult, { learnerConsentScopes: ["FEES", "ATTENDANCE"], learnerConsentAt: new Date() });
  assert.equal(consented.basis, "ADULT_CONSENT");
  assert.deepEqual(consented.scopes, ["ATTENDANCE", "FEES"]);
});

test("attendanceWindow covers exactly the reported Kuala Lumpur school days", () => {
  const start = utcDay("2026-11-02")!;
  const end = utcDay("2026-11-04")!;
  assert.deepEqual(attendanceWindow(start), { gte: new Date("2026-11-01T16:00:00Z"), lt: new Date("2026-11-02T16:00:00Z") });
  assert.deepEqual(attendanceWindow(start, end), { gte: new Date("2026-11-01T16:00:00Z"), lt: new Date("2026-11-04T16:00:00Z") });
  assert.throws(() => attendanceWindow(end, start), /Invalid absence dates/);
  assert.equal(dateRangeLabel(start, start), "2 Nov");
  assert.equal(dateRangeLabel(start, end), "2 Nov to 4 Nov");
});

test("learnerName prefers the preferred name, then full name, then student code", () => {
  assert.equal(learnerName({ preferredName: "Mi Mi", studentCode: "S1", user: { firstName: "Aye", lastName: "Mon" } }), "Mi Mi");
  assert.equal(learnerName({ preferredName: null, studentCode: "S1", user: { firstName: "Aye", lastName: "Mon" } }), "Aye Mon");
  assert.equal(learnerName({ preferredName: null, studentCode: "S1", user: null }), "S1");
});

test("toFamilyFees zeroes waived balances and folds in unpaid assignments", () => {
  const due = new Date("2026-12-01T00:00:00Z");
  const fees = toFamilyFees(
    [
      { id: "p1", description: null, amount: 100, paidAmount: 40, status: "PARTIAL", dueDate: due, paidDate: null, receiptNumber: null, currency: "MYR" },
      { id: "p2", description: "Books", amount: 50, paidAmount: 10, status: "WAIVED", dueDate: due, paidDate: null, receiptNumber: null, currency: "MYR" },
    ],
    [{ id: "a1", totalAmount: 80, outstandingAmount: 30, status: "PARTIAL", dueDate: due, feeItem: { name: "Uniform" } }],
    "THB",
  );
  assert.deepEqual(fees.map((fee) => [fee.id, fee.description, fee.paidAmount, fee.balance, fee.currency]), [
    ["p1", "School fee", 40, 60, "MYR"],
    ["p2", "Books", 0, 0, "MYR"],
    ["assignment-a1", "Uniform", 50, 30, "THB"],
  ]);
});

test("toExamResults hides unreleased and score-hidden results", () => {
  const exam = (policy: any, passMark: number | null = 50) => ({ title: "Math", type: "QUIZ", totalMarks: 80, passMark, subject: null, resultPolicy: policy });
  const attempt = (id: string, state: string, policy: any, passMark?: number | null) => ({
    id, score: 60, state, isCompleted: true, completedAt: null, submittedAt: new Date("2026-11-01T00:00:00Z"), exam: exam(policy, passMark),
  });
  const results = toExamResults([
    attempt("shown", "SUBMITTED", null),
    attempt("waiting-grading", "SUBMITTED", { releaseMode: "AFTER_GRADING", releaseAt: null }),
    attempt("score-hidden", "RELEASED", { releaseMode: "IMMEDIATE", releaseAt: null, showScore: false }),
    attempt("no-pass-mark", "FINALIZED", null, null),
  ]);
  assert.deepEqual(results.map((result) => [result.id, result.percent, result.passed]), [["shown", 75, true], ["no-pass-mark", 75, null]]);
  assert.equal(results[0].completedAt?.toISOString(), "2026-11-01T00:00:00.000Z");
  const auto = { ...attempt("auto", "AUTO_SUBMITTED", { releaseMode: "AFTER_GRADING" }), gradingStatus: "COMPLETE", frozenContent: [{ points: 100 }] };
  const familyResults = toExamResults([auto, { ...auto, invalidatedAt: new Date() }, { ...auto, state: 'PENDING_GRADING' }]);
  assert.deepEqual(familyResults.map(row => row.percent), [60]);
  assert.equal(isResultReleased({ state: "SUBMITTED", isCompleted: true }, { releaseMode: "SCHEDULED", releaseAt: new Date(1000) }, 999), false);
  assert.equal(isResultReleased({ state: "SUBMITTED", isCompleted: true }, { releaseMode: "SCHEDULED", releaseAt: new Date(1000) }, 1000), true);
});

test("toStudyDays groups activity by Kuala Lumpur day, oldest first", () => {
  const days = toStudyDays({
    lessons: [new Date("2026-11-02T17:00:00Z"), new Date("2026-11-01T01:00:00Z")],
    videos: [new Date("2026-11-02T15:00:00Z"), null],
    homework: [new Date("2026-11-01T02:00:00Z")],
  });
  assert.deepEqual(days, [
    { day: "2026-11-01", lessons: 1, videos: 0, homework: 1 },
    { day: "2026-11-02", lessons: 0, videos: 1, homework: 0 },
    { day: "2026-11-03", lessons: 1, videos: 0, homework: 0 },
  ]);
});

test("teacher roster skips inactive teachers and shows substitutes on the timetable", () => {
  const timetable = [
    { id: "t1", dayOfWeek: "MONDAY", startTime: "08:00", endTime: "09:00", subjectName: "Math", teacherName: "Nai Soe", substituteTeacherName: "Mi Thu", room: "A", status: "SUBSTITUTED" },
    { id: "t2", dayOfWeek: "MONDAY", startTime: "09:00", endTime: "10:00", subjectName: "Science", teacherName: "Mi Thu", substituteTeacherName: null, room: null, status: "ACTIVE" },
  ];
  const roster = toTeacherRoster([
    { teacher: { id: "teacher-1", specialization: "English", user: { firstName: "Nai", lastName: "Soe", isActive: true } } },
    { teacher: { id: "teacher-2", specialization: null, user: { firstName: "Old", lastName: "Teacher", isActive: false } } },
  ], timetable);
  assert.deepEqual(roster, [
    { id: "teacher-1", name: "Nai Soe", subjects: ["English", "Math"] },
    { id: "Mi Thu", name: "Mi Thu", subjects: ["Science"] },
  ]);
  assert.deepEqual(toTimetableSlots(timetable).map((slot) => [slot.teacher, slot.substituted]), [["Mi Thu", true], ["Mi Thu", false]]);
});
