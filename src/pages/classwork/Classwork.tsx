import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  FolderPlus,
  GraduationCap,
  Layers,
  Pin,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  useSchoolToday,
  dueGroup,
  displayDeadline,
} from "../../lib/workDeadlines";
import "../../components/homework/homework.css";
import { apiGet, apiSend } from "../../lib/api";

import {
  classworkDueDay,
  filterClasswork,
  resolveClassworkSelection,
  sortClasswork,
  type ClassworkClass,
  type ClassworkItem,
  type ClassworkPayload,
} from "../../../shared/classwork";
import "./classwork.css";
import ClassworkResourcePicker from "./ClassworkResourcePicker";

const kinds = [
  { id: "ALL", label: "Everything", icon: Layers },
  { id: "HOMEWORK", label: "Homework", icon: ClipboardCheck },
  { id: "EXAM", label: "Quizzes & exams", icon: FileText },
  { id: "READING", label: "Readings", icon: BookOpen },
  { id: "ACTIVITY", label: "Language Quest", icon: GraduationCap },
];
const statusText: Record<string, string> = {
  OPEN: "To do",
  CLOSED: "Closed",
  SUBMITTED: "Submitted",
  MARKED: "Marked",
  REDO: "Changes requested",
  DRAFT: "Draft",
  PUBLISHED: "Published",
  ACTIVE: "Open",
  SCHEDULED: "Scheduled",
  UPCOMING: "Opens later",
  IN_PROGRESS: "In progress",
  RETAKE_AVAILABLE: "Another attempt available",
  NO_ATTEMPTS: "No attempts left",
  RESOURCE: "Learning resource",
  STUDENTS_ONLY: "Students only",
  UNAVAILABLE: "Resource unavailable",
};

export default function Classwork() {
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const [classes, setClasses] = useState<ClassworkClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [data, setData] = useState<ClassworkPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("ALL");
  const [topic, setTopic] = useState("all");
  const [view, setView] = useState<"queue" | "topic" | "all">("queue");
  const [order, setOrder] = useState<"topic" | "deadline">("topic");
  const today = useSchoolToday();
  const [composer, setComposer] = useState<"topic" | "resource" | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [resourceTopic, setResourceTopic] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const writePending = useRef(false);
  const requestedClass = params.get("class");
  const selected = resolveClassworkSelection(requestedClass, classes);
  const currentClass = classes.find((c) => c.id === selected);

  useEffect(() => {
    const controller = new AbortController();
    setClassesLoading(true);
    setError("");
    apiGet<ClassworkClass[]>("/api/classwork/classes", {
      signal: controller.signal,
    })
      .then(setClasses)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setClassesLoading(false);
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    if (!classesLoading && selected && requestedClass !== selected)
      setParams({ class: selected }, { replace: true });
  }, [classesLoading, requestedClass, selected, setParams]);
  useEffect(() => {
    const version = ++requestId.current;
    writePending.current = false;
    setBusy(false);
    if (classesLoading || !selected || !currentClass) {
      setData(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError("");
    setQuery("");
    setKind("ALL");
    setTopic("all");
    setView(state?.showAllClasswork ? "all" : "queue");
    setComposer(null);
    apiGet<ClassworkPayload>(`/api/classwork/classes/${selected}`, {
      signal: controller.signal,
    })
      .then((value) => {
        if (version === requestId.current) setData(value);
      })
      .catch((e) => {
        if (e.name !== "AbortError" && version === requestId.current)
          setError(e.message);
      })
      .finally(() => {
        if (version === requestId.current && !controller.signal.aborted)
          setLoading(false);
      });
    return () => {
      controller.abort();
      ++requestId.current;
    };
  }, [selected, currentClass?.id, classesLoading, state?.showAllClasswork]);

  const refresh = async (version: number) => {
    const value = await apiGet<ClassworkPayload>(
      `/api/classwork/classes/${selected}`,
    );
    if (version === requestId.current) setData(value);
  };
  const write = async (
    action: () => Promise<unknown>,
    message: string,
    close = false,
  ) => {
    if (writePending.current) return;
    writePending.current = true;
    const version = requestId.current;
    setBusy(true);
    try {
      await action();
      if (version !== requestId.current) return;
      if (close) {
        setComposer(null);
        setQuery("");
        setKind("ALL");
        setTopic("all");
        setOrder("topic");
        setView(composer === "topic" ? "topic" : "all");
      }
      toast.success(message);
      try {
        await refresh(version);
      } catch {
        if (version === requestId.current)
          setError(
            "Your change was saved, but the list could not refresh. Reload to see the latest classwork.",
          );
      }
    } catch (e: any) {
      toast.error(e.message || "Could not save. Your changes are still here.");
    } finally {
      if (version === requestId.current) {
        writePending.current = false;
        setBusy(false);
      }
    }
  };
  const startComposer = (type: "topic" | "resource") => {
    setTitle("");
    setDescription("");
    setUrl("");
    setRenameId(null);
    setResourceTopic(topic === "all" || topic === "unfiled" ? "" : topic);
    setComposer(type);
  };
  const place = (
    item: ClassworkItem,
    patch: { pinned?: boolean; topicId?: string | null },
  ) =>
    write(
      () =>
        apiSend(`/api/classwork/classes/${selected}/placement`, "PUT", {
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          ...patch,
        }),
      "Classwork updated",
    );
  const items = data?.items ?? [];
  const teacher = data?.canManage;
  const filtered = filterClasswork(
    items,
    query,
    kind,
    view === "topic" ? topic : "all",
  );
  const needsReview = (item: ClassworkItem) =>
    item.homeworkProgress?.needsReview ?? 0;
  const isScheduled = (item: ClassworkItem) =>
    item.actionable || item.status === "UPCOMING";
  const queue = teacher
    ? filtered
        .filter(needsReview)
        .sort(
          (a, b) =>
            needsReview(b) - needsReview(a) ||
            (a.dueDate ?? "").localeCompare(b.dueDate ?? ""),
        )
    : sortClasswork(filtered.filter(isScheduled), "schedule");
  const reviewTotal = queue.reduce((sum, item) => sum + needsReview(item), 0);
  const queueTitle = teacher
    ? `${reviewTotal} submission${reviewTotal === 1 ? "" : "s"} to review`
    : "Due dates";
  const groups = new Map<string, ClassworkItem[]>();
  if (view === "topic" && !query && kind === "ALL") {
    for (const t of data?.topics ?? []) {
      if (topic === "all" || topic === t.id) groups.set(t.id, []);
    }
  }
  const visible =
    view === "queue"
      ? queue
      : sortClasswork(filtered, view === "all" ? order : "topic");
  for (const item of visible) {
    const key =
      view === "queue"
        ? teacher
          ? queueTitle
          : dueGroup(classworkDueDay(item), today)
        : view === "topic"
          ? (item.topicId ?? "unfiled")
          : "All classwork";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const changeView = (next: typeof view) => {
    setQuery("");
    setKind("ALL");
    setTopic("all");
    setView(next);
  };
  const busyBrowsing = busy || composer !== null;
  const renderItem = (item: ClassworkItem) => {
    const Icon = kinds.find((k) => k.id === item.kind)?.icon ?? BookOpen;
    const external = item.href.startsWith("https://");
    const review = teacher && needsReview(item) > 0;
    const action =
      item.kind === "HOMEWORK"
        ? review
          ? "Review work"
          : teacher
            ? "View assignment"
            : item.actionable
              ? item.status === "REDO"
                ? "Revise work"
                : "Start work"
              : "View homework"
        : item.kind === "EXAM"
          ? teacher
            ? "Manage exam"
            : item.status === "SUBMITTED"
              ? "View result"
              : "View exam"
          : item.kind === "ACTIVITY"
            ? "Open course"
            : "Open reading";
    const status =
      teacher && item.status === "OPEN"
        ? "Open"
        : (statusText[item.status] ?? item.status);
    const progress = item.homeworkProgress;
    const due = classworkDueDay(item);
    return (
      <article
        key={item.id}
        className={view === "queue" ? "cw-item cw-focus-row" : "cw-item"}
      >
        <Icon className="cw-item-icon" size={19} aria-hidden="true" />
        <div className="cw-item-body">
          <h3>
            {teacher && item.kind === "HOMEWORK" ? (
              <Link to={item.href} state={{ classId: selected }}>
                {item.title}
              </Link>
            ) : (
              item.title
            )}
          </h3>
          <div className="cw-item-meta">
            {item.pinned && (
              <span>
                <Pin size={13} /> Pinned
              </span>
            )}
            <span>
              {item.kind === "EXAM"
                ? "Exam"
                : item.kind === "READING"
                  ? "Reading"
                  : kinds.find((k) => k.id === item.kind)?.label}
            </span>
            {item.subject && <span>{item.subject}</span>}
            {item.dueDate && (
              <time
                dateTime={item.dueDate}
                className={
                  item.actionable && due && due < today ? "work-late" : ""
                }
              >
                Due {displayDeadline(item.dueDate, item.kind === "EXAM")}
              </time>
            )}
          </div>
          <div className="cw-tools">
            {item.description && (
              <details>
                <summary>View brief</summary>
                <p>{item.description}</p>
              </details>
            )}
            {data?.canManage && (
              <details>
                <summary>Organize</summary>
                <div className="cw-item-manage">
                  <select
                    aria-label={`Topic for ${item.title}`}
                    value={item.topicId ?? ""}
                    disabled={busy}
                    onChange={(e) =>
                      place(item, { topicId: e.target.value || null })
                    }
                  >
                    <option value="">Not filed</option>
                    {data.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={item.pinned}
                    aria-label={`${item.pinned ? "Unpin" : "Pin"} ${item.title}`}
                    onClick={() => place(item, { pinned: !item.pinned })}
                  >
                    <Pin size={14} />
                    {item.pinned ? "Unpin" : "Pin"}
                  </button>
                  {item.sourceType === "RESOURCE" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove “${item.title}” from this class? The original resource is not deleted.`,
                          )
                        )
                          void write(
                            () =>
                              apiSend(
                                `/api/classwork/classes/${selected}/resources/${item.sourceId}`,
                                "DELETE",
                              ),
                            "Resource removed from class",
                          );
                      }}
                    >
                      Remove link
                    </button>
                  )}
                </div>
              </details>
            )}
          </div>
        </div>
        <div className="cw-item-status">
          <strong
            className={review || item.status === "REDO" ? "text-primary" : ""}
          >
            {status}
          </strong>
          {progress && (
            <div>
              <span>
                {progress.submitted}/{progress.total} turned in
              </span>{" "}
              · {progress.marked} marked
            </div>
          )}
        </div>
        <div className="cw-item-action">
          {item.href &&
            (external ? (
              <a href={item.href} target="_blank" rel="noopener noreferrer">
                {action} <ArrowUpRight size={15} />
                <span className="sr-only">
                  (external website, opens in new tab)
                </span>
              </a>
            ) : (
              <Link
                to={review ? `${item.href}?review=pending` : item.href}
                state={
                  teacher && item.kind === "HOMEWORK"
                    ? { classId: selected }
                    : undefined
                }
              >
                {action} <ChevronRight size={16} />
              </Link>
            ))}
        </div>
      </article>
    );
  };

  return (
    <div className="cw-workspace">
      <header className="cw-header">
        <div>
          <h1>Classwork</h1>
          {currentClass && (
            <div className="cw-classline">
              <span>
                {classes.length === 1 ? currentClass.name : currentClass.level}{" "}
                · {currentClass.academicYear}
              </span>
              {teacher && (
                <Link to={`/teacher/classes/${selected}`}>
                  Class details <ChevronRight size={14} />
                </Link>
              )}
            </div>
          )}
        </div>
        {(classes.length > 1 || teacher) && (
          <div className="cw-actions">
            {classes.length > 1 && (
              <select
                aria-label="Choose classroom"
                disabled={classesLoading || busyBrowsing}
                value={selected}
                onChange={(e) => setParams({ class: e.target.value })}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {teacher && (
              <>
                <button
                  className="cw-button"
                  disabled={busyBrowsing}
                  onClick={() => startComposer("resource")}
                >
                  <BookOpen size={16} /> Add resource
                </button>
                <Link
                  className="cw-button cw-button-primary"
                  to="/teacher/homework"
                  state={{ classId: selected, openComposer: true }}
                >
                  <Plus size={16} /> New homework
                </Link>
              </>
            )}
          </div>
        )}
      </header>
      {error && (
        <div className="cw-message" role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            disabled={busy}
          >
            Try again
          </button>
        </div>
      )}
      {classesLoading || loading ? (
        <p className="cw-empty" role="status">
          Loading classwork…
        </p>
      ) : !classes.length && !error ? (
        <div className="cw-empty">
          <h2>No classroom yet</h2>
          <p>
            Your classwork appears here once you have been assigned to a school
            class.
          </p>
        </div>
      ) : !currentClass && !error ? (
        <div className="cw-message">
          This classroom is not available to your account.
        </div>
      ) : (
        data && (
          <>
            {composer && (
              <section
                className="cw-composer"
                aria-label={
                  composer === "topic" ? "Topic editor" : "Resource editor"
                }
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void write(
                      () =>
                        apiSend(
                          `/api/classwork/classes/${selected}/${composer === "topic" ? `topics${renameId ? `/${renameId}` : ""}` : "resources"}`,
                          renameId ? "PATCH" : "POST",
                          composer === "topic"
                            ? { title }
                            : {
                                title,
                                url,
                                description,
                                topicId: resourceTopic || null,
                              },
                        ),
                      composer === "topic" ? "Topic saved" : "Resource added",
                      true,
                    );
                  }}
                >
                  <div className="cw-section-heading">
                    <div>
                      <h2>
                        {composer === "topic"
                          ? renameId
                            ? "Rename topic"
                            : "Create a topic"
                          : "Add a resource"}
                      </h2>
                    </div>
                    <button
                      type="button"
                      aria-label="Close editor"
                      disabled={busy}
                      onClick={() => setComposer(null)}
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <fieldset disabled={busy}>
                    <label>
                      Title
                      <input
                        required
                        autoFocus
                        maxLength={composer === "topic" ? 100 : 200}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={
                          composer === "topic"
                            ? "e.g. Week 01 · Understanding our world"
                            : "Give students a clear starting point"
                        }
                      />
                    </label>
                    {composer === "resource" && (
                      <>
                        <ClassworkResourcePicker
                          classId={selected}
                          disabled={busy}
                          onChoose={(item) => {
                            setTitle(item.title);
                            setUrl(item.url);
                          }}
                        />
                        <label>
                          Resource link
                          <input
                            required
                            maxLength={2000}
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="https://… or /elibrary/…/read"
                          />
                        </label>
                        <p className="cw-hint">
                          Paste an MRLC News article, E-library reader, Language
                          Quest course path, or an external HTTPS link. Courses
                          must be published and books available to students.
                        </p>
                        <label>
                          What should students focus on?
                          <textarea
                            rows={3}
                            maxLength={5000}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                          />
                        </label>
                        <label>
                          Topic
                          <select
                            value={resourceTopic}
                            onChange={(e) => setResourceTopic(e.target.value)}
                          >
                            <option value="">Not filed in a topic</option>
                            {data.topics.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <p className="cw-hint">
                          Students can open this link. To collect submissions,
                          create homework instead.
                        </p>
                      </>
                    )}
                    <div className="cw-form-actions">
                      <button
                        type="button"
                        className="cw-button"
                        onClick={() => setComposer(null)}
                      >
                        Cancel
                      </button>
                      <button
                        className="cw-button cw-button-primary"
                        type="submit"
                      >
                        {busy
                          ? "Saving…"
                          : composer === "topic"
                            ? "Save topic"
                            : "Add to classwork"}
                      </button>
                    </div>
                  </fieldset>
                </form>
              </section>
            )}
            <nav aria-label="Classwork views" className="work-tabs">
              <button
                aria-pressed={view === "queue"}
                onClick={() => changeView("queue")}
              >
                {teacher ? "Review queue" : "Due dates"}
              </button>
              <button
                aria-pressed={view === "all"}
                onClick={() => changeView("all")}
              >
                All classwork
              </button>
              <button
                aria-pressed={view === "topic"}
                onClick={() => changeView("topic")}
              >
                Topics
              </button>
              <Link
                aria-label="See all homework"
                to={teacher ? "/teacher/homework" : "/student/homework"}
                state={teacher ? { classId: selected } : undefined}
              >
                <span className="work-link-prefix">See all</span> homework{" "}
                <ArrowRight size={15} />
              </Link>
            </nav>
            <div className="cw-toolbar">
              <div className="cw-search">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search classwork"
                  value={query}
                  placeholder={
                    view === "queue"
                      ? teacher
                        ? "Search review queue"
                        : "Search due work"
                      : "Search classwork"
                  }
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {(view !== "queue" || !teacher) && (
                <select
                  aria-label="Classwork type"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  {kinds
                    .filter(
                      (k) =>
                        view !== "queue" ||
                        ["ALL", "HOMEWORK", "EXAM"].includes(k.id),
                    )
                    .map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.id === "ALL" ? "All types" : k.label}
                      </option>
                    ))}
                </select>
              )}
              {view === "all" && (
                <select
                  aria-label="Organize classwork view"
                  value={order}
                  onChange={(e) => setOrder(e.target.value as typeof order)}
                >
                  <option value="topic">Pinned, then newest</option>
                  <option value="deadline">Pinned, then deadline</option>
                </select>
              )}
              {view === "topic" && (
                <>
                  <select
                    aria-label="Filter by topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  >
                    <option value="all">All topics</option>
                    {data.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                    <option value="unfiled">Unfiled</option>
                  </select>
                  {teacher && (
                    <button
                      className="cw-button"
                      disabled={busyBrowsing}
                      onClick={() => startComposer("topic")}
                    >
                      <FolderPlus size={16} /> Create topic
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="work-list">
              {Array.from(groups, ([id, rows]) => {
                const sectionTopic =
                  view === "topic"
                    ? data.topics.find((t) => t.id === id)
                    : undefined;
                return (
                  <section key={id}>
                    <div className="work-group-title">
                      <h2>
                        {sectionTopic?.title ??
                          (id === "unfiled" ? "Unfiled" : id)}
                      </h2>
                      {view === "queue" && teacher ? (
                        <span>
                          {rows.length}{" "}
                          {rows.length === 1 ? "assignment" : "assignments"}
                        </span>
                      ) : (
                        <span>
                          {rows.length} {rows.length === 1 ? "item" : "items"}
                        </span>
                      )}
                      {teacher && sectionTopic && (
                        <button
                          className="cw-text-button"
                          disabled={busyBrowsing}
                          onClick={() => {
                            setRenameId(id);
                            setTitle(sectionTopic.title);
                            setComposer("topic");
                          }}
                        >
                          Rename
                        </button>
                      )}
                    </div>
                    {rows.map(renderItem)}
                    {!rows.length && (
                      <p className="cw-topic-empty">
                        {teacher
                          ? "Use Organize on any item to move it into this topic."
                          : "No work in this topic yet."}
                      </p>
                    )}
                  </section>
                );
              })}
              {!groups.size && (
                <div className="cw-empty">
                  <Layers size={24} />
                  {query || kind !== "ALL" || topic !== "all" ? (
                    <>
                      <h2>No matching classwork</h2>
                      <button
                        className="cw-button"
                        onClick={() => changeView(view)}
                      >
                        Clear filters
                      </button>
                    </>
                  ) : view === "queue" ? (
                    <>
                      <h2>
                        {teacher
                          ? "No submissions waiting for review"
                          : "No work due"}
                      </h2>
                      <button
                        className="cw-button"
                        onClick={() => changeView("all")}
                      >
                        Browse all classwork
                      </button>
                    </>
                  ) : (
                    <h2>
                      {teacher
                        ? "Assign homework or add a resource to get started."
                        : "No classwork yet"}
                    </h2>
                  )}
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
