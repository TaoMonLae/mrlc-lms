import { useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { AlertTriangle, Eye } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { getCurrencies } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { LANGUAGES } from '../../i18n/catalog';
import { useI18n } from '../../i18n/I18nProvider';
import { useAuth } from '../../providers/AuthProvider';
import { CURSOR_EFFECTS, CURSOR_EFFECT_LABELS, cursorEffectForSchoolSave, previewCursorEffect } from '../../lib/cursorEffects';
import { FieldError, SettingsPanelHeader, SettingsSaveBar } from './SettingsPanel';

const systemSchema = z.object({
  currency: z.string(),
  defaultLanguage: z.string(),
  backupEnabled: z.boolean(),
  lockdownBrowserEnabled: z.boolean(),
  lockdownRequireFullscreen: z.boolean(),
  lockdownBlockClipboard: z.boolean(),
  lockdownBlockContextMenu: z.boolean(),
  lockdownBlockShortcuts: z.boolean(),
  lockdownAutoSubmitOnViolation: z.boolean(),
  lockdownMaxWarnings: z.number({ error: 'Enter a whole number from 1 to 10' }).int('Enter a whole number from 1 to 10').min(1, 'Enter a whole number from 1 to 10').max(10, 'Enter a whole number from 1 to 10'),
  lockdownInstructions: z.string().max(2000, 'Keep instructions under 2,000 characters'),
  cursorEffect: z.enum(['NONE', 'RAINBOW_TRAIL', 'SPLASH_CURSOR', 'RIBBONS', 'GHOST_CURSOR', 'CLICK_SPARK', 'TARGET_CURSOR']),
});

type FormValues = z.infer<typeof systemSchema>;
type ToggleField = 'backupEnabled' | 'lockdownBrowserEnabled' | 'lockdownRequireFullscreen' | 'lockdownBlockClipboard' | 'lockdownBlockContextMenu' | 'lockdownBlockShortcuts' | 'lockdownAutoSubmitOnViolation';

const LOCKDOWN_RULES: Array<{ name: ToggleField; title: string; detail: string }> = [
  { name: 'lockdownRequireFullscreen', title: 'Require full screen', detail: 'Record a warning when a student leaves full screen.' },
  { name: 'lockdownBlockClipboard', title: 'Block copy and paste', detail: 'Block copy, cut, paste and drag.' },
  { name: 'lockdownBlockContextMenu', title: 'Block right-click', detail: 'Turn off the browser’s right-click menu.' },
  { name: 'lockdownBlockShortcuts', title: 'Block shortcuts', detail: 'Block print, save, find, view source and developer shortcuts.' },
  { name: 'lockdownAutoSubmitOnViolation', title: 'Submit at the warning limit', detail: 'Hand in the attempt when the student reaches the warning limit.' },
];

function Section({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-5 border-b border-border px-5 py-6 sm:px-7 lg:grid-cols-[minmax(180px,0.7fr)_minmax(0,1.3fr)] lg:gap-8">
      <div>
        <h3 id={id} className="text-base font-semibold text-foreground">{title}</h3>
        {description && <p className="mt-2 text-xs leading-5 text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

function ToggleRow({ id, title, detail, checked, disabled, onChange }: { id: string; title: string; detail: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label htmlFor={id} className={`flex min-h-16 items-center justify-between gap-5 border border-border px-4 py-3 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
      <span>
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="mt-1 block text-xs leading-5 text-muted-foreground">{detail}</span>
      </span>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

export default function SystemSettings() {
  const currencies = useMemo(() => getCurrencies(), []);
  const { systemSettings, updateSystem } = useSettings();
  const { user, updateUser } = useAuth();
  const { setLang } = useI18n();
  const reduceMotion = useReducedMotion();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { isSubmitting, isDirty, dirtyFields, errors },
  } = useForm<FormValues>({
    resolver: zodResolver(systemSchema),
    defaultValues: systemSettings,
  });

  useEffect(() => {
    reset(systemSettings);
  }, [systemSettings, reset]);

  const selectedCursorEffect = watch('cursorEffect');
  const cursorWasChanged = dirtyFields.cursorEffect === true;
  const lockdownOn = watch('lockdownBrowserEnabled');
  const toggle = (name: ToggleField) => (checked: boolean) => setValue(name, checked, { shouldDirty: true });

  useEffect(() => {
    if (!cursorWasChanged) {
      previewCursorEffect(null);
      return;
    }
    previewCursorEffect(selectedCursorEffect);
    return () => previewCursorEffect(null);
  }, [cursorWasChanged, selectedCursorEffect]);

  const onSubmit = async (data: FormValues) => {
    try {
      const savedCursorEffect = cursorEffectForSchoolSave(data.cursorEffect, cursorWasChanged);
      await updateSystem({ ...data, cursorEffect: savedCursorEffect });
      if (savedCursorEffect !== undefined) updateUser({ cursorEffect: null });
      reset(data);
      toast.success(savedCursorEffect === undefined ? 'System preferences saved' : 'Saved. Your account now uses this cursor effect too.');
    } catch (error: any) {
      toast.error(error.message || 'System preferences could not be saved. Try again.');
    }
  };

  const personalEffect = user?.cursorEffect ? CURSOR_EFFECT_LABELS[user.cursorEffect as keyof typeof CURSOR_EFFECT_LABELS] || user.cursorEffect : null;

  return (
    <form onSubmit={handleSubmit(onSubmit, () => toast.error('Fix the highlighted fields to save.'))} noValidate className="relative">
      <SettingsPanelHeader title="System preferences" description="Language, currency, nightly backups, the pointer effect and the rules students follow while taking exams." />

      <Section id="system-locale" title="Language and currency" description="The default language for new accounts and the currency used for fees and finance.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="system-currency">Currency</Label>
            <Select value={watch('currency')} onValueChange={(value) => setValue('currency', String(value), { shouldDirty: true })}>
              <SelectTrigger id="system-currency" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72 min-w-[20rem]">
                {currencies.map((currency) => <SelectItem key={currency.value} value={currency.value}>{currency.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="system-language">Language</Label>
            <Select
              value={watch('defaultLanguage')}
              onValueChange={(value) => {
                setValue('defaultLanguage', String(value), { shouldDirty: true });
                setLang(value as any);
              }}
            >
              <SelectTrigger id="system-language" className="w-full">
                <SelectValue lang={watch('defaultLanguage')} placeholder="Select language">
                  {LANGUAGES.find((language) => language.code === watch('defaultLanguage'))?.label ?? watch('defaultLanguage')}
                </SelectValue>
              </SelectTrigger>
              <SelectContent data-no-i18n>
                {LANGUAGES.map((language) => <SelectItem key={language.code} lang={language.code} value={language.code}>{language.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Your own screen switches now so you can check it.</p>
          </div>
        </div>
      </Section>

      <Section id="system-backups" title="Nightly backups" description={<>Create, verify and download backups on <Link to="/settings/backup" className="font-medium text-primary underline underline-offset-4">Backup &amp; restore</Link>, which also shows the next run time.</>}>
        <ToggleRow id="backup-toggle" title="Back up the database every night" detail="Keeps a dated copy of the school database on the server." checked={watch('backupEnabled')} onChange={toggle('backupEnabled')} />
      </Section>

      <Section id="system-cursor" title="Pointer effect" description="An animated effect that follows the mouse for everyone who uses the school default.">
        <div className="max-w-sm space-y-2">
          <Label htmlFor="cursor-effect">Effect</Label>
          <Select value={selectedCursorEffect} onValueChange={(value) => setValue('cursorEffect', value as FormValues['cursorEffect'], { shouldDirty: true })}>
            <SelectTrigger id="cursor-effect" className="w-full"><SelectValue>{CURSOR_EFFECT_LABELS[selectedCursorEffect]}</SelectValue></SelectTrigger>
            <SelectContent>
              {CURSOR_EFFECTS.map((effect) => <SelectItem key={effect} value={effect}>{CURSOR_EFFECT_LABELS[effect]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex max-w-2xl items-start gap-3 border border-border bg-muted/40 p-4 text-sm text-foreground" role="status">
          {reduceMotion ? <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          {reduceMotion ? (
            <p><span className="font-semibold">Preview is off because Reduce Motion is on.</span> The choice still saves; your device keeps pointer animation off.</p>
          ) : cursorWasChanged ? (
            <p><span className="font-semibold">Previewing {CURSOR_EFFECT_LABELS[selectedCursorEffect]}.</span>{personalEffect ? ` Saving replaces your personal “${personalEffect}” choice so you see the school default.` : ' You follow the school default, so you keep this after saving.'}</p>
          ) : (
            <p><span className="font-semibold">You are using {personalEffect || CURSOR_EFFECT_LABELS[selectedCursorEffect]}.</span>{personalEffect ? ' This is your personal choice. Pick a school effect above to preview it.' : ' This is the saved school default.'}</p>
          )}
        </div>
      </Section>

      <Section id="system-lockdown" title="Exam lockdown" description="Rules that apply while a student is taking an exam in the browser.">
        <ToggleRow id="lockdown-enabled" title="Use lockdown rules for exams" detail="Students start exams in monitored mode with the rules below." checked={lockdownOn} onChange={toggle('lockdownBrowserEnabled')} />
        <fieldset disabled={!lockdownOn} className="space-y-4" aria-describedby={lockdownOn ? undefined : 'lockdown-off-note'}>
          <legend className="sr-only">Lockdown rules</legend>
          {!lockdownOn && <p id="lockdown-off-note" className="text-xs text-muted-foreground">Turn on lockdown rules to change these.</p>}
          <div className="grid gap-3 xl:grid-cols-2">
            {LOCKDOWN_RULES.map((rule) => (
              <ToggleRow key={rule.name} id={`lockdown-${rule.name}`} title={rule.title} detail={rule.detail} checked={watch(rule.name)} disabled={!lockdownOn} onChange={toggle(rule.name)} />
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Label htmlFor="lockdown-warnings">Warning limit</Label>
              <Input
                id="lockdown-warnings"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                {...register('lockdownMaxWarnings', { valueAsNumber: true })}
                aria-invalid={errors.lockdownMaxWarnings ? true : undefined}
                aria-describedby={errors.lockdownMaxWarnings ? 'lockdown-warnings-error' : 'lockdown-warnings-hint'}
              />
              <p id="lockdown-warnings-hint" className="text-xs text-muted-foreground">1 to 10. Most schools use 3.</p>
              <FieldError id="lockdown-warnings-error" message={errors.lockdownMaxWarnings?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lockdown-instructions">Instructions shown to students</Label>
              <Textarea
                id="lockdown-instructions"
                {...register('lockdownInstructions')}
                className="min-h-24"
                placeholder="Example: Use one device only. Do not leave full screen, switch tabs, copy, paste, print or search during the exam."
                aria-invalid={errors.lockdownInstructions ? true : undefined}
                aria-describedby={errors.lockdownInstructions ? 'lockdown-instructions-error' : undefined}
              />
              <FieldError id="lockdown-instructions-error" message={errors.lockdownInstructions?.message} />
            </div>
          </div>
        </fieldset>
      </Section>

      <SettingsSaveBar
        dirty={isDirty}
        saving={isSubmitting}
        dirtyText="You have unsaved changes."
        cleanText="System preferences are saved."
        label="Save preferences"
        error={Object.keys(errors).length ? 'Fix the highlighted fields to save.' : null}
      />
    </form>
  );
}
