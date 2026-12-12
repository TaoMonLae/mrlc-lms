import { useEffect, useMemo, useRef, useState } from "react";
import { HomeworkFileLink } from "../../components/homework/HomeworkFileLink";
import { Link, useLocation, useNavigate } from "react-router";
import {
  ArrowLeft,
  ChevronRight,
  Paperclip,
  Plus,
  Search,
  Upload,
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
import { usePermissions } from "../../lib/permissions";
import { apiGet, apiSend } from "../../lib/api";
import { displayDeadline, useSchoolToday } from "../../lib/workDeadlines";
import {
  HOMEWORK_FILE_ACCEPT,
  removeUnusedHomeworkMedia,
  uploadHomeworkFile,
} from "../../lib/homeworkMedia";
import {
  HOMEWORK_MAX_MARKS,
  parseHomeworkMaxMarks,
} from "../../../shared/homework";
import { HomeworkMasthead } from "../../components/homework/HomeworkWorkspace";

interface HomeworkRow {
  id: string;
  title: string;
  dueDate: string;
  maxMarks: number | null;
  status: string;
  attachmentUrl?: string | null;
  class: { id: string; name: string; _count: { students: number } };
  subject?: { id: string; name: string } | null;
  submissions: { id: string; status: string; submittedAt: string }[];
}

export default function HomeworkList() {
  const today = useSchoolToday();
  const { isAdmin } = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationState = location.state as {
    classId?: string;
    openComposer?: boolean;
    prefill?: { title: string; instructions: string; attachmentUrl: string };
  } | null;
  const classworkState = navigationState;
  // Arrives here from "Assign as Homework" on a News article — see
  // NewsFeed.tsx / ArticleReader.tsx, which navigate with this shape.
  const prefill = navigationState?.prefill;
  const [rows, setRows] = useState<HomeworkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [showForm, setShowForm] = useState(
    !!prefill || !!classworkState?.openComposer,
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [chosenFilter, setFilter] = useState<
    "all" | "open" | "closed" | "past-due" | "review"
  >();
  const [contextClassId, setContextClassId] = useState(
    navigationState?.classId || "",
  );
  const [classFilter, setClassFilter] = useState(
    navigationState?.classId || "all",
  );
  const [sort, setSort] = useState("review");
  const loadRequest = useRef<AbortController | null>(null);
  const stagedUpload = useRef("");
  const mounted = useRef(true);
  const saveLock = useRef(false);
  const [form, setForm] = useState({
    title: prefill?.title || "",
    instructions: prefill?.instructions || "",
    classId: classworkState?.classId || "",
    subjectId: "",
    dueDate: today,
    maxMarks: "",
    attachmentUrl: prefill?.attachmentUrl || "",
  });

  const load = () => {
    loadRequest.current?.abort();
    const request = new AbortController();
    loadRequest.current = request;
    setLoading(true);
    setLoadError("");
    apiGet<HomeworkRow[]>("/api/homework", { signal: request.signal })
      .then((data) => {
        if (!request.signal.aborted) setRows(data);
      })
      .catch((e: any) => {
        if (request.signal.aborted) return;
        const message = e?.message || "Failed to load homework";
        setRows([]);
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
    if (isAdmin) {
      apiGet<any[]>("/api/classes")
        .then((d) =>
          setClasses((d || []).map((c: any) => ({ id: c.id, name: c.name }))),
        )
        .catch((e: any) => toast.error(e?.message || "Failed to load classes"));
    } else {
      apiGet<any[]>("/api/teacher/classes")
        .then((d) =>
          setClasses(
            (d || []).map((c: any) => ({
              id: c.classInfo?.id ?? c.id,
              name: c.classInfo?.name ?? c.name,
            })),
          ),
        )
        .catch((e: any) => toast.error(e?.message || "Failed to load classes"));
    }
    apiGet<any[]>("/api/subjects")
      .then((d) =>
        setSubjects((d || []).map((s: any) => ({ id: s.id, name: s.name }))),
      )
      .catch((e: any) => toast.error(e?.message || "Failed to load subjects"));
    return () => {
      mounted.current = false;
      loadRequest.current?.abort();
      if (stagedUpload.current && !saveLock.current)
        void removeUnusedHomeworkMedia(stagedUpload.current).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!navigationState) return;
    if (
      navigationState.openComposer ||
      navigationState.classId ||
      navigationState.prefill
    ) {
      if (navigationState.openComposer || navigationState.prefill)
        setShowForm(true);
      if (navigationState.classId) {
        setContextClassId(navigationState.classId);
        setClassFilter(navigationState.classId);
      }
      setForm((current) => ({
        ...current,
        ...(navigationState.prefill
          ? {
              title: navigationState.prefill.title,
              instructions: navigationState.prefill.instructions,
              attachmentUrl: navigationState.prefill.attachmentUrl,
            }
          : {}),
        ...(navigationState.classId
          ? { classId: navigationState.classId }
          : {}),
      }));
      navigate(`${location.pathname}${location.search}`, {
        replace: true,
        state: null,
      });
    }
  }, [location.pathname, location.search, navigate, navigationState]);

  const uploadAttachment = async (file: File) => {
    if (saveLock.current || uploading) return;
    setUploading(true);
    try {
      const uploaded = await uploadHomeworkFile(file);
      if (!mounted.current) {
        await removeUnusedHomeworkMedia(uploaded.url).catch(() => {});
        return;
      }
      const previous = stagedUpload.current;
      stagedUpload.current = uploaded.url;
      setForm((f) => ({ ...f, attachmentUrl: uploaded.url }));
      if (previous && previous !== uploaded.url)
        await removeUnusedHomeworkMedia(previous).catch(() => {});
      toast.success("Attachment uploaded");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      if (mounted.current) setUploading(false);
    }
  };

  const removeAttachment = async () => {
    if (saveLock.current || uploading) return;
    const uploaded = stagedUpload.current;
    stagedUpload.current = "";
    setForm((current) => ({ ...current, attachmentUrl: "" }));
    if (uploaded) await removeUnusedHomeworkMedia(uploaded).catch(() => {});
  };

  const openForm = () => {
    const classId = classes.some((c) => c.id === classFilter)
      ? classFilter
      : "";
    setForm((current) => ({ ...current, classId, dueDate: today }));
    setShowForm(true);
  };

  const closeForm = () => {
    if (saveLock.current || uploading) return;
    void removeAttachment();
    setShowForm(false);
    setForm({
      title: "",
      instructions: "",
      classId: "",
      subjectId: "",
      dueDate: today,
      maxMarks: "",
      attachmentUrl: "",
    });
  };

  const create = async () => {
    if (saveLock.current || uploading) return;
    if (!form.title.trim() || !form.classId || !form.dueDate) {
      toast.error("Title, class and due date are required");
      return;
    }
    if (!classes.some((c) => c.id === form.classId)) {
      toast.error("Choose an available class.");
      return;
    }
    if (parseHomeworkMaxMarks(form.maxMarks) === undefined) {
      toast.error(
        `Max marks must be greater than 0 and no more than ${HOMEWORK_MAX_MARKS.toLocaleString()}`,
      );
      return;
    }
    saveLock.current = true;
    setSaving(true);
    try {
      await apiSend("/api/homework", "POST", {
        title: form.title,
        instructions: form.instructions || null,
        classId: form.classId,
        subjectId: form.subjectId || null,
        dueDate: form.dueDate,
        maxMarks: form.maxMarks || null,
        attachmentUrl: form.attachmentUrl || null,
      });
      stagedUpload.current = "";
      if (!mounted.current) return;
      toast.success("Homework assigned");
      setQuery("");
      setFilter("all");
      setShowForm(false);
      setForm({
        title: "",
        instructions: "",
        classId: "",
        subjectId: "",
        dueDate: today,
        maxMarks: "",
        attachmentUrl: "",
      });
      if (contextClassId && form.classId === contextClassId)
        navigate(`/classwork?class=${encodeURIComponent(contextClassId)}`, {
          state: { showAllClasswork: true },
          replace: true,
        });
      else {
        setClassFilter(form.classId);
        load();
      }
    } catch (e: any) {
      if (!mounted.current && stagedUpload.current)
        void removeUnusedHomeworkMedia(stagedUpload.current).catch(() => {});
      toast.error(e.message || "Failed to create homework");
    } finally {
      saveLock.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const classOptions = Array.from(
    new Map(
      [...rows.map((r) => r.class), ...classes].map((c) => [c.id, c]),
    ).values(),
  );
  const filter =
    chosenFilter ??
    (rows.some(
      (row) =>
        (classFilter === "all" || row.class.id === classFilter) &&
        row.submissions.some((s) => s.status === "SUBMITTED"),
    )
      ? "review"
      : "all");
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = rows
      .filter((r) => {
        if (classFilter !== "all" && r.class.id !== classFilter) return false;
        return `${r.title} ${r.class.name} ${r.subject?.name ?? ""}`
          .toLowerCase()
          .includes(needle);
      })
      .map((r) => {
        const pending = r.submissions.filter(
          (s) => s.status === "SUBMITTED",
        ).length;
        const marked = r.submissions.filter(
          (s) => s.status === "MARKED",
        ).length;
        const pastDue = r.status === "OPEN" && r.dueDate.slice(0, 10) < today;
        return { row: r, pending, marked, pastDue };
      });
    const entries = matching
      .filter(
        ({ row, pending, pastDue }) =>
          filter === "all" ||
          (filter === "review" && pending > 0) ||
          (filter === "past-due" && pastDue) ||
          row.status === filter.toUpperCase(),
      )
      .sort(
        (a, b) =>
          (sort === "review" ? b.pending - a.pending : 0) ||
          a.row.dueDate.localeCompare(b.row.dueDate) ||
          a.row.title.localeCompare(b.row.title),
      );
    const pending = entries.filter((item) => item.pending);
    const count = pending.reduce((sum, item) => sum + item.pending, 0);
    if (entries.length && sort === "due" && filter !== "review")
      return [{ title: "By deadline", entries }];
    return [
      {
        title: `${count} submission${count === 1 ? "" : "s"} to review`,
        entries: pending,
      },
      {
        title: "No pending reviews",
        entries: entries.filter((item) => !item.pending),
      },
    ].filter((group) => group.entries.length);
  }, [filter, query, rows, classFilter, sort, today]);

  return (
    <div className="hw-workspace hw-teacher-desk">
      {contextClassId && (
        <Link
          to={`/classwork?class=${encodeURIComponent(contextClassId)}`}
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          <ArrowLeft size={15} /> Back to classwork
        </Link>
      )}
      <HomeworkMasthead
        title="Homework"
        description={
          isAdmin ? "Assignments from all teachers" : "Assignments you manage"
        }
        action={
          <Button
            className="hw-primary"
            disabled={saving || uploading}
            onClick={() => (showForm ? closeForm() : openForm())}
          >
            {showForm ? <X size={16} /> : <Plus size={16} />}
            {showForm ? "Cancel" : "Assign homework"}
          </Button>
        }
      />
      {showForm && (
        <fieldset disabled={saving} className="hw-composer space-y-4">
          <h2 className="text-lg font-semibold">New assignment</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="homework-title">Title *</Label>
              <Input
                autoFocus
                id="homework-title"
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Fractions worksheet p. 12-13"
              />
            </div>
            <div className="space-y-2">
              <Label>Class *</Label>
              <Select
                disabled={saving}
                value={form.classId}
                onValueChange={(v) => setForm({ ...form, classId: v })}
              >
                <SelectTrigger aria-label="Assignment class" className="w-full">
                  <SelectValue placeholder="Select class" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Subject</Label>
              <Select
                disabled={saving}
                value={form.subjectId || "none"}
                onValueChange={(v) =>
                  setForm({ ...form, subjectId: v === "none" ? "" : v })
                }
              >
                <SelectTrigger
                  aria-label="Assignment subject"
                  className="w-full"
                >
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
              <Label htmlFor="homework-due">Due date *</Label>
              <Input
                id="homework-due"
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>
                Max marks{" "}
                <span className="text-xs text-muted-foreground">
                  (leave blank for check-off only)
                </span>
              </Label>
              <Input
                aria-label="Maximum marks"
                type="number"
                min="1"
                max={HOMEWORK_MAX_MARKS}
                step="any"
                value={form.maxMarks}
                onChange={(e) => setForm({ ...form, maxMarks: e.target.value })}
                placeholder="e.g. 20"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>Instructions</Label>
              <div
                className="flex flex-wrap gap-2"
                aria-label="Instruction starters"
              >
                {Object.entries({
                  "Reading response":
                    "Read the assigned text. Summarize its main idea, then support your response with two examples from the text.",
                  "Practice & explain":
                    "Complete the assigned exercises. Show your steps and explain one strategy you used.",
                  "Explore & present":
                    "Research the question using reliable sources. Present your findings, cite your sources, and include a short reflection.",
                }).map(([label, value]) => (
                  <Button
                    key={label}
                    size="sm"
                    variant="outline"
                    disabled={!!form.instructions.trim()}
                    onClick={() =>
                      setForm((f) => ({ ...f, instructions: value }))
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Choose a starter or write your own instructions.
              </p>
              <Textarea
                aria-label="Assignment instructions"
                rows={3}
                maxLength={20000}
                value={form.instructions}
                onChange={(e) =>
                  setForm({ ...form, instructions: e.target.value })
                }
                placeholder="What should students do?"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>
                {form.attachmentUrl.startsWith("/news/")
                  ? "Linked News article"
                  : form.attachmentUrl.startsWith("/elibrary/")
                    ? "Linked E-Book"
                    : "Worksheet attachment"}
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                {form.attachmentUrl.startsWith("/news/") ||
                form.attachmentUrl.startsWith("/elibrary/") ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={removeAttachment}
                  >
                    {form.attachmentUrl.startsWith("/elibrary/")
                      ? "Remove book link"
                      : "Remove article link"}
                  </Button>
                ) : (
                  <input
                    type="file"
                    accept={HOMEWORK_FILE_ACCEPT}
                    className="max-w-full text-sm"
                    disabled={uploading || saving}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) uploadAttachment(f);
                    }}
                  />
                )}
                {form.attachmentUrl && (
                  <HomeworkFileLink
                    href={form.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-xs text-primary underline"
                  >
                    <Paperclip className="h-3 w-3" />
                    {form.attachmentUrl.startsWith("/news/")
                      ? "view article"
                      : form.attachmentUrl.startsWith("/elibrary/")
                        ? "open book"
                        : "attached"}
                  </HomeworkFileLink>
                )}
                {form.attachmentUrl.startsWith("/uploads/homework-media/") && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={removeAttachment}
                    disabled={uploading || saving}
                    aria-label="Remove attachment"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              className="hw-primary"
              onClick={create}
              disabled={saving || uploading}
            >
              {saving ? (
                "Assigning…"
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" /> Assign to class
                </>
              )}
            </Button>
          </div>
        </fieldset>
      )}

      {!loading && rows.length > 0 && !showForm && (
        <>
          <nav className="work-tabs" aria-label="Assignment status">
            {(
              [
                ["review", "Review queue"],
                ["all", "All work"],
                ["open", "Open"],
                ["past-due", "Past due"],
                ["closed", "Closed"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="hw-toolbar">
            <div className="hw-search relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search assignments"
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search homework, class or subject"
              />
            </div>
            <select
              aria-label="Filter by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="all">All classes</option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort assignments"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="due">Deadline first</option>
              <option value="review">Most to review</option>
            </select>
          </div>
        </>
      )}

      {showForm ? null : loading ? (
        <p className="py-14 text-center text-sm text-muted-foreground">
          Loading homework…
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
      ) : rows.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
          No homework assigned yet. Use “Assign homework” to create the first
          one.
        </p>
      ) : (
        <div className="work-list">
          {groups.length === 0 && (
            <div className="rounded-sm border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
              <p>
                {filter === "review" && !query.trim()
                  ? "No submissions waiting for review."
                  : "No homework matches these filters."}
              </p>
              <Button
                className="mt-3"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                  setClassFilter("all");
                  setSort("review");
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
          {groups.map((group) => (
            <section key={group.title}>
              <div className="work-group-title">
                <h2>{group.title}</h2>
                <span>
                  {group.entries.length}{" "}
                  {group.entries.length === 1 ? "assignment" : "assignments"}
                </span>
              </div>
              {group.entries.map(({ row, pending, marked, pastDue }) => {
                const submitted = pending + marked;
                const total = row.class._count.students;
                const path = `/teacher/homework/${row.id}`;
                const state = contextClassId
                  ? { classId: row.class.id }
                  : undefined;
                return (
                  <article key={row.id} className="hw-assignment">
                    <div>
                      <h3>
                        <Link to={path} state={state}>
                          {row.title}
                        </Link>
                      </h3>
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{row.class.name}</span>
                        {row.subject && <span>{row.subject.name}</span>}
                        <time
                          dateTime={row.dueDate}
                          className={pastDue ? "work-late" : ""}
                        >
                          {pastDue ? "Past due" : "Due"}{" "}
                          {displayDeadline(row.dueDate)}
                        </time>
                        {row.maxMarks != null && (
                          <span>{row.maxMarks} marks</span>
                        )}
                        {row.status === "CLOSED" && <strong>Closed</strong>}
                      </p>
                    </div>
                    <div>
                      <div className="hw-progress-copy">
                        <span>
                          {submitted}/{total} submitted
                        </span>
                        <span>{marked} marked</span>
                      </div>
                      <div className="hw-progress" aria-hidden="true">
                        <span
                          style={{
                            width: `${total ? Math.min(100, (submitted / total) * 100) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                    <Link
                      className="hw-review-link"
                      to={pending ? `${path}?review=pending` : path}
                      state={state}
                    >
                      {pending ? `Review ${pending}` : "View assignment"}{" "}
                      <ChevronRight size={16} />
                    </Link>
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
