import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { useSettings } from '@/src/providers/SettingsProvider';
import { FieldError, SettingsPanelHeader, SettingsSaveBar } from './SettingsPanel';

const withProtocol = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && !/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? `https://${text}` : text;
};

const schoolSchema = z.object({
  name: z.string().trim().min(2, 'Enter the school’s full name'),
  shortName: z.string().trim().min(2, 'Enter a short name of at least 2 letters'),
  address: z.string().optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
  email: z.string().trim().email('Enter an email address like office@school.org').or(z.literal('')),
  website: z.preprocess(withProtocol, z.string().url('Enter a web address like school.org').or(z.literal(''))),
  academicYear: z.string().trim().min(4, 'Enter the academic year, for example 2026–2027'),
  principalName: z.string().optional().or(z.literal('')),
  description: z.string().optional(),
});

type FormValues = z.infer<typeof schoolSchema>;

export default function SchoolSettings() {
  const { schoolProfile, updateSchoolProfile } = useSettings();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty }
  } = useForm<z.input<typeof schoolSchema>, unknown, FormValues>({
    resolver: zodResolver(schoolSchema),
  });

  const field = (name: keyof FormValues) => ({
    ...register(name),
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  useEffect(() => {
    reset(schoolProfile);
  }, [reset, schoolProfile]);

  const onSubmit = async (data: FormValues) => {
    try {
      await updateSchoolProfile(data);
      toast.success('School profile updated successfully');
      reset(data);
    } catch (error: any) {
      toast.error(error.message || 'Failed to update school profile');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="relative">
      <SettingsPanelHeader title="School profile" description="The school details printed on reports and certificates and shown on public contact points." />

      <div className="grid grid-cols-1 gap-x-6 gap-y-5 px-5 py-6 md:grid-cols-2 sm:px-7">
        <div className="space-y-2">
          <Label htmlFor="name">School full name <span aria-hidden="true" className="text-destructive">*</span></Label>
          <Input id="name" required {...field('name')} placeholder="Mon Refugee Learning Centre" />
          <FieldError id="name-error" message={errors.name?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="shortName">Short name / abbreviation <span aria-hidden="true" className="text-destructive">*</span></Label>
          <Input id="shortName" required {...field('shortName')} placeholder="MRLC" />
          <FieldError id="shortName-error" message={errors.shortName?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="academicYear">Current academic year <span aria-hidden="true" className="text-destructive">*</span></Label>
          <Input id="academicYear" required {...field('academicYear')} placeholder="2026–2027" />
          <FieldError id="academicYear-error" message={errors.academicYear?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="principalName">Principal / director</Label>
          <Input id="principalName" {...field('principalName')} placeholder="Director name" />
          <FieldError id="principalName-error" message={errors.principalName?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Public email</Label>
          <Input id="email" type="email" autoComplete="email" {...field('email')} placeholder="contact@school.org" />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="phone">Phone number</Label>
          <Input id="phone" type="tel" autoComplete="tel" {...field('phone')} placeholder="Public contact number" />
          <FieldError id="phone-error" message={errors.phone?.message} />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="website">Website URL</Label>
          <Input id="website" inputMode="url" {...field('website')} placeholder="school.org" />
          <FieldError id="website-error" message={errors.website?.message} />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="address">Physical address</Label>
          <Textarea id="address" {...field('address')} placeholder="Full school address" rows={3} />
          <FieldError id="address-error" message={errors.address?.message} />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="description">School description <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Textarea id="description" {...field('description')} placeholder="A concise description of the school’s mission and community" rows={3} />
          <FieldError id="description-error" message={errors.description?.message} />
        </div>
      </div>

      <SettingsSaveBar
        dirty={isDirty}
        saving={isSubmitting}
        dirtyText="You have unsaved changes."
        cleanText="School profile is saved."
        label="Save profile"
        error={Object.keys(errors).length ? 'Fix the highlighted fields to save.' : null}
      />
    </form>
  );
}
