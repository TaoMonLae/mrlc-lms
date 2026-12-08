import type { ReactNode } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSettings } from '../../providers/SettingsProvider';
import { formatSchoolDate, formatSchoolTime } from '../../lib/dateTime';

export function SettingsPanelHeader({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-border px-5 py-6 sm:flex-row sm:items-start sm:justify-between sm:px-7">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold tracking-[-0.025em] text-foreground">{title}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function SettingsSaveBar({ dirty, saving, dirtyText, cleanText, label, error }: {
  dirty: boolean;
  saving: boolean;
  dirtyText: string;
  cleanText: string;
  label: string;
  error?: string | null;
}) {
  return (
    <div className="sticky bottom-0 z-10 flex flex-col gap-3 border-t border-foreground bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
      <p className={`text-xs font-medium ${error ? 'text-destructive' : 'text-muted-foreground'}`} role="status" aria-live="polite">
        {error || (dirty ? dirtyText : cleanText)}
      </p>
      <Button type="submit" disabled={!dirty || saving}>
        {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
        {saving ? 'Saving…' : label}
      </Button>
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={id} className="text-xs font-medium text-destructive">{message}</p>;
}

export function useSchoolDateTime() {
  const { systemSettings } = useSettings();
  return (value: string | Date | null | undefined, withTime = true) => {
    if (!value) return '—';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const day = formatSchoolDate(date, systemSettings.timezone, systemSettings.dateFormat);
    return withTime ? `${day}, ${formatSchoolTime(date, systemSettings.timezone, systemSettings.timeFormat, false)}` : day;
  };
}
