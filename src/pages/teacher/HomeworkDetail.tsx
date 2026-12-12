import { useEffect, useMemo, useRef, useState } from "react";
import { HomeworkFileLink } from "../../components/homework/HomeworkFileLink";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Lock,
  LockOpen,
  Newspaper,
  Paperclip,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiError, apiGet, apiSend, authHeaders } from "../../lib/api";
import { displayDeadline } from "../../lib/workDeadlines";
import { SCHOOL_TIME_ZONE, schoolDateKey } from "../../../shared/schoolTime";
import {
  formatHomeworkFileSize,
  isHomeworkImage,
  type HomeworkUploadedFile,
} from "../../lib/homeworkMedia";
import { homeworkCsv, homeworkReviewDraft } from "../../lib/homeworkWorkspace";
import {
  HOMEWORK_MAX_MARKS,
  homeworkMarksConflict,
  parseHomeworkMaxMarks,
  parseHomeworkScore,
} from "../../../shared/homework";
import { HomeworkMasthead } from "../../components/homework/HomeworkWorkspace";
import "./homeworkDetail.css";

interface Submission {
  id: string;
  studentId: string;
  text?: string | null;
  attachmentUrl?: string | null;
  submittedAt: string;
  updatedAt?: string;
  status: "SUBMITTED" | "MARKED" | "REDO";
  score?: number | null;
  feedback?: string | null;
  attachments?: HomeworkUploadedFile[];
}

const rosterLabels = {
  SUBMITTED: "Needs review",
  REDO: "Changes requested",
  MISSING: "Missing",
  MARKED: "Marked",
};

type RosterStatus = keyof typeof rosterLabels;
type Student = Detail["class"]["students"][number];
type RosterState = {
  classId?: string;
  studentQuery?: string;
  studentFilter?: RosterStatus | "all";
};

function studentName(student: Student) {
  return (
    `${student.user?.firstName ?? ""} ${student.user?.lastName ?? ""}`.trim() ||
    student.studentCode
  );
}

function assignmentRoster(data: Detail | null) {
  const submissions = new Map(data?.submissions.map((s) => [s.studentId, s]));
  const groups: Record<RosterStatus, Student[]> = {
    SUBMITTED: [],
    REDO: [],
    MISSING: [],
    MARKED: [],
  };
  for (const student of data?.class.students ?? []) {
    groups[submissions.get(student.id)?.status ?? "MISSING"].push(student);
  }
  groups.SUBMITTED.sort((a, b) =>
    submissions
      .get(a.id)!
      .submittedAt.localeCompare(submissions.get(b.id)!.submittedAt),
  );
  return { submissions, groups };
}

interface Detail {
  id: string;
  title: string;
  instructions?: string | null;
  attachmentUrl?: string | null;
  dueDate: string;
  maxMarks: number | null;
  status: string;
  gradeItemId?: string | null;
  subject?: { id: string; name: string } | null;
  class: {
    id: string;
    name: string;
    students: {
      id: string;
      studentCode: string;
      user?: { firstName?: string; lastName?: string } | null;
    }[];
  };
  submissions: Submission[];
}

function filesForSubmission(
  submission: Submission | null,
): HomeworkUploadedFile[] {
  if (!submission) return [];
  const files = [...(submission.attachments ?? [])];
  if (
    submission.attachmentUrl &&
    !files.some((file) => file.url === submission.attachmentUrl)
  ) {
    files.unshift({
      url: submission.attachmentUrl,
      originalName:
        submission.attachmentUrl.split("/").pop() || "Submitted attachment",
      mimeType: "",
      size: 0,
    });
  }
  return files;
}

export default function HomeworkDetail() {
  const { id, studentId: routeStudentId } = useParams();
  const reviewing = Boolean(routeStudentId);
  const navigate = useNavigate();
  const location = useLocation();
  const context = location.state as RosterState | null;
  const request = useRef<AbortController | null>(null);
  const marking = useRef(false);
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<ReturnType<
    typeof homeworkReviewDraft
  > | null>(null);
  const scoreField = useRef<HTMLInputElement>(null);
  const marksField = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"mark" | "advance" | "redo" | null>(null);
  const [conflict, setConflict] = useState("");
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<
    "status" | "sync" | "delete" | null
  >(null);
  const [studentQuery, setStudentQuery] = useState(context?.studentQuery ?? "");
  const [studentFilter, setStudentFilter] = useState<RosterStatus | "all">(
    context?.studentFilter ?? "all",
  );
  const rosterState = {
    classId: context?.classId,
    studentQuery,
    studentFilter,
  };
  const { submissions, groups } = useMemo(() => assignmentRoster(data), [data]);
  const reviewStudentId = routeStudentId ?? null;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState("");
  useEffect(() => {
    setPreviewUrl(null);
    document.getElementById("main-content")?.scrollTo(0, 0);
  }, [routeStudentId]);
  const [editForm, setEditForm] = useState({
    title: "",
    subjectId: "",
    dueDate: "",
    maxMarks: "",
    instructions: "",
  });

  const load = () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError("");
    apiGet<Detail>(`/api/homework/${id}`, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e: any) => {
        if (controller.signal.aborted) return;
        const message = e?.message || "Failed to load homework";
        setLoadError(message);
        setData(null);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  };
  useEffect(() => {
    load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [id]);
  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    apiGet<typeof subjects>("/api/subjects", { signal: controller.signal })
      .then(setSubjects)
      .catch((error) => {
        if (!controller.signal.aborted)
          toast.error(error.message || "Failed to load subjects");
      });
    return () => controller.abort();
  }, [editing]);

  const startEdit = () => {
    if (!data) return;
    setEditForm({
      title: data.title,
      subjectId: data.subject?.id ?? "",
      dueDate: data.dueDate.slice(0, 10),
      maxMarks: data.maxMarks != null ? String(data.maxMarks) : "",
      instructions: data.instructions ?? "",
    });
    setEditing(true);
  };

  const highestScore =
    data?.submissions.reduce<number | null>(
      (highest, sub) =>
        sub.status === "MARKED" && sub.score != null
          ? Math.max(highest ?? 0, sub.score)
          : highest,
      null,
    ) ?? null;
  const marksRequired = Boolean(data?.gradeItemId) || highestScore !== null;

  const saveEdit = async () => {
    if (saving) return;
    if (marksField.current?.validity.badInput) {
      marksField.current.reportValidity();
      return;
    }
    if (!editForm.title.trim() || !editForm.dueDate) {
      toast.error("Title and due date are required");
      return;
    }
    const maxMarks = parseHomeworkMaxMarks(editForm.maxMarks);
    if (maxMarks === undefined) {
      toast.error(
        `Max marks must be greater than 0 and no more than ${HOMEWORK_MAX_MARKS.toLocaleString()}`,
      );
      return;
    }
    const error = homeworkMarksConflict(
      maxMarks,
      highestScore,
      Boolean(data?.gradeItemId),
    );
    if (error) {
      toast.error(error);
      return;
    }
    setSaving(true);
    try {
      await apiSend(`/api/homework/${id}`, "PUT", {
        title: editForm.title,
        subjectId: editForm.subjectId || null,
        dueDate: editForm.dueDate,
        maxMarks,
        instructions: editForm.instructions || null,
      });
      if (!request.current) return;
      toast.success("Homework updated");
      setEditing(false);
      load();
    } catch (e: any) {
      if (request.current)
        toast.error(e.message || "Failed to update homework");
    } finally {
      setSaving(false);
    }
  };

  const subFor = (studentId: string) => submissions.get(studentId) ?? null;
  const reviewStudents = data?.class.students ?? [];
  const reviewIndex = reviewStudents.findIndex(
    (student) => student.id === reviewStudentId,
  );
  const reviewStudent = reviewStudents[reviewIndex];
  const reviewSubmission = reviewStudent ? subFor(reviewStudent.id) : null;
  const reviewFiles = filesForSubmission(reviewSubmission);
  const reviewFile =
    reviewFiles.find((file) => file.url === previewUrl) ?? reviewFiles[0];
  const savedDraft = homeworkReviewDraft(reviewSubmission);
  const reviewDraft = draft ?? savedDraft;
  const nextStudent = groups.SUBMITTED.find(
    (student) => student.id !== reviewStudentId,
  );

  const hasChanges = Boolean(
    draft &&
    (draft.feedback !== savedDraft.feedback ||
      draft.score !== savedDraft.score),
  );
  const canLeave = () =>
    !marking.current &&
    !saving &&
    !actionBusy &&
    (!hasChanges || confirm("Leave without saving your feedback changes?")) &&
    (!editing || confirm("Discard your assignment edits?"));

  const openReview = (studentId: string) => {
    if (canLeave())
      navigate(`/teacher/homework/${id}/review/${studentId}`, {
        state: rosterState,
      });
  };

  const mark = async (status: "MARKED" | "REDO", advance = false) => {
    if (!data || !reviewStudent || marking.current || conflict) return;
    if (status === "REDO" && (data.status !== "OPEN" || !reviewSubmission))
      return;
    if (status === "MARKED" && scoreField.current?.validity.badInput) {
      scoreField.current.reportValidity();
      return;
    }
    if (status === "REDO" && !reviewDraft.feedback.trim()) {
      toast.error("Add feedback explaining what the student should change");
      return;
    }
    const score =
      status === "MARKED" ? parseHomeworkScore(reviewDraft.score) : null;
    if (score === undefined) {
      toast.error("Enter a valid score of 0 or more");
      return;
    }
    if (score != null && data.maxMarks != null && score > data.maxMarks) {
      toast.error(`Score cannot exceed ${data.maxMarks}`);
      return;
    }
    marking.current = true;
    setBusy(advance ? "advance" : status === "REDO" ? "redo" : "mark");
    try {
      await apiSend(`/api/homework/${id}/mark`, "POST", {
        studentId: reviewStudent.id,
        status,
        score,
        feedback: reviewDraft.feedback || null,
        expectedSubmissionUpdatedAt: reviewSubmission?.updatedAt ?? null,
      });
      if (!request.current) return;
      toast.success(
        advance && !nextStudent
          ? "Review queue complete"
          : status === "MARKED"
            ? "Marked"
            : "Changes requested",
      );
      setDraft(null);
      if (advance) {
        navigate(
          nextStudent
            ? `/teacher/homework/${id}/review/${nextStudent.id}`
            : `/teacher/homework/${id}`,
          { state: rosterState },
        );
      } else load();
    } catch (e: any) {
      if (!request.current) return;
      if (e instanceof ApiError && e.status === 409) setConflict(e.message);
      else toast.error(e.message || "Failed to mark");
    } finally {
      marking.current = false;
      setBusy(null);
    }
  };

  const toggleClosed = async () => {
    if (!data) return;
    setActionBusy("status");
    try {
      await apiSend(`/api/homework/${id}`, "PUT", {
        status: data.status === "CLOSED" ? "OPEN" : "CLOSED",
      });
      if (!request.current) return;
      toast.success(
        data.status === "CLOSED"
          ? "Reopened for submissions"
          : "Closed to new submissions",
      );
      load();
    } catch (e: any) {
      toast.error(e.message || "Failed");
    } finally {
      setActionBusy(null);
    }
  };

  const syncGradebook = async () => {
    setActionBusy("sync");
    try {
      const r = await apiSend<{ count: number }>(
        `/api/homework/${id}/sync-gradebook`,
        "POST",
      );
      if (!request.current) return;
      toast.success(
        `${r.count} ${r.count === 1 ? "score" : "scores"} synced to the gradebook`,
      );
      load();
    } catch (e: any) {
      toast.error(e.message || "Failed to sync");
    } finally {
      setActionBusy(null);
    }
  };

  const remove = async () => {
    if (!confirm("Delete this homework and all its submissions?")) return;
    setActionBusy("delete");
    try {
      await apiSend(`/api/homework/${id}`, "DELETE");
      if (!request.current) return;
      toast.success("Homework deleted");
      navigate("/teacher/homework", {
        state: { classId: context?.classId },
        replace: true,
      });
    } catch (e: any) {
      toast.error(e.message || "Failed to delete");
      setActionBusy(null);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setPreviewBlob(null);
    setPreviewError("");
    if (reviewFile) {
      fetch(reviewFile.url, {
        headers: authHeaders(),
        signal: controller.signal,
        mode: "same-origin",
      })
        .then(async (response) => {
          if (!response.ok)
            throw new Error(
              "Could not load this document. Try downloading it instead.",
            );
          return response.blob();
        })
        .then((blob) => {
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(blob);
          setPreviewBlob(objectUrl);
        })
        .catch((error) => {
          if (!controller.signal.aborted) setPreviewError(error.message);
        });
    }
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [reviewFile?.url]);
  useEffect(() => {
    if (!hasChanges && !editing && !busy && !saving) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [hasChanges, editing, busy, saving]);

  if (loading)
    return (
      <p
        role="status"
        className="py-14 text-center text-sm text-muted-foreground"
      >
        Loading homework…
      </p>
    );
  if (!data)
    return (
      <div className="py-14 text-center text-sm text-muted-foreground">
        <p role="alert">{loadError || "Homework not found."}</p>
        <Link to="/teacher/homework" className="mt-3 inline-block underline">
          Back to Homework
        </Link>
        {loadError && (
          <Button variant="outline" size="sm" className="mt-3" onClick={load}>
            Try again
          </Button>
        )}
      </div>
    );

  const firstPending = groups.SUBMITTED[0];
  if (
    !reviewing &&
    new URLSearchParams(location.search).get("review") === "pending"
  ) {
    return (
      <Navigate
        to={
          firstPending
            ? `/teacher/homework/${id}/review/${firstPending.id}`
            : `/teacher/homework/${id}`
        }
        state={rosterState}
        replace
      />
    );
  }

  const scoredCount = groups.MARKED.filter(
    (student) => subFor(student.id)?.score != null,
  ).length;
  const statuses = Object.keys(rosterLabels) as RosterStatus[];
  const query = studentQuery.trim().toLowerCase();
  const visibleGroups = statuses
    .filter((status) => studentFilter === "all" || status === studentFilter)
    .map((status) => ({
      status,
      students: query
        ? groups[status].filter((student) =>
            `${studentName(student)} ${student.studentCode}`
              .toLowerCase()
              .includes(query),
          )
        : groups[status],
    }))
    .filter(({ students }) => students.length > 0);
  const visibleCount = visibleGroups.reduce(
    (sum, group) => sum + group.students.length,
    0,
  );
  const pendingCount = groups.SUBMITTED.length;
  const queueAction =
    Boolean(nextStudent) || reviewSubmission?.status === "SUBMITTED";
  const readOnly = busy !== null || Boolean(conflict);
  const closed = data.status !== "OPEN";
  const backState = reviewing ? rosterState : { classId: context?.classId };
  const assignmentPath = `/teacher/homework/${id}`;
  const editLocked = saving || actionBusy !== null;

  const moveReview = (direction: -1 | 1) => {
    if (busy || !reviewStudents.length) return;
    const nextIndex =
      reviewIndex < 0
        ? 0
        : (reviewIndex + direction + reviewStudents.length) %
          reviewStudents.length;
    openReview(reviewStudents[nextIndex].id);
  };

  return (
    <div className="hw-workspace hw-detail">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 mb-2 text-muted-foreground"
          role="link"
          disabled={editLocked || busy !== null}
          render={
            <Link
              to={reviewing ? assignmentPath : "/teacher/homework"}
              state={backState}
              onClick={(event) => {
                if (!canLeave()) event.preventDefault();
              }}
            />
          }
          nativeButton={false}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />{" "}
          {reviewing ? "Back to assignment" : "All Homework"}
        </Button>
        {editing ? (
          <fieldset
            disabled={saving}
            className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5"
          >
            <h1 className="text-lg font-semibold">Edit assignment</h1>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="edit-homework-title">Title *</Label>
                <Input
                  id="edit-homework-title"
                  maxLength={200}
                  value={editForm.title}
                  onChange={(e) =>
                    setEditForm({ ...editForm, title: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-homework-subject">Subject</Label>
                <Select
                  disabled={saving}
                  value={editForm.subjectId || "none"}
                  onValueChange={(v) =>
                    setEditForm({
                      ...editForm,
                      subjectId: v === "none" ? "" : v,
                    })
                  }
                >
                  <SelectTrigger id="edit-homework-subject" className="w-full">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No subject</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-homework-due">Due date *</Label>
                <Input
                  id="edit-homework-due"
                  type="date"
                  value={editForm.dueDate}
                  onChange={(e) =>
                    setEditForm({ ...editForm, dueDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-homework-marks">
                  Max marks{" "}
                  <span className="text-xs text-muted-foreground">
                    {marksRequired
                      ? "(required)"
                      : "(leave blank for check-off only)"}
                  </span>
                </Label>
                <Input
                  ref={marksField}
                  id="edit-homework-marks"
                  type="number"
                  required={marksRequired}
                  min={highestScore ?? 0}
                  max={HOMEWORK_MAX_MARKS}
                  step="any"
                  value={editForm.maxMarks}
                  onChange={(e) =>
                    setEditForm({ ...editForm, maxMarks: e.target.value })
                  }
                  placeholder="e.g. 20"
                />
                {marksRequired && (
                  <p className="text-xs text-muted-foreground">
                    {highestScore !== null
                      ? `Keep the maximum at or above the highest recorded score (${highestScore}).`
                      : "This assignment is linked to the gradebook."}
                  </p>
                )}
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="edit-homework-instructions">Instructions</Label>
                <Textarea
                  id="edit-homework-instructions"
                  rows={3}
                  maxLength={20000}
                  value={editForm.instructions}
                  onChange={(e) =>
                    setEditForm({ ...editForm, instructions: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                <X className="mr-2 h-4 w-4" /> Cancel
              </Button>
              <Button size="sm" onClick={saveEdit} disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-auto">
              <HomeworkMasthead
                title={data.title}
                description={[
                  data.class.name,
                  data.subject?.name,
                  `Due ${displayDeadline(data.dueDate)}`,
                  data.maxMarks != null
                    ? `${data.maxMarks} marks`
                    : "Check-off only",
                  closed ? "Closed to submissions" : "Open",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
              {data.instructions && (
                <details className="hw-brief">
                  <summary>Assignment instructions</summary>
                  <p>{data.instructions}</p>
                </details>
              )}
              {data.attachmentUrl && (
                <HomeworkFileLink
                  href={data.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-sm text-primary underline"
                  onClick={(event) => {
                    if (
                      (data.attachmentUrl?.startsWith("/news/") ||
                        data.attachmentUrl?.startsWith("/elibrary/")) &&
                      !canLeave()
                    )
                      event.preventDefault();
                  }}
                >
                  {data.attachmentUrl.startsWith("/news/") ? (
                    <>
                      <Newspaper className="h-3.5 w-3.5" /> Linked News article
                    </>
                  ) : data.attachmentUrl.startsWith("/elibrary/") ? (
                    <>
                      <BookOpen className="h-3.5 w-3.5" /> Linked E-Book
                    </>
                  ) : (
                    <>
                      <Paperclip className="h-3.5 w-3.5" /> Worksheet attachment
                    </>
                  )}
                </HomeworkFileLink>
              )}
            </div>
            {!reviewing && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={startEdit}
                  disabled={actionBusy !== null}
                >
                  <Pencil className="mr-2 h-4 w-4" /> Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleClosed}
                  disabled={actionBusy !== null}
                >
                  {data.status === "CLOSED" ? (
                    <>
                      <LockOpen className="mr-2 h-4 w-4" /> Reopen
                    </>
                  ) : (
                    <>
                      <Lock className="mr-2 h-4 w-4" /> Close
                    </>
                  )}
                </Button>
                {data.maxMarks != null && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={syncGradebook}
                    disabled={
                      (scoredCount === 0 && !data.gradeItemId) ||
                      actionBusy !== null
                    }
                    title={
                      scoredCount === 0 && !data.gradeItemId
                        ? "Mark some submissions with scores first"
                        : undefined
                    }
                  >
                    <ClipboardList className="mr-2 h-4 w-4" />{" "}
                    {actionBusy === "sync"
                      ? "Syncing…"
                      : data.gradeItemId
                        ? "Resync gradebook"
                        : "Sync to gradebook"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive"
                  onClick={remove}
                  disabled={actionBusy !== null}
                >
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {!reviewing && !editing && (
        <section className="hw-roster-section" aria-label="Student submissions">
          <div className="hw-queue-actions">
            <div>
              <h2 className="text-lg font-semibold">Review queue</h2>
              <p className="text-sm text-muted-foreground">
                {pendingCount > 0
                  ? `${pendingCount} ${pendingCount === 1 ? "submission" : "submissions"} waiting · Oldest first`
                  : "No submissions waiting for review."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                title="Export saved grades for the full class"
                onClick={() => {
                  const csv = homeworkCsv([
                    [
                      "Student code",
                      "Student",
                      "Status",
                      "Score",
                      "Max marks",
                      "Feedback",
                      "Submitted at",
                    ],
                    ...data.class.students.map((student) => {
                      const sub = subFor(student.id);
                      return [
                        student.studentCode,
                        `${student.user?.firstName ?? ""} ${student.user?.lastName ?? ""}`.trim(),
                        sub?.status ?? "MISSING",
                        sub?.score,
                        data.maxMarks,
                        sub?.feedback,
                        sub?.submittedAt,
                      ];
                    }),
                  ]);
                  const url = URL.createObjectURL(
                    new Blob([csv], { type: "text/csv;charset=utf-8" }),
                  );
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `homework-${data.id}-marking.csv`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                <Download /> Export marking sheet
              </Button>
              {firstPending && (
                <Button
                  className="hw-primary"
                  disabled={editLocked}
                  onClick={() => openReview(firstPending.id)}
                >
                  Start review queue <ArrowRight />
                </Button>
              )}
            </div>
          </div>
          <div className="hw-roster-filters">
            <nav className="hw-status-strip" aria-label="Filter submissions">
              {(["all", ...statuses] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={studentFilter === key}
                  onClick={() => setStudentFilter(key)}
                >
                  <span>
                    {key === "all" ? "All students" : rosterLabels[key]}
                  </span>
                  <strong>
                    {key === "all"
                      ? data.class.students.length
                      : groups[key].length}
                  </strong>
                </button>
              ))}
            </nav>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search students"
                className="pl-9"
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search by name or code"
              />
            </div>
          </div>
          <p className="sr-only" role="status">
            {visibleCount} of {data.class.students.length} students
          </p>
          <div className="hw-roster">
            {visibleGroups.map(({ status, students }) => (
              <section key={status} aria-label={rosterLabels[status]}>
                <div className="hw-roster-heading">
                  <h3>
                    {rosterLabels[status]} ({students.length})
                  </h3>
                  <span>Submission</span>
                  <span>Score</span>
                  <span>Review</span>
                </div>
                {students.map((student) => {
                  const sub = subFor(student.id);
                  const files = filesForSubmission(sub);
                  const day = sub
                    ? schoolDateKey(new Date(sub.submittedAt))
                    : null;
                  const late = day && day > data.dueDate.slice(0, 10);
                  const attachments = files.length
                    ? `${files.length} attachment${files.length === 1 ? "" : "s"}`
                    : "";
                  return (
                    <article className="hw-roster-row" key={student.id}>
                      <div>
                        <h4>{studentName(student)}</h4>
                        <small>{student.studentCode}</small>
                      </div>
                      <div>
                        <p className="hw-submission-excerpt">
                          {sub?.text ||
                            attachments ||
                            (sub
                              ? "Handed in on paper"
                              : "No online submission")}
                        </p>
                        {day && (
                          <small>
                            {displayDeadline(day)}
                            {files.length > 0 &&
                              sub?.text &&
                              ` · ${attachments}`}
                            {late && (sub?.text || files.length > 0) && (
                              <span className="text-warning"> · Late</span>
                            )}
                          </small>
                        )}
                      </div>
                      <div className="hw-roster-score">
                        {sub?.score != null ? (
                          <>
                            <strong>{sub.score}</strong> /{" "}
                            {data.maxMarks ?? "—"}
                          </>
                        ) : data.maxMarks == null ? (
                          "Check-off"
                        ) : (
                          "Not scored"
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="hw-roster-action"
                        disabled={editLocked}
                        render={
                          <Link
                            to={`${assignmentPath}/review/${student.id}`}
                            state={rosterState}
                          />
                        }
                        role="link"
                        nativeButton={false}
                      >
                        {sub ? (
                          <>
                            <Eye /> Review
                          </>
                        ) : (
                          <>
                            <Pencil /> Record paper work
                          </>
                        )}
                      </Button>
                    </article>
                  );
                })}
              </section>
            ))}
            {!visibleCount && (
              <div className="p-8 text-center text-sm text-muted-foreground">
                <p>
                  {data.class.students.length
                    ? "No students match these filters."
                    : "No students in this class."}
                </p>
                {data.class.students.length > 0 && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setStudentQuery("");
                      setStudentFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>
      )}
      {reviewing && !reviewStudent && (
        <section className="hw-review p-8">
          <h2>Student not found</h2>
          <p className="hw-description">
            This student is not in the assignment roster.
          </p>
        </section>
      )}
      {reviewing && reviewStudent && (
        <section className="hw-review">
          <div className="hw-review-header">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-foreground">
                  Review: {studentName(reviewStudent)}
                </h2>
                {reviewSubmission && (
                  <span
                    className={`text-sm font-semibold ${reviewSubmission.status === "MARKED" ? "text-success" : reviewSubmission.status === "REDO" ? "text-warning" : "text-primary"}`}
                  >
                    {rosterLabels[reviewSubmission.status]}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {reviewStudent.studentCode} ·{" "}
                {reviewSubmission
                  ? `${reviewSubmission.text || reviewFiles.length ? "Submitted" : "Recorded"} ${new Date(reviewSubmission.submittedAt).toLocaleString(undefined, { timeZone: SCHOOL_TIME_ZONE, dateStyle: "medium", timeStyle: "short" })} (MYT)`
                  : "No online submission"}{" "}
                · {pendingCount} pending
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={() => moveReview(-1)}
                disabled={busy !== null || reviewStudents.length < 2}
                aria-label="Previous submission"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="px-1 text-xs text-muted-foreground">
                {reviewIndex + 1}/{reviewStudents.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={() => moveReview(1)}
                disabled={busy !== null || reviewStudents.length < 2}
                aria-label="Next submission"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="ml-2 h-8 w-8 p-0"
                disabled={busy !== null}
                onClick={() => {
                  if (canLeave())
                    navigate(assignmentPath, { state: rosterState });
                }}
                aria-label="Close review"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="hw-review-layout">
            <div className="space-y-5">
              {reviewSubmission?.text && (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">Student answer</h3>
                    <button
                      type="button"
                      className="text-sm text-primary underline underline-offset-4"
                      onClick={() =>
                        document.getElementById("review-feedback")?.focus()
                      }
                    >
                      Go to feedback
                    </button>
                  </div>
                  <p className="max-w-[72ch] whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {reviewSubmission?.text}
                  </p>
                </div>
              )}

              {reviewFiles.length > 0 ? (
                <div className="space-y-3">
                  <h3 className="font-semibold">Submitted documents</h3>
                  {reviewFiles.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {reviewFiles.map((file) => (
                        <button
                          key={file.url}
                          type="button"
                          aria-pressed={reviewFile?.url === file.url}
                          onClick={() => setPreviewUrl(file.url)}
                          className={`flex max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                            reviewFile?.url === file.url
                              ? "border-primary bg-accent text-primary"
                              : "border-border text-muted-foreground hover:bg-muted/50"
                          }`}
                        >
                          <FileText className="h-4 w-4 shrink-0" />
                          <span className="min-w-0">
                            <span className="block max-w-52 truncate font-medium">
                              {file.originalName}
                            </span>
                            {file.size > 0 && (
                              <span className="text-xs">
                                {formatHomeworkFileSize(file.size)}
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {reviewFile && (
                    <div className="overflow-hidden rounded-sm border border-border bg-muted">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
                        <p className="min-w-0 truncate text-xs font-medium text-foreground">
                          {reviewFile.originalName}
                        </p>
                        <div className="flex shrink-0 gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8"
                            disabled={!previewBlob}
                            render={
                              <a
                                href={previewBlob || undefined}
                                target="_blank"
                                rel="noreferrer"
                              />
                            }
                            nativeButton={false}
                          >
                            <Eye className="mr-1 h-3.5 w-3.5" /> Open
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8"
                            render={
                              <HomeworkFileLink
                                href={reviewFile.url}
                                download={reviewFile.originalName}
                              />
                            }
                            nativeButton={false}
                          >
                            <Download className="mr-1 h-3.5 w-3.5" /> Download
                          </Button>
                        </div>
                      </div>
                      {previewError ? (
                        <p
                          role="alert"
                          className="p-6 text-sm text-destructive"
                        >
                          {previewError}
                        </p>
                      ) : !previewBlob ? (
                        <p role="status" className="p-6 text-sm">
                          Loading document…
                        </p>
                      ) : isHomeworkImage(reviewFile) ? (
                        <div className="flex min-h-64 items-center justify-center p-3">
                          <img
                            src={previewBlob}
                            alt={reviewFile.originalName}
                            className="max-h-[560px] max-w-full rounded object-contain"
                          />
                        </div>
                      ) : reviewFile.mimeType === "application/pdf" ||
                        /\.pdf$/i.test(reviewFile.url) ? (
                        <iframe
                          src={previewBlob}
                          title={reviewFile.originalName}
                          className="h-[520px] w-full bg-white"
                        />
                      ) : (
                        <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                          <FileText className="size-4 shrink-0" />
                          Open or download this file to read it.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : !reviewSubmission?.text ? (
                <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  {reviewSubmission
                    ? "This submission was recorded as handed in on paper."
                    : "No online submission yet. If this student handed in work on paper, enter a score or feedback and mark it reviewed."}
                </p>
              ) : null}
            </div>

            <div className="hw-feedback-panel space-y-4">
              <div>
                <h3 className="font-semibold text-foreground">
                  Teacher feedback
                </h3>
                <p
                  className="mt-1 text-sm text-muted-foreground"
                  id="review-guidance"
                >
                  {closed
                    ? "Reopen the assignment before requesting changes."
                    : !reviewSubmission
                      ? "You can request changes once the student has submitted work."
                      : "Include feedback when requesting changes."}
                </p>
              </div>
              {data.maxMarks != null && (
                <div className="space-y-2">
                  <Label htmlFor="review-score">
                    Score out of {data.maxMarks}
                  </Label>
                  <Input
                    ref={scoreField}
                    id="review-score"
                    disabled={busy !== null}
                    readOnly={Boolean(conflict)}
                    type="number"
                    min="0"
                    max={data.maxMarks}
                    step="any"
                    value={reviewDraft.score}
                    placeholder="Optional"
                    onChange={(e) =>
                      setDraft({ ...reviewDraft, score: e.target.value })
                    }
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="review-feedback">Feedback</Label>
                <Textarea
                  id="review-feedback"
                  disabled={busy !== null}
                  readOnly={Boolean(conflict)}
                  rows={5}
                  maxLength={5000}
                  value={reviewDraft.feedback}
                  placeholder="What was done well? What should the student improve?"
                  onChange={(e) =>
                    setDraft({ ...reviewDraft, feedback: e.target.value })
                  }
                />
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span aria-live="polite">
                    {hasChanges ? "Unsaved changes" : ""}
                  </span>
                  <span>{reviewDraft.feedback.length}/5000</span>
                </div>
                <details>
                  <summary className="mb-2 w-fit cursor-pointer text-sm text-primary">
                    Feedback starters
                  </summary>
                  <div
                    className="flex flex-wrap gap-2"
                    aria-label="Feedback starters"
                  >
                    {[
                      "Clear explanation.",
                      "Please show your working.",
                      "Support your answer with an example.",
                    ].map((snippet) => (
                      <button
                        key={snippet}
                        className="rounded-sm border border-input px-2 py-1.5 text-left text-xs hover:bg-accent disabled:opacity-50"
                        disabled={
                          readOnly ||
                          reviewDraft.feedback.length + snippet.length + 1 >
                            5000
                        }
                        onClick={() =>
                          setDraft({
                            ...reviewDraft,
                            feedback: [reviewDraft.feedback, snippet]
                              .filter(Boolean)
                              .join("\n"),
                          })
                        }
                      >
                        {snippet}
                      </button>
                    ))}
                  </div>
                </details>
              </div>
              {conflict && (
                <div role="alert" className="space-y-2 text-sm">
                  <p>{conflict}</p>
                  <p>Copy any feedback you want to keep before reloading.</p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!canLeave()) return;
                      setDraft(null);
                      setConflict("");
                      load();
                    }}
                  >
                    Reload submission
                  </Button>
                </div>
              )}
              <div className="grid gap-2">
                {queueAction && (
                  <Button
                    className="hw-primary"
                    onClick={() => mark("MARKED", true)}
                    disabled={readOnly}
                  >
                    {busy === "advance"
                      ? "Saving…"
                      : nextStudent
                        ? "Mark & next pending"
                        : "Mark & finish"}
                    {nextStudent ? <ChevronRight /> : <CheckCircle2 />}
                  </Button>
                )}
                <Button
                  variant={queueAction ? "outline" : "default"}
                  onClick={() => mark("MARKED")}
                  disabled={readOnly}
                >
                  <CheckCircle2 />
                  {busy === "mark" ? "Saving…" : "Mark reviewed"}
                </Button>
                <Button
                  variant="outline"
                  aria-describedby="review-guidance"
                  onClick={() => mark("REDO")}
                  disabled={readOnly || closed || !reviewSubmission}
                >
                  <RotateCcw />{" "}
                  {busy === "redo" ? "Sending…" : "Request changes"}
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
