import assert from "node:assert/strict";
import test from "node:test";
import {
  homeworkDueDay,
  homeworkMarksConflict,
  homeworkOnTime,
  homeworkReviewConflict,
  homeworkSubmissionMatches,
  parseHomeworkMaxMarks,
  parseHomeworkScore,
  studentHomeworkHref,
} from "../../shared/homework";

test("homework is on time through the entire school due date", () => {
  const due = new Date("2026-12-31T00:00:00.000Z");
  const start = new Date("2026-12-30T16:00:00.000Z");
  const last = new Date("2026-12-31T15:59:59.999Z");
  const following = new Date("2026-12-31T16:00:00.000Z");
  assert.deepEqual(homeworkDueDay(start), due);
  assert.deepEqual(homeworkDueDay(last), due);
  assert.equal(homeworkOnTime(last, due), true);
  assert.equal(homeworkOnTime(following, due), false);
  assert.equal(homeworkDueDay(following).toISOString(), "2027-01-01T00:00:00.000Z");
});

test("homework scores preserve zero and reject values that coerce to a number", () => {
  assert.equal(parseHomeworkScore("0"), 0);
  assert.equal(parseHomeworkScore(0), 0);
  assert.equal(parseHomeworkScore(" 8.5 "), 8.5);
  for (const value of [null, undefined, "", "  "]) assert.equal(parseHomeworkScore(value), null);
  for (const value of [true, false, [], [1], {}, "no", NaN, Infinity, -0.5]) {
    assert.equal(parseHomeworkScore(value), undefined);
    assert.equal(parseHomeworkMaxMarks(value), undefined);
  }
});

test("existing scores, including zero, keep their grading scale before and after sync", () => {
  assert.equal(homeworkMarksConflict(null, null, false), null);
  assert.match(homeworkMarksConflict(null, 0, false)!, /scored/);
  assert.match(homeworkMarksConflict(null, null, true)!, /gradebook/);
  assert.match(homeworkMarksConflict(8, 8.5, false)!, /8.5/);
  assert.equal(homeworkMarksConflict(8.5, 8.5, true), null);
});

test("a stale hand-in or review cannot overwrite a newer submission", () => {
  const submission = { updatedAt: new Date("2026-10-12T00:00:00.001Z") };
  const latest = submission.updatedAt.toISOString();
  const stale = "2026-10-12T00:00:00.000Z";
  assert.equal(homeworkSubmissionMatches(null, null), true);
  assert.equal(homeworkSubmissionMatches(undefined, submission), true);
  assert.equal(homeworkSubmissionMatches(null, submission), false);
  assert.equal(homeworkSubmissionMatches(stale, submission), false);
  assert.equal(homeworkSubmissionMatches(latest, submission), true);
  assert.match(homeworkReviewConflict("MARKED", "OPEN", submission, stale)!, /changed/);
  assert.match(homeworkReviewConflict("MARKED", "OPEN", null, latest)!, /changed/);
});

test("teachers can mark paper work, but revisions need an open assignment and existing work", () => {
  const submission = { updatedAt: new Date() };
  assert.equal(homeworkReviewConflict("MARKED", "OPEN", null, null), null);
  assert.equal(homeworkReviewConflict("MARKED", "CLOSED", null, null), null);
  assert.equal(homeworkReviewConflict("REDO", "OPEN", submission, undefined), null);
  assert.match(homeworkReviewConflict("REDO", "OPEN", null, null)!, /no submission/);
  assert.match(homeworkReviewConflict("REDO", "CLOSED", submission, undefined)!, /Reopen/);
});

test("homework notifications open the assignment even when it has left To do", () => {
  assert.equal(studentHomeworkHref("id&view=all"), "/student/homework?assignment=id%26view%3Dall");
});
