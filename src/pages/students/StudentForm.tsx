import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { z } from 'zod';
import type { studentCreate } from '../../../lib/studentRecords';
import { schoolDateKey } from '../../../shared/schoolTime';
import {
  studentClassLabels,
  studentGenders,
  studentStatuses,
  type StudentClass,
} from '../../../shared/studentRecords';
import { studentStatus } from './studentDirectory';
import { useRequest } from '../../hooks/useRequest';
import { apiSend } from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { Image as ImageIcon, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { ProfilePhotoUploader } from '@/src/components/profile/ProfilePhotoUploader';
import { ProfilePhotoCropDialog } from '@/src/components/profile/ProfilePhotoCropDialog';
import { useAuth } from '../../providers/AuthProvider';
import { STUDENT_COUNCIL_ROLES, STUDENT_COUNCIL_ROLE_LABELS } from '../../../shared/studentCouncil';
import {
  TemporaryCredentialsDialog,
  type TemporaryCredential,
} from '@/src/components/auth/TemporaryCredentialsDialog';

type Fields = z.input<typeof studentCreate>;
export type StudentFormRecord = Omit<Fields, 'firstName' | 'lastName' | 'email' | 'studentCode'> & {
  id: string;
  studentCode: string;
  profilePhotoUrl?: string;
  user?: { firstName: string; lastName: string; email: string; profilePhotoUrl?: string } | null;
  class?: StudentClass;
};
interface StudentFormProps {
  initialData?: StudentFormRecord;
  isEdit?: boolean;
}

const COUNTRY_OPTIONS = [
  'Malaysia',
  'Myanmar',
  'Thailand',
  'Bangladesh',
  'India',
  'Indonesia',
  'Pakistan',
  'Philippines',
  'Somalia',
  'Sri Lanka',
  'Syria',
  'Yemen',
  'Other',
];

const ID_TYPE_OPTIONS = [
  { value: 'UNHCR_ID', label: 'UNHCR ID' },
  { value: 'PPN', label: 'PPN' },
  { value: 'CCN', label: 'Community Card Number (CCN)' },
];

const EDUCATION_LEVELS = [
  'No Formal Education',
  'Primary School',
  'Secondary School',
  'GED Preparation',
  'GED Certificate',
  'Some College',
  "Bachelor's Degree",
  "Master's Degree",
  'Other',
];

const LEGAL_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'INCOMPLETE', label: 'Incomplete' },
  { value: 'NOT_REQUIRED', label: 'Not Required' },
];

const sectionClass = 'bg-card rounded-sm border border-border p-4 sm:p-6';
const headingClass = 'text-lg font-semibold text-foreground mb-4 border-b border-border pb-3';
const options = (values: readonly string[]) => values.map((value) => ({ value, label: studentStatus(value) }));

function initialValues(record?: StudentFormRecord): Record<string, string> {
  const values: Record<string, string> = {
    status: 'ACTIVE',
    boardingType: 'DAY',
    enrollmentDate: schoolDateKey(),
  };
  if (!record) return values;
  for (const [key, value] of Object.entries(record)) if (typeof value === 'string') values[key] = value;
  for (const key of ['firstName', 'lastName', 'email'] as const) values[key] = record.user?.[key] || '';
  values.classId = record.classId || record.class?.id || '';
  values.dateOfBirth = record.dateOfBirth?.slice(0, 10) || '';
  if (record.enrollmentDate) values.enrollmentDate = schoolDateKey(new Date(record.enrollmentDate));
  return values;
}

export default function StudentForm({ initialData, isEdit = false }: StudentFormProps) {
  const { user } = useAuth();
  const canEditPhoto = user?.role === 'ADMIN';
  const navigate = useNavigate();
  const { state } = useLocation();
  const back = () => navigate(initialData ? '/students/' + initialData.id : '/students', { state });
  const [newCredentials, setNewCredentials] = useState<TemporaryCredential[]>([]);
  const { data: classes, error: classError, retry } = useRequest<StudentClass[]>('/api/classes');
  const [defaults] = useState(() => initialValues(initialData));
  const [error, setError] = useState('');
  const classLabels = studentClassLabels(
    (classes ?? []).filter((c) => !c.status || c.status === 'ACTIVE' || c.id === defaults.classId),
  );
  if (defaults.classId && !classLabels.has(defaults.classId))
    classLabels.set(defaults.classId, initialData?.class?.name || 'Current class');
  const unlinked = isEdit && !initialData?.user;
  const [saving, setSaving] = useState(false);
  const isSubmitting = saving || newCredentials.length > 0;
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(
    initialData?.profilePhotoUrl || initialData?.user?.profilePhotoUrl || null,
  );
  const [pendingProfilePhoto, setPendingProfilePhoto] = useState<File | null>(null);
  const [pendingProfilePhotoPreview, setPendingProfilePhotoPreview] = useState<string | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  useEffect(
    () => () => {
      if (pendingProfilePhotoPreview) URL.revokeObjectURL(pendingProfilePhotoPreview);
    },
    [pendingProfilePhotoPreview],
  );

  const handlePendingPhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditPhoto) return;
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Profile picture must be 5 MB or smaller');
      event.target.value = '';
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error('Profile picture must be an image file');
      event.target.value = '';
      return;
    }
    setPendingCropFile(file);
    event.target.value = '';
  };

  const acceptPendingCrop = (file: File) => {
    if (pendingProfilePhotoPreview) URL.revokeObjectURL(pendingProfilePhotoPreview);
    setPendingProfilePhoto(file);
    setPendingProfilePhotoPreview(URL.createObjectURL(file));
    setPendingCropFile(null);
  };

  const uploadPendingProfilePhoto = async (studentId: string) => {
    if (!pendingProfilePhoto || !canEditPhoto) return;
    const token = sessionStorage.getItem('auth_token') ?? '';
    const body = new FormData();
    body.append('file', pendingProfilePhoto);
    body.append('targetType', 'student');
    body.append('targetId', studentId);
    const res = await fetch('/api/profile-photo', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error || 'Student saved, but profile picture upload failed');
  };

  function field(
    key: keyof Fields,
    label: string,
    config: {
      type?: string;
      required?: boolean;
      hint?: string;
      choices?: { value: string; label: string }[];
      empty?: string;
      disabled?: boolean;
    } = {},
  ) {
    const { type = 'text', required, choices, hint, disabled, empty } = config;
    const value = defaults[key] || '';
    const attrs = {
      id: key,
      name: key,
      required,
      disabled,
      defaultValue: value,
      'aria-describedby': hint ? key + '-hint' : undefined,
    };
    return (
      <div className="min-w-0 space-y-2" key={key}>
        <Label htmlFor={key}>
          {label}
          {required && (
            <span aria-hidden className="text-destructive">
              {' '}
              *
            </span>
          )}
        </Label>
        {choices ? (
          <select
            id={key}
            name={key}
            required={required}
            disabled={disabled}
            defaultValue={value}
            aria-describedby={attrs['aria-describedby']}
            className="h-11 w-full min-w-0 rounded-sm border border-input bg-card px-2 text-base focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 md:text-sm"
          >
            {!required && <option value="">{empty || 'Not recorded'}</option>}
            {value && !choices.some((choice) => choice.value === value) && <option value={value}>{value}</option>}
            {choices.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : type === 'textarea' ? (
          <Textarea {...attrs} rows={3} />
        ) : (
          <Input
            {...attrs}
            type={type}
            max={key === 'dateOfBirth' ? schoolDateKey() : undefined}
            className="h-11"
          />
        )}
        {hint && (
          <p id={key + '-hint'} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const form = event.currentTarget;
    const payload: Record<string, string | null> = {};
    for (const [key, input] of new FormData(form)) {
      if (typeof input !== 'string') continue;
      const value = input.trim();
      if (isEdit ? value === (defaults[key] || '') : !value) continue;
      payload[key] = value || null;
    }
    if (!isEdit && !payload.email) {
      const id = payload.studentCode?.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!id) {
        setError('Enter an email or a student ID that contains letters A–Z or numbers.');
        form.querySelector<HTMLInputElement>('#email')?.focus();
        return;
      }
      payload.email = id + '@mrlc-student.edu';
    }
    if ('emergencyContactName' in payload || 'emergencyContactPhone' in payload) {
      payload.emergencyContact =
        ['emergencyContactName', 'emergencyContactPhone']
          .map((key) => (key in payload ? payload[key] : defaults[key]))
          .filter(Boolean)
          .join(' - ') || null;
    }
    if (isEdit && !Object.keys(payload).length) {
      back();
      return;
    }
    setError('');
    setSaving(true);
    try {
      const savedStudent = await apiSend<StudentFormRecord & { temporaryPassword?: string }>(
        initialData ? '/api/students/' + initialData.id : '/api/students',
        isEdit ? 'PUT' : 'POST',
        payload,
      );
      const credentials: TemporaryCredential[] =
        !isEdit && savedStudent?.temporaryPassword
          ? [
              {
                name: [savedStudent.user?.firstName, savedStudent.user?.lastName].filter(Boolean).join(' '),
                email: savedStudent.user?.email ?? '',
                temporaryPassword: savedStudent.temporaryPassword,
              },
            ]
          : [];
      if (credentials.length) setNewCredentials(credentials);

      if (!isEdit && savedStudent?.id && pendingProfilePhoto) {
        try {
          await uploadPendingProfilePhoto(savedStudent.id);
        } catch {
          toast.error('Student saved, but the profile photo could not be uploaded.');
        }
      }

      toast.success(isEdit ? 'Student updated successfully' : 'Student enrolled successfully');
      if (credentials.length) return;
      back();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <TemporaryCredentialsDialog credentials={newCredentials} accountLabel="student" onDone={back} />
      <form onSubmit={handleSubmit} className="space-y-5">
        <fieldset className="min-w-0 space-y-5" disabled={isSubmitting}>
          <div className={sectionClass}>
            <h2 className={headingClass}>Personal information</h2>

            {isEdit && initialData?.id ? (
              <div className="mb-6">
                <ProfilePhotoUploader
                  currentUrl={profilePhotoUrl}
                  fallbackText={`${initialData?.user?.firstName?.[0] || ''}${initialData?.user?.lastName?.[0] || ''}`}
                  targetType="student"
                  targetId={initialData.id}
                  onUploaded={setProfilePhotoUrl}
                  imageClassName="h-24 w-24 rounded-full"
                />
              </div>
            ) : canEditPhoto ? (
              <div className="mb-6 flex flex-col items-start gap-3">
                <Label>Profile photo</Label>
                <div className="flex flex-wrap items-center gap-4 focus-within:ring-2 focus-within:ring-ring">
                  <div className="h-24 w-24 rounded-full overflow-hidden bg-muted border border-border flex items-center justify-center">
                    {pendingProfilePhotoPreview ? (
                      <img
                        src={pendingProfilePhotoPreview}
                        alt="Profile preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-muted-foreground" />
                    )}
                  </div>
                  <div>
                    <Label htmlFor="profilePhoto" className="cursor-pointer">
                      <div className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted/50">
                        <UploadCloud className="mr-2 h-4 w-4" /> Choose photo
                      </div>
                    </Label>
                    <input
                      id="profilePhoto"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      className="sr-only"
                      onChange={handlePendingPhotoChange}
                    />
                    <p className="mt-2 text-xs text-muted-foreground">PNG, JPG, WEBP, GIF, or SVG up to 5 MB.</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mb-6 text-xs text-muted-foreground">Student photos are managed by admin.</p>
            )}

            {unlinked && (
              <p className="mb-4 text-sm text-muted-foreground">
                This record has no linked account. Link one under Users to change the student’s name and email.
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {!unlinked && field('firstName', 'First name', { required: true })}
              {!unlinked && field('lastName', 'Last name', { required: !isEdit || !!defaults.lastName })}
              {field('preferredName', 'Preferred name')}
              {field('studentCode', 'Student ID', {
                required: isEdit,
                hint: isEdit ? undefined : 'Leave blank to generate an ID.',
              })}
              {!unlinked &&
                field('email', 'Email', {
                  type: 'email',
                  required: isEdit,
                  hint: isEdit ? undefined : 'Leave blank to use the ID for a school email.',
                })}
              {field('dateOfBirth', 'Date of birth', { type: 'date' })}
              {field('gender', 'Gender', { choices: options(studentGenders) })}
              {field('country', 'Country or nationality', {
                choices: COUNTRY_OPTIONS.map((value) => ({ value, label: value })),
              })}
              {field('contactNumber', 'Student phone', { type: 'tel' })}
            </div>
            <div className="mt-4">{field('address', 'Address', { type: 'textarea' })}</div>
          </div>
          <section className={sectionClass}>
            <h2 className={headingClass}>Enrollment</h2>
            {classError && (
              <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 text-sm">
                Couldn’t load classes. The current assignment will stay unchanged.
                <Button type="button" variant="outline" onClick={retry}>
                  Try again
                </Button>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {field('classId', 'Assigned class', {
                choices: [...classLabels].map(([value, label]) => ({ value, label })),
                empty: !classes && !classError ? 'Loading classes…' : 'Unassigned',
                disabled: !classes,
              })}
              {field('enrollmentDate', 'Enrollment date', { type: 'date', required: true })}
              {field('status', 'Student status', { choices: options(studentStatuses), required: true })}
              {field('boardingType', 'Residence', {
                choices: [
                  { value: 'DAY', label: 'Day student' },
                  { value: 'BOARDING', label: 'Boarding student' },
                ],
                required: true,
              })}
              {field('studentCouncilRole', 'Student council role', {
                choices: STUDENT_COUNCIL_ROLES.map((value) => ({
                  value,
                  label: STUDENT_COUNCIL_ROLE_LABELS[value],
                })),
                empty: 'No council role',
              })}
            </div>
          </section>
          <section className={sectionClass}>
            <h2 className={headingClass}>Education and identity</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {field('educationLevel', 'Current education level', {
                choices: EDUCATION_LEVELS.map((value) => ({ value, label: value })),
              })}
              {field('previousEducationLevel', 'Previous education level', {
                choices: EDUCATION_LEVELS.map((value) => ({ value, label: value })),
              })}
              {field('previousSchool', 'Previous school')}
              {field('identityType', 'ID type', { choices: ID_TYPE_OPTIONS })}
              {field('identityNumber', 'ID number')}
              {field('legalDocumentationStatus', 'Legal documentation status', { choices: LEGAL_STATUS_OPTIONS })}
            </div>
          </section>
          <section className={sectionClass}>
            <h2 className={headingClass}>Guardian</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {field('guardianName', 'Guardian name')}
              {field('guardianRelationship', 'Relationship to student')}
              {field('guardianPhone', 'Guardian phone', { type: 'tel' })}
              {field('guardianEmail', 'Guardian email', { type: 'email' })}
            </div>
          </section>
          <section className={sectionClass}>
            <h2 className={headingClass}>Emergency contact</h2>
            {initialData?.emergencyContact &&
              !initialData?.emergencyContactName &&
              !initialData?.emergencyContactPhone && (
                <p className="mb-3 text-sm">Current contact · {initialData.emergencyContact}</p>
              )}
            <div className="grid gap-4 md:grid-cols-3">
              {field('emergencyContactName', 'Contact name')}
              {field('emergencyContactRelationship', 'Relationship to student')}
              {field('emergencyContactPhone', 'Contact phone', { type: 'tel' })}
            </div>
          </section>
          <section className={sectionClass}>
            <h2 className={headingClass}>Health and notes</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {field('medicalInformation', 'Medical information', { type: 'textarea' })}
              {field('allergies', 'Allergies', { type: 'textarea' })}
              <div className="md:col-span-2">{field('notes', 'Internal notes', { type: 'textarea' })}</div>
            </div>
          </section>
        </fieldset>
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-background py-3">
          {error && (
            <p role="alert" className="mr-auto text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="button" variant="outline" onClick={back} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create student'}
          </Button>
        </div>
        <ProfilePhotoCropDialog
          file={pendingCropFile}
          open={canEditPhoto && Boolean(pendingCropFile)}
          onCancel={() => setPendingCropFile(null)}
          onCropped={acceptPendingCrop}
        />
      </form>
    </>
  );
}
