import { isDateOnlyKey, schoolDateKey } from "./schoolTime";

export type ClassworkKind = "HOMEWORK" | "EXAM" | "READING" | "ACTIVITY";
export type ClassworkSource = "HOMEWORK" | "EXAM" | "RESOURCE";
export interface ClassworkItem {
  id: string;
  sourceType: ClassworkSource;
  sourceId: string;
  kind: ClassworkKind;
  title: string;
  description: string | null;
  subject: string | null;
  dueDate: string | null;
  createdAt: string;
  href: string;
  status: string;
  topicId: string | null;
  pinned: boolean;
  actionable: boolean;
  homeworkProgress?: {
    submitted: number;
    marked: number;
    needsReview: number;
    total: number;
  };
}
export interface ClassworkClass {
  id: string;
  name: string;
  level: string;
  academicYear: string;
}
export interface ClassworkPayload {
  class: ClassworkClass;
  canManage: boolean;
  topics: { id: string; title: string }[];
  items: ClassworkItem[];
}

export function resolveClassworkSelection(
  requestedClassId: string | null,
  classes: Pick<ClassworkClass, "id">[],
): string {
  if (
    requestedClassId &&
    classes.some((classroom) => classroom.id === requestedClassId)
  )
    return requestedClassId;
  return classes[0]?.id ?? "";
}

type ClassworkResourceTarget =
  | { type: "NEWS" | "EBOOK" | "COURSE"; id: string; url: string }
  | { type: "EXTERNAL"; url: string };

export function classworkResourceTarget(raw: unknown): ClassworkResourceTarget | null {
  if (typeof raw !== "string") return null;
  const url = raw.trim();
  if (!url || url.length > 2000 || /[\s\\\u0000-\u001f]/.test(url)) return null;
  const news = url.match(/^\/news\/([a-zA-Z0-9_-]+)$/);
  if (news) return { type: "NEWS", id: news[1], url };
  const book = url.match(/^\/elibrary\/([a-zA-Z0-9_-]+)\/read$/);
  if (book) return { type: "EBOOK", id: book[1], url };
  const course = url.match(
    /^\/games\/language-quest\/courses\/([a-zA-Z0-9_-]+)$/,
  );
  if (course) return { type: "COURSE", id: course[1], url };
  if (!/^https:\/\/[^/]/i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.href.length <= 2000 && !parsed.username && !parsed.password)
      return { type: "EXTERNAL", url: parsed.href };
  } catch {
    /* Only explicitly supported local reader paths are allowed. */
  }
  return null;
}

export function studentCanSeeClassworkExam(exam: {
  status: string;
  assignmentCount: number;
  assignedToStudent: boolean;
  completed: boolean;
}) {
  if (["DRAFT", "ARCHIVED"].includes(exam.status)) return false;
  if (exam.assignmentCount > 0 && !exam.assignedToStudent) return false;
  return (
    ["PUBLISHED", "ACTIVE", "SCHEDULED"].includes(exam.status) ||
    (exam.status === "CLOSED" && exam.completed)
  );
}

export function filterClasswork(
  items: ClassworkItem[],
  query: string,
  kind: string,
  topic: string,
) {
  const needle = query.trim().toLocaleLowerCase();
  return items.filter(
    (item) =>
      (!needle ||
        `${item.title} ${item.description ?? ""} ${item.subject ?? ""}`
          .toLocaleLowerCase()
          .includes(needle)) &&
      (kind === "ALL" || item.kind === kind) &&
      (topic === "all" ||
        (topic === "unfiled" ? !item.topicId : item.topicId === topic)),
  );
}

export function classworkDueDay(
  item: Pick<ClassworkItem, "kind" | "dueDate">,
): string | null {
  if (!item.dueDate) return null;
  if (item.kind === "EXAM") {
    const when = new Date(item.dueDate);
    return Number.isFinite(when.getTime()) ? schoolDateKey(when) : null;
  }
  const day = item.dueDate.slice(0, 10);
  return isDateOnlyKey(day) ? day : null;
}

export function sortClasswork(
  items: ClassworkItem[],
  mode: "topic" | "deadline" | "schedule",
) {
  if (mode === "topic") {
    return [...items].sort((a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.title.localeCompare(b.title)
    );
  }
  const rows = items.map((item) => ({
    item,
    priority: Number(mode === "deadline" && item.pinned),
    day: classworkDueDay(item),
    time: item.kind === "EXAM" && item.dueDate
      ? Date.parse(item.dueDate)
      : Number.MAX_SAFE_INTEGER,
  }));
  return rows
    .sort((a, b) =>
      b.priority - a.priority ||
      Number(!a.day) - Number(!b.day) ||
      (a.day ?? "").localeCompare(b.day ?? "") ||
      a.time - b.time ||
      a.item.title.localeCompare(b.item.title)
    )
    .map(({ item }) => item);
}
