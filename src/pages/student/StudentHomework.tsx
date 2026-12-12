import { useEffect, useRef, useState } from "react";
import { HomeworkFileLink } from "../../components/homework/HomeworkFileLink";
import AnimatedContent from "../../components/react-bits/AnimatedContent";
import { Link, useSearchParams } from "react-router";
import {
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  ArrowLeft,
  Search,
  Newspaper,
  Paperclip,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useAuth } from "../../providers/AuthProvider";
import { HomeworkMasthead } from "../../components/homework/HomeworkWorkspace";
import {
  homeworkDraftKey,
  homeworkStage,
  isHomeworkActionable,
  type HomeworkStage,
} from "../../lib/homeworkWorkspace";
import { apiGet, apiSend } from "../../lib/api";
import {
  displayDeadline,
  dueGroup,
  useSchoolToday,
} from "../../lib/workDeadlines";
import {
  HOMEWORK_FILE_ACCEPT,
  HOMEWORK_SUBMISSION_FILE_LIMIT,
  formatHomeworkFileSize,
  removeUnusedHomeworkMedia,
  uploadHomeworkFile,
  validateHomeworkFile,
  type HomeworkUploadedFile,
} from "../../lib/homeworkMedia";

type SubmissionFile = HomeworkUploadedFile & { legacy?: boolean };

interface MySubmission {
  id: string;
  text?: string | null;
  attachmentUrl?: string | null;
  submittedAt: string;
  updatedAt?: string;
  status: "SUBMITTED" | "MARKED" | "REDO";
  score?: number | null;
  feedback?: string | null;
  attachments?: HomeworkUploadedFile[];
}

interface HomeworkItem {
  id: string;
  title: string;
  instructions?: string | null;
  attachmentUrl?: string | null;
  subjectName?: string | null;
  teacherName?: string | null;
  dueDate: string;
  maxMarks: number | null;
  status: string;
  mySubmission: MySubmission | null;
}

export default function StudentHomework() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedAssignment = searchParams.get("assignment");
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("all");
  const [view, setView] = useState<HomeworkStage | "all">(
    focusedAssignment ? "all" : "todo",
  );
  const [draftSaved, setDraftSaved] = useState(false);
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<SubmissionFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const [dragging, setDragging] = useState(false);
  const uploadLock = useRef(false);
  const submitLock = useRef(false);
  const mounted = useRef(true);
  const loadRequest = useRef<AbortController | null>(null);
  const stagedUploads = useRef<string[]>([]);

  const load = () => {
    loadRequest.current?.abort();
    const request = new AbortController();
    loadRequest.current = request;
    setLoading(true);
    setLoadError("");
    apiGet<HomeworkItem[]>("/api/student/homework", { signal: request.signal })
      .then((data) => {
        if (!request.signal.aborted) setItems(data);
      })
      .catch((e: any) => {
        if (request.signal.aborted) return;
        const message = e?.message || "Failed to load homework";
        setItems([]);
        setLoadError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
  };
  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
      loadRequest.current?.abort();
      if (!submitLock.current)
        for (const url of stagedUploads.current)
          void removeUnusedHomeworkMedia(url).catch(() => {});
    };
  }, []);

  const filesForSubmission = (
    submission: MySubmission | null,
  ): SubmissionFile[] => {
    if (!submission) return [];
    const files: SubmissionFile[] = [...(submission.attachments ?? [])];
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
        legacy: true,
      });
    }
    return files;
  };

  const startSubmit = (item: HomeworkItem) => {
    if (uploading || submitting) return;
    for (const url of stagedUploads.current) {
      void removeUnusedHomeworkMedia(url).catch(() => {});
    }
    stagedUploads.current = [];
    setOpenId(item.id);
    setSubmissionError("");
    setUploadError("");
    let recovered: string | null = null;
    try {
      if (user)
        recovered = sessionStorage.getItem(
          homeworkDraftKey(user.id, item.id, item.mySubmission?.submittedAt),
        );
    } catch {
      /* Private browsing may disable storage. */
    }
    setText(recovered ?? item.mySubmission?.text ?? "");
    setDraftSaved(recovered !== null);
    setAttachments(filesForSubmission(item.mySubmission));
  };

  const upload = async (files: File[]) => {
    if (uploadLock.current || submitting || !openId || !files.length) return;
    setUploadError("");
    if (attachments.length + files.length > HOMEWORK_SUBMISSION_FILE_LIMIT) {
      setUploadError(
        `Attach up to ${HOMEWORK_SUBMISSION_FILE_LIMIT} files. Remove a file before adding more.`,
      );
      return;
    }
    const invalid = files
      .map((file) => {
        const error = validateHomeworkFile(file);
        return error ? `${file.name}: ${error}` : null;
      })
      .find(Boolean);
    if (invalid) {
      setUploadError(invalid);
      return;
    }
    uploadLock.current = true;
    setUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of files) {
        const result = await uploadHomeworkFile(file);
        if (!mounted.current) {
          await removeUnusedHomeworkMedia(result.url).catch(() => {});
          break;
        }
        stagedUploads.current.push(result.url);
        setAttachments((current) => [...current, result]);
        uploadedCount += 1;
      }
      if (mounted.current)
        toast.success(
          `${uploadedCount} ${uploadedCount === 1 ? "file" : "files"} attached`,
        );
    } catch (e: any) {
      if (uploadedCount > 0)
        toast.info(
          `${uploadedCount} file${uploadedCount === 1 ? "" : "s"} attached before the upload stopped`,
        );
      toast.error(e.message || "Upload failed");
      if (mounted.current)
        setUploadError(
          e.message ||
            "Upload failed. Your attached files have been kept; try again.",
        );
    } finally {
      uploadLock.current = false;
      if (mounted.current) setUploading(false);
    }
  };

  const removeAttachment = async (file: SubmissionFile) => {
    if (submitLock.current || uploadLock.current) return;
    setAttachments((current) =>
      current.filter((item) => item.url !== file.url),
    );
    if (stagedUploads.current.includes(file.url)) {
      stagedUploads.current = stagedUploads.current.filter(
        (url) => url !== file.url,
      );
      await removeUnusedHomeworkMedia(file.url).catch(() => {});
    }
  };

  const cancelSubmit = () => {
    if (uploading || submitting) return;
    for (const url of stagedUploads.current) {
      void removeUnusedHomeworkMedia(url).catch(() => {});
    }
    stagedUploads.current = [];
    setAttachments([]);
    setUploadError("");
    setOpenId(null);
    setText("");
  };

  const submit = async (item: HomeworkItem) => {
    const id = item.id;
    if (submitLock.current || uploadLock.current) return;
    if (!text.trim() && attachments.length === 0) {
      toast.error("Write something or attach your work");
      return;
    }
    setSubmissionError("");
    submitLock.current = true;
    setSubmitting(true);
    try {
      await apiSend(`/api/homework/${id}/submit`, "POST", {
        expectedSubmissionUpdatedAt: item.mySubmission?.updatedAt ?? null,
        text: text.trim() || null,
        attachmentUrl: attachments[0]?.url ?? null,
        attachments: attachments.filter((file) => !file.legacy),
      });
      stagedUploads.current = [];
      try {
        if (user)
          sessionStorage.removeItem(
            homeworkDraftKey(user.id, id, item?.mySubmission?.submittedAt),
          );
      } catch {
        /* Submission still succeeded. */
      }
      if (!mounted.current) return;
      toast.success("Homework submitted");
      setView("submitted");
      setQuery("");
      setSubject("all");
      setOpenId(null);
      setAttachments([]);
      load();
    } catch (e: any) {
      if (!mounted.current)
        for (const url of stagedUploads.current)
          void removeUnusedHomeworkMedia(url).catch(() => {});
      if (mounted.current)
        setSubmissionError(
          e.message || "Could not submit. Your answer is still here.",
        );
    } finally {
      submitLock.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const today = useSchoolToday();
  const tabs = [
    { key: "todo", label: "To do" },
    { key: "submitted", label: "Submitted" },
    { key: "marked", label: "Marked" },
    { key: "all", label: "All work" },
  ] as const;
  const matchesView = (item: HomeworkItem, selected: typeof view) => {
    const stage = homeworkStage(item, today);
    if (selected === "all") return true;
    if (selected === "todo") return isHomeworkActionable(stage);
    if (selected === "today" || selected === "overdue") {
      const due = item.dueDate.slice(0, 10);
      return (
        isHomeworkActionable(stage) &&
        (selected === "today" ? due === today : due < today)
      );
    }
    return stage === selected;
  };
  const focusId = openId ?? focusedAssignment;
  const visible = items
    .filter((item) => {
      if (focusId) return item.id === focusId;
      return (
        matchesView(item, view) &&
        (subject === "all" || item.subjectName === subject) &&
        `${item.title} ${item.subjectName ?? ""} ${item.teacherName ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const groups = new Map<string, HomeworkItem[]>();
  for (const item of visible) {
    const day = item.dueDate.slice(0, 10);
    const group = ["all", "submitted", "marked"].includes(view)
      ? displayDeadline(day)
      : dueGroup(day, today);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(item);
  }
  const showAll = () => {
    if (focusedAssignment) setSearchParams({});
    setView("all");
    setSubject("all");
    setQuery("");
  };

  const renderCard = (item: HomeworkItem) => {
    const canSubmit =
      item.status === "OPEN" && item.mySubmission?.status !== "MARKED";
    const isOpen = openId === item.id;
    const stage = homeworkStage(item, today);
    const submission = item.mySubmission;
    const score = submission?.score;
    const stageLabel = {
      todo: "To do",
      today: "Due today",
      overdue: "Overdue",
      upcoming: "To do",
      closed: "Closed",
      submitted: "Submitted",
      marked: "Marked",
      redo: "Changes requested",
    }[stage];
    return (
      <article key={item.id} className="hw-student-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3>{item.title}</h3>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${stage === "overdue" ? "work-late" : stage === "marked" ? "text-success" : "text-primary"}`}
              >
                {stage === "marked" && <CheckCircle2 size={14} />}
                {stage === "redo" && <RotateCcw size={14} />}
                {stageLabel}
                {stage === "marked" &&
                  score != null &&
                  item.maxMarks != null &&
                  ` ${score}/${item.maxMarks}`}
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <time dateTime={item.dueDate}>
                Due {displayDeadline(item.dueDate)}
              </time>
              {item.subjectName && <span>{item.subjectName}</span>}
              {item.teacherName && <span>{item.teacherName}</span>}
              {item.maxMarks != null &&
                (stage !== "marked" || score == null) && (
                  <span>{item.maxMarks} marks</span>
                )}
              {item.status === "CLOSED" && stage !== "closed" && (
                <span>Closed</span>
              )}
            </p>
            {item.instructions && (
              <details open={focusId === item.id ? true : undefined}>
                <summary>Assignment brief</summary>
                <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
                  {item.instructions}
                </p>
                {item.instructions.includes("/games/evidence-detective") && (
                  <Link
                    to="/games/evidence-detective"
                    className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-700 underline underline-offset-4 dark:text-teal-300"
                  >
                    <BookOpen size={17} /> Open Evidence Detective
                  </Link>
                )}
              </details>
            )}
            {item.attachmentUrl && (
              <HomeworkFileLink
                href={item.attachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline"
              >
                {item.attachmentUrl.startsWith("/news/") ? (
                  <>
                    <Newspaper className="h-3 w-3" /> Read the article
                  </>
                ) : item.attachmentUrl.startsWith("/elibrary/") ? (
                  <>
                    <BookOpen className="h-3 w-3" /> Read the book
                  </>
                ) : (
                  <>
                    <Paperclip className="h-3 w-3" /> Worksheet
                  </>
                )}
              </HomeworkFileLink>
            )}
            {item.mySubmission?.feedback && (
              <p className="mt-3 whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">
                <span className="font-semibold">Teacher feedback:</span>{" "}
                {item.mySubmission.feedback}
              </p>
            )}
            {!isOpen && submission?.text && (
              <details open={focusId === item.id ? true : undefined}>
                <summary>Your submitted answer</summary>
                <p className="mt-2 whitespace-pre-wrap">{submission.text}</p>
              </details>
            )}
            {!isOpen && filesForSubmission(item.mySubmission).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {filesForSubmission(item.mySubmission).map((file) => (
                  <HomeworkFileLink
                    key={file.url}
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs text-primary hover:underline"
                  >
                    <Paperclip className="h-3 w-3 shrink-0" />
                    <span className="truncate">{file.originalName}</span>
                  </HomeworkFileLink>
                ))}
              </div>
            )}
            {item.mySubmission && (
              <p className="mt-2 text-xs text-muted-foreground">
                Submitted{" "}
                {new Date(item.mySubmission.submittedAt).toLocaleString()}
              </p>
            )}
          </div>
          {canSubmit && !isOpen && (
            <Button
              className="hw-primary"
              size="sm"
              onClick={() => startSubmit(item)}
              disabled={submitting || uploading || openId !== null}
            >
              {stage === "redo"
                ? "Revise work"
                : submission
                  ? "Edit submission"
                  : "Open workspace"}
              <BookOpenCheck size={16} />
            </Button>
          )}
        </div>

        {isOpen && (
          <AnimatedContent className="hw-answer mt-5 space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <h4 className="font-semibold">Your submission</h4>
              <span className="text-xs text-muted-foreground">
                {text.trim() ? text.trim().split(/\s+/).length : 0} words ·{" "}
                {text.length}/20,000
              </span>
            </div>
            <Textarea
              autoFocus
              aria-label="Your answer"
              rows={6}
              disabled={submitting}
              maxLength={20000}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                try {
                  if (user) {
                    sessionStorage.setItem(
                      homeworkDraftKey(
                        user.id,
                        item.id,
                        item.mySubmission?.submittedAt,
                      ),
                      e.target.value,
                    );
                    setDraftSaved(true);
                  }
                } catch {
                  setDraftSaved(false);
                }
              }}
              placeholder="Type your answer, or add a note about your attached work…"
            />
            <p className="text-xs text-muted-foreground" role="status">
              {draftSaved
                ? "Text draft saved in this tab."
                : "Text drafts stay in this tab when storage is available."}{" "}
              Unsubmitted attachments are removed when you close the workspace.
            </p>
            <div
              className="space-y-2"
              onDragOver={(event) => {
                event.preventDefault();
                if (!uploading && !submitting) setDragging(true);
              }}
              onDragLeave={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                )
                  setDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void upload(Array.from(event.dataTransfer.files));
              }}
            >
              <label
                className={`hw-upload-zone ${dragging ? "is-dragging" : ""} ${
                  uploading ||
                  attachments.length >= HOMEWORK_SUBMISSION_FILE_LIMIT
                    ? "cursor-not-allowed opacity-60"
                    : "cursor-pointer hover:bg-muted/50"
                }`}
              >
                <Paperclip className="h-5 w-5" />
                {uploading
                  ? "Uploading…"
                  : `Drop files here or browse (${attachments.length}/${HOMEWORK_SUBMISSION_FILE_LIMIT})`}
                <input
                  aria-label="Attach homework files"
                  type="file"
                  multiple
                  accept={HOMEWORK_FILE_ACCEPT}
                  className="sr-only"
                  disabled={
                    submitting ||
                    uploading ||
                    attachments.length >= HOMEWORK_SUBMISSION_FILE_LIMIT
                  }
                  onChange={(e) => {
                    const selected = Array.from(e.target.files ?? []);
                    e.currentTarget.value = "";
                    if (selected.length) void upload(selected);
                  }}
                />
              </label>
              {uploadError && (
                <p
                  role="alert"
                  className="text-sm text-rose-600 dark:text-rose-300"
                >
                  {uploadError}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Up to 5 files, 10 MB each. Images, PDF, Word, PowerPoint, Excel,
                text and OpenDocument are accepted.
              </p>
              {attachments.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {attachments.map((file) => (
                    <div
                      key={file.url}
                      className="flex min-w-0 items-center gap-2 rounded-lg border border-border px-3 py-2"
                    >
                      <Paperclip className="h-4 w-4 shrink-0 text-primary" />
                      <HomeworkFileLink
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 flex-1 text-xs text-foreground hover:underline"
                      >
                        <span className="block truncate font-medium">
                          {file.originalName}
                        </span>
                        {file.size > 0 && (
                          <span className="text-xs text-muted-foreground">
                            {formatHomeworkFileSize(file.size)}
                          </span>
                        )}
                      </HomeworkFileLink>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 shrink-0 p-0"
                        onClick={() => void removeAttachment(file)}
                        disabled={uploading || submitting}
                        aria-label={`Remove ${file.originalName}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <p className="text-sm" role="status">
              {attachments.length} {attachments.length === 1 ? "file" : "files"}{" "}
              attached{text.trim() ? " + written answer" : ""}. Files are sent
              to your teacher only when you turn in.
            </p>
            {submissionError && (
              <p role="alert" className="text-sm text-destructive">
                {submissionError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={cancelSubmit}
                disabled={submitting || uploading}
              >
                Close workspace
              </Button>
              <Button
                className="hw-primary"
                size="sm"
                onClick={() => submit(item)}
                disabled={
                  submitting ||
                  uploading ||
                  (!text.trim() && !attachments.length)
                }
              >
                <Send size={15} /> {submitting ? "Submitting…" : "Turn in"}
              </Button>
            </div>
          </AnimatedContent>
        )}
      </article>
    );
  };

  return (
    <div className="hw-workspace hw-student-workspace">
      <HomeworkMasthead
        title="My homework"
        action={
          !openId && (
            <Link
              to="/classwork"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              <ArrowLeft size={16} /> Classwork
            </Link>
          )
        }
      />
      {focusedAssignment && !openId && (
        <Button variant="outline" onClick={showAll}>
          View all homework
        </Button>
      )}
      {!focusId && !loading && !loadError && items.length > 0 && (
        <>
          <nav className="work-tabs" aria-label="Homework status">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                aria-pressed={
                  view === tab.key ||
                  (tab.key === "todo" &&
                    ["today", "overdue", "redo"].includes(view))
                }
                onClick={() => setView(tab.key)}
              >
                {tab.label}{" "}
                <span>
                  {items.filter((i) => matchesView(i, tab.key)).length}
                </span>
              </button>
            ))}
          </nav>
          <div className="hw-toolbar">
            <div className="hw-search relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                className="pl-9"
                aria-label="Search your homework"
                placeholder="Search homework, subject or teacher"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter by subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              <option value="all">All subjects</option>
              {Array.from(
                new Set(items.map((i) => i.subjectName).filter(Boolean)),
              ).map((name) => (
                <option key={name} value={name!}>
                  {name}
                </option>
              ))}
            </select>
            {!["submitted", "marked", "all"].includes(view) && (
              <select
                aria-label="Filter to-do work"
                value={view}
                onChange={(e) => setView(e.target.value as typeof view)}
              >
                <option value="todo">All to do</option>
                <option value="today">Due today</option>
                <option value="overdue">Overdue</option>
                <option value="redo">Changes requested</option>
              </select>
            )}
          </div>
        </>
      )}
      {loading ? (
        <p className="py-14 text-center text-sm text-muted-foreground">
          Loading…
        </p>
      ) : loadError ? (
        <div className="rounded-sm border border-rose-200 bg-rose-50 px-5 py-10 text-center dark:border-rose-900/50 dark:bg-rose-950/20">
          <p className="text-sm text-rose-700 dark:text-rose-300">
            {loadError}
          </p>
          <Button variant="outline" size="sm" className="mt-3" onClick={load}>
            Try again
          </Button>
        </div>
      ) : !visible.length ? (
        <div className="work-list px-4 py-12 text-center">
          <p>
            {focusId
              ? "This assignment is no longer available."
              : !items.length
                ? "No homework assigned yet."
                : view === "todo" && !query && subject === "all"
                  ? "You have no homework left to turn in."
                  : "No assignments match this view."}
          </p>
          {!focusId && items.length > 0 && (
            <Button className="mt-3" variant="outline" onClick={showAll}>
              See all work
            </Button>
          )}
        </div>
      ) : (
        <div className="work-list">
          {Array.from(groups, ([label, rows]) => (
            <section key={label}>
              {!focusId && (
                <div className="work-group-title">
                  <h2>{label}</h2>
                  <span>
                    {rows.length}{" "}
                    {rows.length === 1 ? "assignment" : "assignments"}
                  </span>
                </div>
              )}
              {rows.map(renderCard)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
