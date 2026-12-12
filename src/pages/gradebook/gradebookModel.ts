import { parseGradeMarks } from '../../../shared/gradebook';

export const CATEGORY_LABELS: Record<string, string> = {
  ASSIGNMENT: 'Assignment',
  QUIZ: 'Quiz',
  MIDTERM: 'Midterm',
  FINAL: 'Final',
  MOCK_GED: 'Mock GED',
};

export type GradeItem = {
  id: string;
  title: string;
  category: string;
  maxMarks: number;
  date: string;
  subjectId: string | null;
  homeworkId?: string | null;
};

type Grade = { marks: number | null; comment: string | null; updatedAt: string };

export type GradeRow = {
  studentId: string;
  name: string;
  code: string;
  grades: Record<string, Grade>;
  categoryAverages: Record<string, number>;
  overall: number | null;
  letter: string | null;
  warning: boolean;
};

export type Gradebook = {
  items: GradeItem[];
  weights: Record<string, number>;
  rows: GradeRow[];
  categories: string[];
};

export type GradeDraft = { marks: string; comment: string };

export function gradeDraft(grade?: Grade): GradeDraft {
  return { marks: grade?.marks?.toString() ?? '', comment: grade?.comment ?? '' };
}

export function gradeChanges(rows: GradeRow[], item: GradeItem | undefined, drafts: Record<string, GradeDraft>) {
  const entries = [];
  const invalid = new Set<string>();
  const changed = new Set<string>();
  if (item && !item.homeworkId) {
    for (const { studentId, grades } of rows) {
      const draft = drafts[studentId];
      if (!draft) continue;
      const saved = grades[item.id];
      const marks = parseGradeMarks(draft.marks, item.maxMarks);
      const comment = draft.comment;
      if (marks === (saved?.marks ?? null) && comment === (saved?.comment ?? '')) continue;
      changed.add(studentId);
      if (marks === undefined) invalid.add(studentId);
      else entries.push({ studentId, marks, comment, expectedUpdatedAt: saved?.updatedAt ?? null });
    }
  }
  return { entries, invalid, changed };
}

export function findStudents(rows: GradeRow[], query: string) {
  const text = query.trim().toLowerCase();
  return text
    ? rows.filter((row) => [row.name, row.code].some((value) => value?.toLowerCase().includes(text)))
    : rows;
}
