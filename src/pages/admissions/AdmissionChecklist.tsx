import { useState, type FormEvent } from 'react';
import { Download, Paperclip, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { apiSend, authHeaders, downloadAuthenticatedFile } from '../../lib/api';
import {
  type AdmissionDocument,
  type Application,
  type RunAction,
  checklistSummary,
  Field,
  label,
  panel,
  selectStyle,
} from './admissionUi';

const statuses = ['PENDING', 'RECEIVED', 'VERIFIED', 'REJECTED', 'NOT_REQUIRED'];

type Props = { app: Application; editable: boolean; busy: string; run: RunAction; refresh: () => Promise<void> };

export default function AdmissionChecklist({ app, editable, busy, run, refresh }: Props) {
  const [target, setTarget] = useState<AdmissionDocument | 'new'>();
  const existing = target === 'new' ? undefined : target;
  const path = '/api/admissions/' + app.id + '/documents';

  function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    if (existing) {
      body.set('documentId', existing.id);
      body.set('title', existing.title);
    }
    if (!body.get('checklistStatus')) body.delete('checklistStatus');
    run(
      'upload',
      async () => {
        const res = await fetch(path, { method: 'POST', headers: authHeaders(), body });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Document could not be saved.');
        setTarget(undefined);
        await refresh();
      },
      'Document saved',
    );
  }
  function update(doc: AdmissionDocument, status: string) {
    run(
      doc.id,
      async () => {
        await apiSend(path + '/' + doc.id, 'PUT', { title: doc.title, checklistStatus: status });
        await refresh();
      },
      'Checklist updated',
    );
  }

  return (
    <section className={panel}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Documents</h2>
          <p className="text-sm text-muted-foreground">{checklistSummary(app.documents)}</p>
        </div>
        {editable && !target && (
          <Button type="button" variant="outline" disabled={!!busy} onClick={() => setTarget('new')}>
            <Plus aria-hidden />
            Add item
          </Button>
        )}
      </header>
      <ul className="mt-3 divide-y divide-border">
        {app.documents.map((doc) => (
          <li key={doc.id} className="py-3 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm font-medium">{doc.title}</div>
                {doc.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{doc.notes}</p>}
                {doc.fileUrl ? (
                  <button
                    type="button"
                    className="flex min-h-10 items-center gap-2 text-left text-sm font-medium text-primary hover:underline disabled:opacity-60"
                    disabled={!!busy}
                    onClick={() =>
                      run('file-' + doc.id, () =>
                        downloadAuthenticatedFile(path + '/' + doc.id + '/file', doc.fileName || doc.title),
                      )
                    }
                  >
                    <Download aria-hidden className="size-4 shrink-0" />
                    {busy === 'file-' + doc.id ? 'Downloading…' : doc.fileName || 'Download file'}
                  </button>
                ) : (
                  editable &&
                  doc.checklistStatus !== 'NOT_REQUIRED' && (
                    <button
                      type="button"
                      aria-label={'Attach file to ' + doc.title}
                      className="flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary hover:underline disabled:opacity-60"
                      disabled={!!busy || !!target}
                      onClick={() => setTarget(doc)}
                    >
                      <Paperclip aria-hidden className="size-4" />
                      Attach file
                    </button>
                  )
                )}
              </div>
              {editable ? (
                <select
                  aria-label={doc.title + ' status'}
                  disabled={!!busy || existing?.id === doc.id}
                  className={selectStyle + ' sm:w-36'}
                  value={doc.checklistStatus}
                  onChange={(e) => update(doc, e.target.value)}
                >
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-muted-foreground">{label(doc.checklistStatus)}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {editable && target && (
        <form onSubmit={upload} className="mt-4 border-t border-border pt-4">
          <fieldset className="min-w-0 space-y-3" disabled={!!busy}>
            <legend className="text-base font-semibold">
              {existing ? 'Attach file to ' + existing.title : 'New checklist item'}
            </legend>
            {!existing && (
              <>
                <Field title="Document title *">
                  <Input name="title" required autoFocus />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field title="Document type">
                    <Input name="documentType" placeholder="Other" />
                  </Field>
                  <Field title="Checklist status">
                    <select name="checklistStatus" className={selectStyle}>
                      <option value="">Automatic</option>
                      {statuses.map((s) => (
                        <option key={s} value={s}>
                          {label(s)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field title="Document notes">
                  <Textarea name="notes" />
                </Field>
              </>
            )}
            <Field title={existing ? 'File *' : 'File (optional)'}>
              <Input
                name="file"
                type="file"
                autoFocus={!!existing}
                required={!!existing}
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.webp,.png,.txt"
              />
            </Field>
            <p className="text-sm text-muted-foreground">
              PDF, Word, JPG, PNG, WebP or TXT up to 25 MB.{' '}
              {existing
                ? 'Attaching a file marks it as received.'
                : 'Automatic status marks files as received and empty items as pending.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">{busy === 'upload' ? 'Saving…' : 'Save document'}</Button>
              <Button type="button" variant="ghost" onClick={() => setTarget(undefined)}>
                Cancel
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
