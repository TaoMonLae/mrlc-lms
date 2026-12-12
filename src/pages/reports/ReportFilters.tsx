import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { feeMonthLabel, feeMonthOptions, normalizeFeeMonth } from '@/shared/feePeriods';
import { schoolDateKey } from '@/shared/schoolTime';
import { apiGet } from '../../lib/api';

type Option = { value: string; label: string };
export type Filter = { name: string; label: string; options: Option[]; source?: string; monthInput?: boolean };
export type Filters = Record<string, Option>;

export const classFilter: Filter = {
  name: 'classId',
  label: 'Class',
  options: [{ value: 'all', label: 'All Classes' }],
  source: '/api/reports/class-options',
};

export const subjectFilter = {
  name: 'subjectId',
  label: 'Subject',
  options: [{ value: 'all', label: 'All subjects' }],
  source: '/api/subjects',
};

export const sessionClassFilter = { ...classFilter, source: '/api/reports/class-options?sessions=1' };

export function monthFilter(kind: 'summary' | 'billing' | 'attendance' = 'summary'): Filter {
  const date = new Date(schoolDateKey() + 'T12:00:00');
  const billing = kind === 'billing';
  return {
    name: 'month',
    label: billing ? 'Billing month' : 'Month',
    monthInput: kind === 'attendance',
    options: billing
      ? [{ value: 'all', label: 'All months' }, ...feeMonthOptions(date, 36, 12)]
      : feeMonthOptions(date, 11, 0),
  };
}

export function hasValidMonth({ month }: Filters) {
  return !month || month.value === 'all' || !!normalizeFeeMonth(month.value);
}

export function useRequest<T>(path?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: string }>();
  useEffect(() => {
    setResult(undefined);
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiGet<T>(path, { signal, timeoutMs: 30000 })
      .then((data) => {
        if (!signal.aborted) setResult({ path, version, data });
      })
      .catch((error) => {
        if (!signal.aborted)
          setResult({ path, version, error: error.message || 'Check your connection and try again.' });
      });
    return () => controller.abort();
  }, [path, version]);

  const current = path && result?.path === path && result.version === version ? result : undefined;
  return { data: current?.data, error: current?.error, retry: () => setVersion((v) => v + 1) };
}

export function FilterField({
  filter,
  selected,
  onChange,
}: {
  filter: Filter;
  selected: Option;
  onChange: (option: Option) => void;
}) {
  const { name, label, source } = filter;
  const { data, error, retry } = useRequest<{ id: string; name: string }[]>(source);
  const options = [...filter.options, ...(data ?? []).map((item) => ({ value: item.id, label: item.name }))];
  const id = 'report-' + name;
  return (
    <div className={`min-w-0 sm:w-56 sm:max-w-full ${filter.monthInput ? 'col-span-full' : ''}`}>
      <label className="mb-1.5 block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {filter.monthInput ? (
        <Input
          id={id}
          type="month"
          required
          value={selected.value}
          aria-invalid={!normalizeFeeMonth(selected.value)}
          onChange={(event) => onChange({ value: event.target.value, label: feeMonthLabel(event.target.value) })}
          className="h-11 w-full min-w-0 bg-card sm:h-10"
        />
      ) : error ? (
        <Button
          type="button"
          variant="outline"
          aria-label={`Retry loading ${label.toLowerCase()} list`}
          id={id}
          onClick={retry}
          className="w-full"
        >
          <RotateCw /> Retry loading {label.toLowerCase()} list
        </Button>
      ) : (
        <Select
          value={selected.value}
          disabled={!!source && !data}
          onValueChange={(value) => {
            const option = options.find((item) => item.value === value);
            if (option) onChange(option);
          }}
        >
          <SelectTrigger
            id={id}
            aria-label={label}
            className="w-full rounded-sm bg-card data-[size=default]:h-11 sm:data-[size=default]:h-10"
          >
            <SelectValue className="min-w-0 truncate data-[slot=select-value]:block" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
