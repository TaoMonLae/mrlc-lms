type AttemptState = {
  state: string;
  isCompleted?: boolean;
  gradingStatus?: string | null;
  invalidatedAt?: unknown;
};

type ResultPolicy = {
  releaseMode?: string | null;
  releaseAt?: Date | string | null;
  showScore?: boolean;
};

export function isVoidedExamAttempt(attempt: { state?: string; invalidatedAt?: unknown }) {
  return attempt.state === 'INVALIDATED' || attempt.invalidatedAt != null;
}

function isGradedAttempt(attempt: Partial<AttemptState>) {
  if (isVoidedExamAttempt(attempt) || attempt.isCompleted === false) return false;
  if (attempt.gradingStatus && attempt.gradingStatus !== 'COMPLETE') return false;
  if (!attempt.state) return attempt.isCompleted === true;
  return ['SUBMITTED', 'AUTO_SUBMITTED', 'FINALIZED', 'RELEASED'].includes(attempt.state);
}

export function isResultReleased(attempt: AttemptState, policy?: ResultPolicy | null, now = Date.now()) {
  if (!isGradedAttempt(attempt)) return false;
  switch (policy?.releaseMode ?? 'IMMEDIATE') {
    case 'IMMEDIATE': return true;
    case 'SCHEDULED': return !!policy?.releaseAt && now >= new Date(policy.releaseAt).getTime();
    case 'AFTER_GRADING': return ['FINALIZED', 'RELEASED'].includes(attempt.state) || attempt.gradingStatus === 'COMPLETE';
    default: return false;
  }
}

export function isExamScoreVisible(attempt: AttemptState & { score: number | null }, policy?: ResultPolicy | null, now = Date.now()) {
  return attempt.score != null && policy?.showScore !== false && isResultReleased(attempt, policy, now);
}

export function examAttemptTotal(attempt: { frozenContent?: unknown }, fallback?: number | null): number {
  if (Array.isArray(attempt.frozenContent) && attempt.frozenContent.length) {
    const total = attempt.frozenContent.reduce((sum, question) => sum + Number(question?.points), 0);
    if (Number.isFinite(total) && total > 0) return total;
  }
  return fallback && Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

type ScoredAttempt = AttemptState & { studentId: string; score: number | null; frozenContent?: unknown };

export function teacherExamPercentage(
  attempt: Partial<AttemptState> & { score: number | null; frozenContent?: unknown },
  totalMarks?: number | null,
) {
  if (!isGradedAttempt(attempt) || attempt.score == null || !Number.isFinite(attempt.score)) return null;
  const total = examAttemptTotal(attempt, totalMarks);
  if (!total || attempt.score < 0 || attempt.score > total) return null;
  return attempt.score / total * 100;
}

export function bestExamMarks(attempts: ScoredAttempt[], maxMarks: number, policy?: ResultPolicy | null, now = Date.now()) {
  const marks = new Map<string, number>();
  for (const attempt of attempts) {
    if (!isExamScoreVisible(attempt, policy, now) || attempt.score == null) continue;
    const total = examAttemptTotal(attempt, maxMarks);
    if (total <= 0 || !Number.isFinite(attempt.score) || attempt.score < 0 || attempt.score > total) continue;
    const score = total === maxMarks ? attempt.score : Number((attempt.score / total * maxMarks).toFixed(6));
    if (score > (marks.get(attempt.studentId) ?? -1)) marks.set(attempt.studentId, score);
  }
  return marks;
}
