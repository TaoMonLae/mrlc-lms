import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ArrowLeft, GraduationCap, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  TemporaryCredentialsDialog,
  type TemporaryCredential,
} from '@/src/components/auth/TemporaryCredentialsDialog';
import { schoolDateKey } from '../../../shared/schoolTime';
import { useRequest } from '../../hooks/useRequest';
import { apiGet, apiSend } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import ApplicationForm, { Profile } from './ApplicationForm';
import AdmissionChecklist from './AdmissionChecklist';
import {
  type Application,
  type RunAction,
  decisions,
  Field,
  label,
  Loading,
  panel,
  RequestError,
  schoolClock,
  schoolDate,
  schoolDateTime,
  selectStyle,
  stages,
  Status,
} from './admissionUi';

type Enrollment = {
  student: { studentCode: string; user: { firstName: string; lastName: string; email: string } };
  application: Application;
  temporaryPassword?: string;
};
type ClassOption = { id: string; name: string; academicYear: string };

export default function AdmissionDetail() {
  const { id } = useParams();
  const { state } = useLocation();
  const { data, error, retry } = useRequest<Application>(id ? '/api/admissions/' + id : undefined);
  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-16 [overflow-wrap:anywhere]">
      <Link to="/admissions" state={state} className={buttonVariants({ variant: 'ghost', className: '-ml-3' })}>
        <ArrowLeft aria-hidden />
        Back to admissions
      </Link>
      {error ? (
        <RequestError message={error} retry={retry} />
      ) : data ? (
        <ApplicationReview key={data.id} initial={data} />
      ) : (
        <Loading />
      )}
    </div>
  );
}

function ApplicationReview({ initial }: { initial: Application }) {
  const [app, setApp] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [stale, setStale] = useState(false);
  const [credentials, setCredentials] = useState<TemporaryCredential[]>([]);
  const { isAdmin, hasPermission } = usePermissions();
  const path = '/api/admissions/' + app.id;
  const editable = hasPermission('manage_admissions') && !app.convertedStudentId && app.status !== 'ENROLLED';
  const run: RunAction = async (key, action, message) => {
    if (busy) return;
    setBusy(key);
    try {
      await action();
      if (message) toast.success(message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not complete this action. Please try again.');
    } finally {
      setBusy('');
    }
  };
  const refresh = async () => {
    try {
      setApp(await apiGet<Application>(path, { timeoutMs: 30000 }));
      setStale(false);
    } catch {
      setStale(true);
    }
  };

  if (editing)
    return (
      <ApplicationForm
        app={app}
        onCancel={() => setEditing(false)}
        onSaved={(updated) => {
          setApp(updated);
          setEditing(false);
          toast.success('Application updated');
        }}
      />
    );

  return (
    <>
      <TemporaryCredentialsDialog
        credentials={credentials}
        accountLabel="student"
        onDone={() => setCredentials([])}
      />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold leading-relaxed">{app.applicantName}</h1>
            <Status status={app.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {[app.applicationNo, app.targetLevel, 'Submitted ' + schoolDate(app.submittedAt)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {editable && (
          <Button type="button" variant="outline" disabled={!!busy} onClick={() => setEditing(true)}>
            <Pencil aria-hidden />
            Edit application
          </Button>
        )}
        {isAdmin && app.convertedStudentId && (
          <Link to={'/students/' + app.convertedStudentId} className={buttonVariants()}>
            <GraduationCap aria-hidden />
            Open student profile
          </Link>
        )}
      </header>
      {stale && (
        <RequestError
          message="Changes saved. Reload to see the latest checklist."
          retry={() => run('refresh', refresh)}
        />
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,36%)]">
        <aside className={'space-y-4 lg:col-start-2 lg:row-start-1 ' + panel}>
          <h2 className="text-lg font-semibold">Application review</h2>
          {app.interviewAt && (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Interview · {schoolDateTime(app.interviewAt)}</h3>
              <p className="text-muted-foreground">
                {[app.interviewMode && label(app.interviewMode), app.interviewLocation]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {app.interviewNotes && <p className="whitespace-pre-wrap">{app.interviewNotes}</p>}
            </div>
          )}
          {app.decisionAt && (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Decision · {schoolDateTime(app.decisionAt)}</h3>
              {app.decisionByName && <p className="text-muted-foreground">{app.decisionByName}</p>}
              {app.decisionNotes && <p className="whitespace-pre-wrap">{app.decisionNotes}</p>}
            </div>
          )}
          {editable ? (
            <ReviewActions
              key={app.status}
              app={app}
              busy={busy}
              run={run}
              save={setApp}
              showCredentials={setCredentials}
            />
          ) : (
            app.status === 'ENROLLED' && (
              <p className="text-sm text-muted-foreground">
                Enrollment complete. The application is now read-only.
              </p>
            )
          )}
        </aside>
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <section className={panel}>
            <Profile app={app} />
          </section>
          <AdmissionChecklist app={app} editable={editable} busy={busy} run={run} refresh={refresh} />
          <section className={panel}>
            <h2 className="mb-3 text-lg font-semibold">Application history</h2>
            <ol className="divide-y divide-border text-sm">
              {app.timeline
                .slice()
                .reverse()
                .map((event) => (
                  <li key={event.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="font-medium">{event.title}</div>
                    {event.toStatus && (
                      <p>
                        {event.fromStatus && label(event.fromStatus) + ' → '}
                        {label(event.toStatus)}
                      </p>
                    )}
                    {event.description && <p className="whitespace-pre-wrap">{event.description}</p>}
                    <p className="text-muted-foreground">
                      {[schoolDateTime(event.createdAt), event.createdByName].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
            </ol>
            {!app.timeline.length && <p className="text-sm text-muted-foreground">No changes recorded.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

type ReviewProps = {
  app: Application;
  busy: string;
  run: RunAction;
  save: (app: Application) => void;
  showCredentials: (credentials: TemporaryCredential[]) => void;
};

function ReviewActions({ app, busy, run, save, showCredentials }: ReviewProps) {
  const [action, setAction] = useState(app.status === 'APPROVED' ? 'convert' : 'decision');
  const classes = useRequest<ClassOption[]>(action === 'convert' ? '/api/admissions/class-options' : undefined);
  const path = '/api/admissions/' + app.id + '/' + action;
  const interviewTime = app.interviewAt
    ? schoolDateKey(new Date(app.interviewAt)) + 'T' + schoolClock(app.interviewAt)
    : '';
  const actionLabels: Record<string, string> = {
    decision: 'Record decision',
    interview: app.interviewAt ? 'Update interview' : 'Schedule interview',
    status: 'Change status',
    convert: 'Enroll student',
  };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (action === 'convert') {
      run(action, async () => {
        const result = await apiSend<Enrollment>(path, 'POST', {
          ...body,
          classId: body.classId || null,
          password: body.password || undefined,
        });
        save(result.application);
        if (result.temporaryPassword) {
          const { firstName, lastName, email } = result.student.user;
          showCredentials([
            {
              name: [firstName, lastName].filter(Boolean).join(' '),
              email,
              temporaryPassword: result.temporaryPassword,
            },
          ]);
        }
        toast.success('Enrolled as ' + result.student.studentCode);
      });
    } else {
      run(
        action,
        async () => save(await apiSend<Application>(path, 'POST', body)),
        action === 'interview'
          ? 'Interview scheduled'
          : action === 'decision'
            ? 'Decision recorded'
            : 'Status updated',
      );
    }
  }

  return (
    <form onSubmit={submit}>
      <fieldset className="min-w-0 space-y-3" disabled={!!busy}>
        <Field title="Next action">
          <select className={selectStyle} value={action} onChange={(e) => setAction(e.target.value)}>
            {app.status === 'APPROVED' && <option value="convert">Enroll student</option>}
            <option value="decision">Record decision</option>
            <option value="interview">{actionLabels.interview}</option>
            <option value="status">Change status</option>
          </select>
        </Field>
        <div key={action} className="space-y-3">
          {action === 'convert' ? (
            <>
              {classes.error ? (
                <RequestError message={classes.error} retry={classes.retry} />
              ) : !classes.data ? (
                <Loading />
              ) : (
                <Field title="Class">
                  <select name="classId" className={selectStyle} defaultValue={app.targetClassId || ''}>
                    <option value="">Unassigned</option>
                    {classes.data.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.academicYear}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {classes.data && app.targetClassId && !classes.data.some(c => c.id === app.targetClassId) && (
                <p className="text-sm text-muted-foreground">The original class is unavailable. Choose an active class or leave the student unassigned.</p>
              )}
              <Field title="Enrollment date">
                <Input
                  name="enrollmentDate"
                  type="date"
                  min={app.dateOfBirth?.slice(0, 10)}
                  defaultValue={schoolDateKey()}
                  required
                />
              </Field>
              <details>
                <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
                  Student ID and password
                </summary>
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Leave blank to generate a student ID and a temporary password.
                  </p>
                  <Field title="Student ID">
                    <Input name="studentCode" autoComplete="off" />
                  </Field>
                  <Field title="Initial password (8 or more characters)">
                    <Input name="password" type="password" minLength={8} autoComplete="new-password" />
                  </Field>
                </div>
              </details>
              <p className="text-sm text-muted-foreground">
                Enrollment creates a student account{app.email ? ' for ' + app.email : ''} and makes this
                application read-only.
              </p>
            </>
          ) : action === 'interview' ? (
            <>
              <Field title="Interview date and time (MYT)">
                <Input type="datetime-local" name="interviewAt" defaultValue={interviewTime} required />
              </Field>
              <Field title="Interview mode">
                <Input
                  name="interviewMode"
                  defaultValue={app.interviewMode ? label(app.interviewMode) : 'In person'}
                />
              </Field>
              <Field title="Location or link">
                <Input name="interviewLocation" defaultValue={app.interviewLocation || ''} />
              </Field>
              <Field title="Interview notes">
                <Textarea name="interviewNotes" defaultValue={app.interviewNotes || ''} />
              </Field>
            </>
          ) : (
            <>
              <Field title={action === 'decision' ? 'Decision' : 'New status'}>
                <select name="status" className={selectStyle} defaultValue="" required>
                  <option value="" disabled>
                    {action === 'decision' ? 'Choose a decision' : 'Choose a status'}
                  </option>
                  {(action === 'decision' ? decisions : stages)
                    .filter((s) => s !== app.status)
                    .map((s) => (
                      <option key={s} value={s}>
                        {label(s)}
                      </option>
                    ))}
                </select>
              </Field>
              <Field title={action === 'decision' ? 'Decision notes' : 'Reason for change'}>
                <Textarea name={action === 'decision' ? 'decisionNotes' : 'notes'} rows={3} />
              </Field>
            </>
          )}
          {app.decisionAt && action !== 'convert' && (
            <p className="text-sm text-muted-foreground">
              This replaces the current decision. Previous decisions stay in the application history.
            </p>
          )}
        </div>
        <Button
          type="submit"
          className="w-full"
          size="lg"
          disabled={!!busy || (action === 'convert' && !classes.data)}
        >
          {busy === action ? 'Saving…' : actionLabels[action]}
        </Button>
      </fieldset>
    </form>
  );
}
