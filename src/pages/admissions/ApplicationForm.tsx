import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { schoolDateKey } from '../../../shared/schoolTime';
import { apiSend } from '../../lib/api';
import { type Application, Field, label, panel, selectStyle, schoolDate } from './admissionUi';

type ProfileField = readonly [string, string, ('email' | 'date' | 'tel' | 'textarea' | readonly string[])?];
const sections: { title: string; fields: ProfileField[] }[] = [
  {
    title: 'Applicant',
    fields: [
      ['applicantName', 'Full name'],
      ['preferredName', 'Preferred name'],
      ['targetLevel', 'Target level'],
      ['dateOfBirth', 'Date of birth', 'date'],
      ['email', 'Applicant email', 'email'],
      ['contactNumber', 'Contact number', 'tel'],
      ['gender', 'Gender', ['MALE', 'FEMALE', 'OTHER']],
      ['country', 'Country'],
      ['address', 'Address', 'textarea'],
    ],
  },
  {
    title: 'Guardian and emergency contact',
    fields: [
      ['guardianName', 'Guardian name'],
      ['guardianRelationship', 'Relationship to applicant'],
      ['guardianPhone', 'Guardian phone', 'tel'],
      ['guardianEmail', 'Guardian email', 'email'],
      ['emergencyContactName', 'Emergency contact'],
      ['emergencyContactPhone', 'Emergency phone', 'tel'],
      ['emergencyContactRelationship', 'Emergency contact relationship'],
    ],
  },
  {
    title: 'Education and documents',
    fields: [
      ['previousSchool', 'Previous school'],
      ['previousEducationLevel', 'Previous education level'],
      ['previousEducationNotes', 'Previous education notes', 'textarea'],
      ['identityType', 'ID type', ['UNHCR_ID', 'PPN', 'CCN', 'PASSPORT', 'OTHER']],
      ['identityNumber', 'ID number'],
      ['legalDocumentationStatus', 'Documentation status', ['PENDING', 'VERIFIED', 'MISSING', 'EXPIRED']],
      ['boardingType', 'Boarding type', ['DAY', 'BOARDING']],
    ],
  },
  {
    title: 'Health and notes',
    fields: [
      ['allergies', 'Allergies'],
      ['medicationNotes', 'Medication notes'],
      ['medicalInformation', 'Medical information', 'textarea'],
      ['notes', 'Application notes', 'textarea'],
    ],
  },
];

function valueOf(app: Application | undefined, key: string) {
  const value = app?.[key as keyof Application];
  if (typeof value === 'string') return key === 'dateOfBirth' ? value.slice(0, 10) : value;
  return '';
}

export function Profile({ app }: { app: Application }) {
  return (
    <div className="divide-y divide-border">
      {sections.map(({ title, fields }) => {
        const visible = fields.filter(([key]) => key !== 'applicantName' && valueOf(app, key));
        if (!visible.length) return null;
        return (
          <section key={title} className="py-4 first:pt-0 last:pb-0">
            <h2 className="mb-3 text-lg font-semibold">{title}</h2>
            <dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
              {visible.map(([key, name, kind]) => {
                const value = valueOf(app, key);
                return (
                  <div key={key} className={kind === 'textarea' ? 'sm:col-span-2' : ''}>
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd className="whitespace-pre-wrap font-medium">
                      {kind === 'date' ? schoolDate(value) : Array.isArray(kind) ? label(value) : value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
      {!sections.some((s) => s.fields.some(([key]) => key !== 'applicantName' && valueOf(app, key))) && (
        <p className="text-sm text-muted-foreground">No additional details recorded.</p>
      )}
    </div>
  );
}

type FormProps = { app?: Application; onCancel: () => void; onSaved: (app: Application) => void };

export default function ApplicationForm({ app, onSaved, onCancel }: FormProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    try {
      const result = await apiSend<Application>(
        app ? '/api/admissions/' + app.id : '/api/admissions',
        app ? 'PUT' : 'POST',
        fields,
      );
      onSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the application.');
      setSaving(false);
    }
  };
  const defaults: Record<string, string> = { boardingType: 'DAY', legalDocumentationStatus: 'PENDING' };
  return (
    <form className="mx-auto max-w-4xl space-y-5 pb-16" onSubmit={submit}>
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{app ? 'Edit application' : 'New application'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Only the full name is required. You can add other details before enrollment.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </header>
      <fieldset disabled={saving} className={panel + ' divide-y divide-border'}>
        {sections.map(({ title, fields }) => (
          <section key={title} className="py-5 first:pt-0 last:pb-0">
            <h2 className="mb-4 text-lg font-semibold">{title}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map(([key, name, kind]) => {
                const value = valueOf(app, key) || defaults[key] || '';
                const required = key === 'applicantName';
                return (
                  <div key={key} className={kind === 'textarea' ? 'sm:col-span-2' : 'min-w-0'}>
                    <Field title={required ? name + ' *' : name}>
                      {kind === 'textarea' ? (
                        <Textarea name={key} defaultValue={value} rows={2} />
                      ) : typeof kind === 'object' ? (
                        <select name={key} defaultValue={value} className={selectStyle}>
                          {!defaults[key] && <option value="">Not specified</option>}
                          {value && !kind.includes(value) && <option value={value}>{value}</option>}
                          {kind.map((opt) => (
                            <option key={opt} value={opt}>
                              {label(opt)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          className="h-11"
                          name={key}
                          type={kind || 'text'}
                          required={required}
                          pattern={required ? '.*\\S.*' : undefined}
                          max={kind === 'date' ? schoolDateKey() : undefined}
                          defaultValue={value}
                          autoFocus={required}
                        />
                      )}
                    </Field>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? 'Saving…' : app ? 'Save changes' : 'Submit application'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
