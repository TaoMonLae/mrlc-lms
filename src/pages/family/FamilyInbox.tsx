import { useMemo, useState } from 'react';
import { Check, ChevronDown, Clock3, Pencil, RefreshCw, Search, Send, ShieldCheck } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useRequest } from '@/src/hooks/useRequest';
import { apiSend } from '@/src/lib/api';
import { type Scope, fieldClass, plainDateLabel } from './familyShared';
import {
  type FamilyLink,
  type InboxMessage,
  type InboxNotice,
  type InboxRow,
  linkRows,
  matches,
  messageRows,
  noticeRows,
  scopeOptions,
  stamp,
} from './familyInboxQueue';

const sections = {
  messages: {
    label: 'Messages',
    waiting: 'Awaiting reply',
    empty: 'New messages from guardians will appear here.',
  },
  absences: { label: 'Absence notices', waiting: 'New notices', empty: 'No pending or recent absence notices.' },
  links: {
    label: 'Family links',
    waiting: 'Awaiting choice',
    empty: 'No guardian accounts are linked to learners yet.',
  },
};
type Section = keyof typeof sections;
const sectionKeys = Object.keys(sections) as Section[];
const pageSize = 25;

type Draft = { text: string; excused: boolean; scopes: Scope[]; version: string | null };

function initialDraft(row: InboxRow): Draft {
  return {
    text: row.kind === 'message' ? (row.item.reply ?? '') : '',
    scopes: row.kind === 'link' ? row.item.consent.scopes : [],
    version: row.version,
    excused: true,
  };
}

function actionLabel(row: InboxRow, draft: Draft) {
  if (row.kind === 'message') return row.item.reply ? 'Send updated reply' : 'Send reply';
  if (row.kind === 'notice') return 'Acknowledge';
  return draft.scopes.length ? 'Save sharing choice' : 'Record no sharing';
}

async function saveRow(row: InboxRow, draft: Draft) {
  const text = draft.text.trim();
  if (row.kind === 'message') {
    await apiSend('/api/family/inbox/' + row.id, 'PATCH', { reply: text, expectedRepliedAt: draft.version });
    return 'Reply sent to ' + row.guardian + '.';
  }
  if (row.kind === 'notice') {
    const result = await apiSend<{ excusedRecords: number }>(
      '/api/family/absences/' + row.id + '/acknowledge',
      'PATCH',
      { staffNote: text || undefined, markExcused: draft.excused },
    );
    const count = result.excusedRecords;
    return (
      'Notice acknowledged for ' +
      row.learner +
      '. ' +
      (count
        ? count + (count === 1 ? ' record' : ' records') + ' marked excused.'
        : 'No attendance records changed.')
    );
  }
  await apiSend('/api/family/links/' + row.id + '/consent', 'PUT', {
    scopes: draft.scopes,
    note: text,
    expectedConsentAt: draft.version,
  });
  return 'Sharing choice recorded for ' + row.learner + '.';
}

const checkClass =
  'size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const bodyClass = 'max-w-[72ch] whitespace-pre-wrap text-sm leading-7 text-foreground [overflow-wrap:anywhere]';

function Details({
  row,
  draft,
  update,
  cancel,
  saving,
  error,
  save,
}: {
  row: InboxRow;
  draft?: Draft;
  update: (value: Draft) => void;
  cancel: () => void;
  saving: boolean;
  error?: string;
  save: (value: Draft) => void;
}) {
  const value = draft ?? initialDraft(row);
  const message = row.kind === 'message' ? row.item : null;
  const notice = row.kind === 'notice' ? row.item : null;
  const link = row.kind === 'link' ? row.item : null;
  const stale = value.version !== row.version;
  const editable = row.pending || (message && !!draft) || link?.basis === 'ADULT_CONSENT';
  const maximum = message ? 2000 : notice ? 1000 : 500;
  const minimum = message ? 2 : notice ? 0 : 3;
  const label = {
    message: message?.reply ? 'Update reply' : 'Reply to guardian',
    notice: 'Note to the family (optional)',
    link: 'How the learner answered',
  }[row.kind];
  const soon =
    link?.basis === 'MINOR' && link.adultFrom && new Date(link.adultFrom).getTime() - Date.now() < 60 * 86400000;

  return (
    <div id={'details-' + row.id} className="space-y-3 px-4 pb-5 text-sm [overflow-wrap:anywhere] sm:px-6">
      <p className="text-muted-foreground" data-no-i18n>
        {row.email}
        {notice && ' · ' + stamp(notice.createdAt)}
      </p>
      {!link && (
        <p className={bodyClass} data-no-i18n>
          {row.preview}
        </p>
      )}
      {message?.reply && (
        <>
          <div className="border-t border-border pt-3">
            <p className="font-medium" data-no-i18n>
              {message.repliedByName || 'MRLC office'}
              {message.repliedAt && ' · ' + stamp(message.repliedAt)}
            </p>
            <p className={bodyClass} data-no-i18n>
              {message.reply}
            </p>
          </div>
          {!draft && (
            <Button variant="outline" size="lg" onClick={() => update(value)}>
              <Pencil />
              Edit reply
            </Button>
          )}
        </>
      )}
      {notice?.acknowledgedAt && (
        <p className="text-muted-foreground">
          Acknowledged by{' '}
          <span data-no-i18n>
            {notice.acknowledgedByName} · {stamp(notice.acknowledgedAt)}
          </span>
        </p>
      )}
      {notice?.staffNote && (
        <p className={bodyClass} data-no-i18n>
          {notice.staffNote}
        </p>
      )}
      {link && (
        <>
          <p>{row.preview}</p>
          {soon && (
            <p>Turns 18 on {plainDateLabel(link.adultFrom!)}. Record their sharing choice once they turn 18.</p>
          )}
          {link.basis === 'AGE_UNKNOWN' && (
            <p>Add the learner’s date of birth to their student record to apply the correct sharing rule.</p>
          )}
          {link.consent.at && (
            <p className="text-muted-foreground">
              Recorded by{' '}
              <span data-no-i18n>
                {link.consent.byName} · {stamp(link.consent.at)} · {link.consent.note}
              </span>
            </p>
          )}
        </>
      )}
      {!editable && draft && (
        <div>
          <p className="font-medium">This record changed. Your draft was not sent.</p>
          <p className={bodyClass} data-no-i18n>
            {draft.text}
          </p>
          <Button variant="outline" size="lg" onClick={cancel}>
            Discard draft
          </Button>
        </div>
      )}
      {editable && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save(value);
          }}
          className="border-t border-border pt-3"
        >
          <fieldset disabled={saving} className="space-y-3">
            {link && (
              <fieldset>
                <legend className="font-semibold">The learner agrees to share</legend>
                <div className="flex flex-wrap gap-x-5">
                  {scopeOptions.map(({ key, label }) => (
                    <label key={key} className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        className={checkClass}
                        checked={value.scopes.includes(key)}
                        onChange={(event) =>
                          update({
                            ...value,
                            scopes: event.target.checked
                              ? [...value.scopes, key]
                              : value.scopes.filter((scope) => scope !== key),
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {!value.scopes.length && (
                  <p className="text-muted-foreground">No learning, attendance or fee records will be shared.</p>
                )}
              </fieldset>
            )}
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={'draft-' + row.id} className="font-semibold">
                  {label}
                </label>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {value.text.length} / {maximum}
                </span>
              </div>
              {message?.reply && (
                <p className="mt-1 text-muted-foreground">
                  This replaces the previous reply and alerts the guardian again.
                </p>
              )}
              <textarea
                id={'draft-' + row.id}
                rows={message ? 3 : 2}
                maxLength={maximum}
                required={minimum > 0}
                placeholder={
                  link
                    ? 'Signed consent form at the office, 19 Nov'
                    : message
                      ? 'Write a reply in the family’s preferred language.'
                      : 'Add a note for the guardian.'
                }
                value={value.text}
                onChange={(event) => update({ ...value, text: event.target.value })}
                className={cn(fieldClass, 'resize-y py-2 text-base leading-7 sm:text-sm sm:leading-7')}
              />
              {value.text && value.text.trim().length < minimum && (
                <p className="text-muted-foreground">Enter at least {minimum} characters.</p>
              )}
            </div>
            {notice && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className={checkClass}
                  checked={value.excused}
                  onChange={(event) => update({ ...value, excused: event.target.checked })}
                />
                Change existing absent marks to excused for these dates
              </label>
            )}
            {stale && (
              <p role="alert" className="text-destructive">
                This record changed while you were editing. Copy any text you need, then discard this draft and
                review the update.
              </p>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                size="lg"
                disabled={
                  saving || stale || value.text.trim().length < minimum || message?.reply === value.text.trim()
                }
              >
                {message ? <Send /> : notice ? <Check /> : <ShieldCheck />}
                {saving ? 'Saving…' : actionLabel(row, value)}
              </Button>
              {draft && (
                <Button type="button" variant="ghost" size="lg" onClick={cancel}>
                  Discard draft
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}

type QueueProps = { section: Section; rows?: InboxRow[]; error?: string; retry: () => void };

function Queue({ section, rows, error, retry }: QueueProps) {
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null);
  const [success, setSuccess] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const filtered = useMemo(
    () => rows?.filter((row) => (!pending || row.pending) && (!query || matches(row, query))) ?? [],
    [rows, pending, query],
  );
  const visible = filtered.slice(0, limit);
  const info = sections[section];
  const discard = (id: string) => {
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setFailure(null);
  };
  const save = async (row: InboxRow, value: Draft) => {
    if (saving || value.version !== row.version) return;
    setSaving(row.id);
    setSuccess('');
    setFailure(null);
    try {
      const result = await saveRow(row, value);
      setSuccess(result);
      discard(row.id);
      setSelected(null);
      retry();
    } catch (reason) {
      setFailure({
        id: row.id,
        message: reason instanceof Error ? reason.message : 'Unable to save. Please try again.',
      });
    } finally {
      setSaving(null);
    }
  };
  return (
    <>
      {section === 'links' && (
        <p className="mb-4 max-w-[72ch] leading-6 text-muted-foreground">
          Ask learners aged 18 or older what their family can see. Guardians can always read school updates and
          schedules, send messages and report absences.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 pb-3">
        <label className="relative flex min-w-0 flex-1 basis-full items-center sm:max-w-md sm:basis-56">
          <Search
            className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={'Search ' + info.label.toLowerCase()}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(pageSize);
            }}
            className={cn(fieldClass, 'mt-0 pl-10 text-base sm:text-sm')}
            placeholder="Search by learner, ID or guardian"
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 font-medium sm:ml-auto">
          <input
            type="checkbox"
            checked={pending}
            onChange={(event) => {
              setPending(event.target.checked);
              setLimit(pageSize);
            }}
            className={checkClass}
          />
          {info.waiting}
        </label>
        <Button
          variant="outline"
          size="lg"
          disabled={!!saving || (!rows && !error)}
          onClick={() => {
            setSuccess('');
            setFailure(null);
            retry();
          }}
        >
          <RefreshCw />
          Refresh
        </Button>
      </div>
      {success && (
        <p role="status" className="mb-3 font-medium text-success">
          {success}
        </p>
      )}
      {error ? (
        <div className="flex flex-wrap items-center gap-3 py-6">
          <p role="alert" className="text-destructive">
            {error}
          </p>
          <Button variant="outline" size="lg" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : !rows ? (
        <div
          role="status"
          aria-label={'Loading ' + info.label.toLowerCase()}
          className="h-40 rounded-lg border border-border bg-card motion-safe:animate-pulse"
        />
      ) : !rows.length ? (
        <p className="py-10 text-center text-muted-foreground">{info.empty}</p>
      ) : !visible.length ? (
        <div className="py-10 text-center">
          <p role="status">No matches in {info.label.toLowerCase()}.</p>
          <Button
            variant="ghost"
            size="lg"
            onClick={() => {
              setPending(false);
              setQuery('');
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {visible.map((row) => {
              const expanded = selected === row.id;
              return (
                <li key={row.id}>
                  <h2>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={expanded ? 'details-' + row.id : undefined}
                      disabled={!!saving}
                      onClick={() => {
                        setSelected(expanded ? null : row.id);
                        setSuccess('');
                      }}
                      className="flex w-full items-center gap-3 rounded-md px-4 py-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
                    >
                      <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <span className="text-base font-semibold leading-relaxed">
                            <span data-no-i18n>{row.learner}</span>{' '}
                            <span className="text-sm font-normal text-muted-foreground">
                              · {row.kind === 'link' ? 'Guardian' : 'From'}{' '}
                              <span data-no-i18n>{row.guardian}</span>
                            </span>
                          </span>
                          <span
                            className={
                              'inline-flex items-center gap-1.5 text-sm font-medium ' +
                              (row.pending ? 'text-warning' : 'text-muted-foreground')
                            }
                          >
                            {row.pending && <Clock3 className="size-4" aria-hidden="true" />}
                            {row.status}
                          </span>
                        </span>
                        <span className="block text-xs leading-5 text-muted-foreground">{row.meta}</span>
                        {!expanded && (
                          <span className="block truncate leading-6" data-no-i18n>
                            {drafts[row.id] && <strong className="text-primary">Draft · </strong>}
                            {row.preview}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={'size-4 shrink-0 text-muted-foreground ' + (expanded ? 'rotate-180' : '')}
                        aria-hidden="true"
                      />
                    </button>
                  </h2>
                  {expanded && (
                    <Details
                      row={row}
                      draft={drafts[row.id]}
                      update={(value) => setDrafts((current) => ({ ...current, [row.id]: value }))}
                      cancel={() => discard(row.id)}
                      saving={!!saving}
                      error={failure?.id === row.id ? failure.message : undefined}
                      save={(draft) => save(row, draft)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <p className="text-xs text-muted-foreground" role="status">
              {visible.length} of {filtered.length} shown
              {section === 'messages' && rows.length >= 200 && ' · Includes up to 200 recent replies'}
              {section === 'absences' && ' · All pending notices and the last 30 days'}
            </p>
            {filtered.length > limit && (
              <Button size="lg" variant="outline" onClick={() => setLimit(limit + pageSize)}>
                Show more
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}

export default function FamilyInbox() {
  const messages = useRequest<InboxMessage[]>('/api/family/inbox');
  const notices = useRequest<InboxNotice[]>('/api/family/absences/inbox');
  const links = useRequest<FamilyLink[]>('/api/family/links');
  const queues = {
    messages: { ...messages, rows: useMemo(() => messages.data && messageRows(messages.data), [messages.data]) },
    absences: { ...notices, rows: useMemo(() => notices.data && noticeRows(notices.data), [notices.data]) },
    links: { ...links, rows: useMemo(() => links.data && linkRows(links.data), [links.data]) },
  };
  return (
    <div className="mx-auto max-w-[1000px] space-y-4 pb-16 text-foreground">
      <h1 className="text-2xl font-bold">Family inbox</h1>
      <Tabs defaultValue="messages" className="gap-4">
        <div className="border-b border-border">
          <TabsList
            variant="line"
            aria-label="Family inbox"
            className="grid w-full grid-cols-3 gap-0 p-0 group-data-horizontal/tabs:h-auto sm:flex sm:w-fit"
          >
            {sectionKeys.map((section) => {
              const pending = queues[section].rows?.filter((row) => row.pending).length;
              return (
                <TabsTrigger
                  key={section}
                  value={section}
                  className="h-full min-h-12 min-w-0 flex-col justify-start gap-1 whitespace-normal px-1 py-2 leading-5 text-muted-foreground after:bg-primary group-data-horizontal/tabs:after:bottom-0 data-active:text-primary sm:flex-none sm:flex-row sm:gap-2 sm:px-4 dark:data-active:text-primary"
                >
                  {section === 'absences' ? (
                    <>
                      <span className="sm:hidden" aria-hidden="true">
                        Absences
                      </span>
                      <span className="max-sm:sr-only">{sections[section].label}</span>
                    </>
                  ) : (
                    sections[section].label
                  )}
                  {!!pending && (
                    <span
                      className="min-w-5 rounded bg-muted px-1.5 text-xs font-semibold leading-5 text-foreground tabular-nums"
                      aria-label={pending + ' ' + sections[section].waiting.toLowerCase()}
                    >
                      {pending}
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {sectionKeys.map((section) => (
          <TabsContent key={section} value={section} keepMounted>
            <Queue section={section} {...queues[section]} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
