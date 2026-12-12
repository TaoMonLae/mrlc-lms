import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

export type StudentOption = {
  id: string;
  studentCode: string;
  preferredName?: string;
  user?: { firstName: string; lastName: string };
};

export function studentLabel(student?: StudentOption) {
  if (!student) return 'Unknown student';
  const name =
    [student.user?.firstName, student.user?.lastName].filter(Boolean).join(' ') || student.preferredName;
  return [name, student.studentCode].filter(Boolean).join(' · ');
}

export function readable(value: string) {
  return value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}

export function dateLabel(date: string) {
  return new Date(date).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function ListSearch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 pl-9"
      />
    </div>
  );
}

export function LifeSelect({
  label,
  value,
  onChange,
  children,
  disabled,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <label className="block min-w-0 space-y-1.5 text-sm font-medium">
      <span>
        {label}
        {required && ' *'}
      </span>
      <select
        required={required}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="block h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 font-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
      >
        {children}
      </select>
    </label>
  );
}

export function FilterBar({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((item) => (
        <button
          type="button"
          key={item.value}
          aria-pressed={value === item.value}
          className="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-primary/10 aria-pressed:text-primary"
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined && <span className="tabular-nums">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}
