export const PARTICIPATION_CRITERIA = ['cooking', 'cleaning', 'english', 'presence', 'extracurricular', 'respect'] as const;
export type ParticipationCriterion = typeof PARTICIPATION_CRITERIA[number];
export const MANUAL_CRITERIA = ['english', 'presence', 'extracurricular', 'respect'] as const;
export type ManualCriterion = typeof MANUAL_CRITERIA[number];
export const DUTY_CRITERIA = ['cooking', 'cleaning'] as const;
export type DutyCriterion = typeof DUTY_CRITERIA[number];

export const MAX_PER_CRITERION = 5;
export const MAX_TOTAL = MAX_PER_CRITERION * PARTICIPATION_CRITERIA.length;

export const CRITERION_LABELS: Record<ParticipationCriterion, string> = {
  cooking: 'Cooking duty',
  cleaning: 'Cleaning duties',
  english: 'Speaking English',
  presence: 'Presence on campus',
  extracurricular: 'Extra-curricular',
  respect: 'Respect',
};

export const LEVEL_LABELS: Record<number, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Satisfactory',
  2: 'Needs improvement',
  1: 'Concern',
};

export const DUTY_TYPES_FOR: Record<DutyCriterion, string[]> = {
  cooking: ['COOKING'],
  cleaning: ['CLEANING', 'DISH_WASHING'],
};

export type RubricEntry = { criterion: ParticipationCriterion; guidance: string; descriptors: Record<'1' | '2' | '3' | '4' | '5', string> };

export const DEFAULT_RUBRIC: Record<ParticipationCriterion, RubricEntry> = {
  cooking: {
    criterion: 'cooking',
    guidance: 'Filled in from the duty ratings given this month. Missed or failed duties count as 1; excused duties are left out.',
    descriptors: {
      '5': 'Completes every cooking duty on time; food and kitchen are clean and safe; helps others without being asked.',
      '4': 'Completes cooking duties on time with good hygiene; needs few reminders.',
      '3': 'Completes most cooking duties; sometimes late or needs reminders about hygiene or clean-up.',
      '2': 'Often late, leaves tasks unfinished or needs close supervision.',
      '1': 'Misses cooking duties or refuses to take part.',
    },
  },
  cleaning: {
    criterion: 'cleaning',
    guidance: 'Filled in from cleaning and dish-washing duty ratings this month. Missed or failed duties count as 1; excused duties are left out.',
    descriptors: {
      '5': 'Cleans assigned areas thoroughly and on time; notices and fixes mess without being asked.',
      '4': 'Cleans assigned areas well and on time; needs few reminders.',
      '3': 'Usually cleans assigned areas; work is sometimes rushed or needs reminders.',
      '2': 'Often late or leaves cleaning incomplete; needs close supervision.',
      '1': 'Misses cleaning duties or refuses to take part.',
    },
  },
  english: {
    criterion: 'english',
    guidance: 'Score effort and use, not fluency. A new arrival who keeps trying can score 5.',
    descriptors: {
      '5': 'Chooses to speak English around campus, outside lessons too, and helps others to use it.',
      '4': 'Uses English with staff and in school activities most of the time.',
      '3': 'Uses English when asked; tries even when unsure.',
      '2': 'Rarely tries English outside lessons; avoids speaking when prompted.',
      '1': 'Refuses to try English at school.',
    },
  },
  presence: {
    criterion: 'presence',
    guidance: 'Approved leave, UNHCR, clinic and family appointments do not lower this score. Judge time away without permission.',
    descriptors: {
      '5': 'Always where they should be; follows sign-out rules; never away without permission.',
      '4': 'Nearly always present; one minor lapse such as returning late.',
      '3': 'A few lapses: back late or in the wrong place without permission.',
      '2': 'Repeatedly away or back late without permission.',
      '1': 'Often off campus without permission or ignores sign-out rules.',
    },
  },
  extracurricular: {
    criterion: 'extracurricular',
    guidance: 'Clubs, sport, events, council and volunteering. Choose Not rated if no activities were offered this month.',
    descriptors: {
      '5': 'Takes part regularly and helps lead or organise activities.',
      '4': 'Takes part regularly and willingly.',
      '3': 'Takes part sometimes, when encouraged.',
      '2': 'Rarely takes part, even when encouraged.',
      '1': 'Does not take part in any activity offered.',
    },
  },
  respect: {
    criterion: 'respect',
    guidance: 'Towards staff, other students, visitors and property, in class and on campus.',
    descriptors: {
      '5': 'Courteous to everyone; settles disagreements calmly; a positive example for others.',
      '4': 'Respectful to staff and peers almost all the time.',
      '3': 'Generally respectful; occasional rudeness, corrected when reminded.',
      '2': 'Often disrespectful to staff or peers; needs regular correction.',
      '1': 'Serious or repeated disrespect, bullying or damage to others’ property.',
    },
  },
};

export function mergeRubric(rows: Array<{ criterion: string; guidance: string | null; descriptors: unknown }>): Record<ParticipationCriterion, RubricEntry> {
  const merged = { ...DEFAULT_RUBRIC };
  for (const row of rows) {
    if (!(PARTICIPATION_CRITERIA as readonly string[]).includes(row.criterion)) continue;
    const criterion = row.criterion as ParticipationCriterion;
    const fallback = DEFAULT_RUBRIC[criterion];
    const stored = (row.descriptors && typeof row.descriptors === 'object' ? row.descriptors : {}) as Record<string, unknown>;
    const descriptors = { ...fallback.descriptors };
    for (const level of ['1', '2', '3', '4', '5'] as const) {
      if (typeof stored[level] === 'string' && (stored[level] as string).trim()) descriptors[level] = (stored[level] as string).trim();
    }
    merged[criterion] = { criterion, guidance: row.guidance?.trim() || fallback.guidance, descriptors };
  }
  return merged;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: unknown): value is string {
  return typeof value === 'string' && MONTH.test(value);
}

export function monthBounds(month: string): { start: Date; end: Date } {
  const [year, mon] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(year, mon - 1, 1)), end: new Date(Date.UTC(year, mon, 1)) };
}

export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthsBetween(from: string, to: string, limit = 24): string[] {
  if (!isMonthKey(from) || !isMonthKey(to) || from > to) return [];
  const months: string[] = [];
  for (let month = from; month <= to && months.length < limit; month = shiftMonth(month, 1)) months.push(month);
  return months;
}

export function monthLabel(month: string): string {
  const { start } = monthBounds(month);
  return start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function validScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_PER_CRITERION;
}

export type DutyRecord = { type: string; status: string; rating: number | null };
export type DutyAverage = { value: number | null; counted: number; missed: number; unrated: number };

const round1 = (value: number) => Math.round(value * 10) / 10;

export function dutyAverage(records: DutyRecord[], criterion: DutyCriterion): DutyAverage {
  const types = DUTY_TYPES_FOR[criterion];
  let total = 0;
  let counted = 0;
  let missed = 0;
  let unrated = 0;
  for (const record of records) {
    if (!types.includes(record.type)) continue;
    if (record.status === 'SKIPPED' || record.status === 'FAILED') {
      total += 1;
      counted += 1;
      missed += 1;
    } else if (record.status === 'COMPLETED') {
      if (validScore(record.rating)) {
        total += record.rating;
        counted += 1;
      } else {
        unrated += 1;
      }
    }
  }
  return { value: counted ? round1(total / counted) : null, counted, missed, unrated };
}

export type StoredRating = {
  month: string;
  english: number | null;
  presence: number | null;
  extracurricular: number | null;
  respect: number | null;
  cookingOverride: number | null;
  cleaningOverride: number | null;
  overrideReason?: string | null;
  comment?: string | null;
  ratedByName?: string | null;
  updatedAt?: Date | string | null;
};

export type MonthScores = Record<ParticipationCriterion, number | null>;

export function monthScores(rating: StoredRating | null, duty: Record<DutyCriterion, DutyAverage>): MonthScores {
  return {
    cooking: rating?.cookingOverride ?? duty.cooking.value,
    cleaning: rating?.cleaningOverride ?? duty.cleaning.value,
    english: rating?.english ?? null,
    presence: rating?.presence ?? null,
    extracurricular: rating?.extracurricular ?? null,
    respect: rating?.respect ?? null,
  };
}

export type ScoreTotal = { total: number; max: number; rated: number; percent: number | null; complete: boolean };

export function scoreTotal(scores: MonthScores): ScoreTotal {
  const values = PARTICIPATION_CRITERIA.map((criterion) => scores[criterion]).filter((value): value is number => typeof value === 'number');
  const total = round1(values.reduce((sum, value) => sum + value, 0));
  const max = values.length * MAX_PER_CRITERION;
  return { total, max, rated: values.length, percent: max ? Math.round((total / max) * 100) : null, complete: values.length === PARTICIPATION_CRITERIA.length };
}

export type PeriodSummary = {
  from: string;
  to: string;
  months: Array<{ month: string; scores: MonthScores; total: ScoreTotal; comment: string | null }>;
  averages: MonthScores;
  monthsRated: Record<ParticipationCriterion, number>;
  total: ScoreTotal;
  latestComment: { month: string; text: string; by: string | null } | null;
};

export function summarisePeriod(from: string, to: string, months: Array<{ month: string; scores: MonthScores; comment: string | null; ratedByName?: string | null }>): PeriodSummary {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const averages = {} as MonthScores;
  const monthsRated = {} as Record<ParticipationCriterion, number>;
  for (const criterion of PARTICIPATION_CRITERIA) {
    const values = sorted.map((row) => row.scores[criterion]).filter((value): value is number => typeof value === 'number');
    averages[criterion] = values.length ? round1(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
    monthsRated[criterion] = values.length;
  }
  const withComment = [...sorted].reverse().find((row) => row.comment && row.comment.trim());
  return {
    from,
    to,
    months: sorted.map((row) => ({ month: row.month, scores: row.scores, total: scoreTotal(row.scores), comment: row.comment })),
    averages,
    monthsRated,
    total: scoreTotal(averages),
    latestComment: withComment ? { month: withComment.month, text: withComment.comment!.trim(), by: withComment.ratedByName ?? null } : null,
  };
}

export function levelFor(score: number | null): string | null {
  if (score === null) return null;
  return LEVEL_LABELS[Math.min(5, Math.max(1, Math.round(score)))] ?? null;
}
