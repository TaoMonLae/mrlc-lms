import { useMemo, useState } from 'react';
import { schoolDateKey } from '../../../shared/schoolTime';
import { shiftMonth } from '../../../shared/participation';

export type ParticipationRange = { from: string; to: string; latest: string; query: string; setFrom: (value: string) => void; setTo: (value: string) => void };

export function useParticipationRange(months = 6): ParticipationRange {
  const latest = useMemo(() => schoolDateKey().slice(0, 7), []);
  const [to, changeTo] = useState(latest);
  const [from, changeFrom] = useState(shiftMonth(latest, -(months - 1)));
  const setFrom = (value: string) => changeFrom(value > to ? to : value < shiftMonth(to, -23) ? shiftMonth(to, -23) : value);
  const setTo = (value: string) => {
    const next = value < from ? from : value > latest ? latest : value;
    changeTo(next);
    if (from < shiftMonth(next, -23)) changeFrom(shiftMonth(next, -23));
  };
  const query = `from=${from}&to=${to}`;
  return { from, to, latest, query, setFrom, setTo };
}

export function ParticipationRangePicker({ range }: { range: ParticipationRange }) {
  return (
    <fieldset className="grid min-w-0 grid-cols-2 items-end gap-2 lg:w-96">
      <legend className="sr-only">Months to show</legend>
      <label className="min-w-0 space-y-1.5 text-sm font-medium text-foreground">
        <span className="block">From</span>
        <input type="month" value={range.from} min={shiftMonth(range.to,-23)} max={range.to} onChange={(event) => event.target.value && range.setFrom(event.target.value)}
          className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </label>
      <label className="min-w-0 space-y-1.5 text-sm font-medium text-foreground">
        <span className="block">To</span>
        <input type="month" value={range.to} min={range.from} max={range.latest} onChange={(event) => event.target.value && range.setTo(event.target.value)}
          className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </label>
    </fieldset>
  );
}
