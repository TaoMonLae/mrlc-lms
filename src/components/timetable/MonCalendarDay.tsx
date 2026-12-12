import { ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { monCalendarDay } from '../../lib/monCalendar';

export function MonCalendarDay({ date, printable = false }: { date: Date; printable?: boolean }) {
  const day = monCalendarDay(date);
  if (!day) return null;

  const dateLabel = date.toLocaleDateString('en-US', { dateStyle: 'full' });
  const occasions = day.observance ? [...day.holidays, day.observance] : day.holidays;
  if (printable) {
    return (
      <div className="font-normal">
        <div lang="mnw" className="mon-calendar-text">{day.lunarDate}</div>
        {occasions.map(({ en, mnw }) => (
          <div key={en} lang={mnw ? 'mnw' : 'en'} className="mon-calendar-text">{mnw || en}</div>
        ))}
      </div>
    );
  }
  return (
    <Popover key={dateLabel}>
      <PopoverTrigger
        className="group flex min-h-9 w-fit max-w-full cursor-pointer flex-col items-start py-1 text-left text-sm text-academic-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring print:text-foreground"
      >
        <span className="sr-only">Mon calendar for {dateLabel}, </span>
        <span className="flex max-w-full items-center gap-1">
          <span lang="mnw" className="mon-calendar-text group-hover:underline group-focus-visible:underline">{day.lunarDate}</span>
          <ChevronDown className="size-3.5 shrink-0 group-aria-expanded:rotate-180 print:hidden" aria-hidden="true" />
        </span>
        {occasions.map(({ en, mnw }) => (
          <span key={en} lang={mnw ? 'mnw' : 'en'} className="mon-calendar-text block text-xs font-semibold text-foreground">
            {mnw || en}
          </span>
        ))}
      </PopoverTrigger>
      <PopoverContent
        aria-label={`Mon calendar for ${dateLabel}`}
        className="max-h-[var(--available-height)] max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-sm text-sm motion-reduce:animate-none print:hidden"
      >
        <div>
          <p className="font-semibold">{dateLabel}</p>
          <p lang="mnw" className="mon-calendar-text mt-1 text-base">{day.weekday}၊ {day.lunarDate}</p>
          <p lang="en" className="text-muted-foreground">{day.month} · {day.phase} {day.fortnight}</p>
        </div>
        <div className="border-t border-border pt-2">
          <p lang="mnw" className="mon-calendar-text">{day.years}</p>
          <p lang="en" className="text-muted-foreground">Sakarat {day.sakarat} / Sasana {day.sasana}</p>
        </div>
        {occasions.length > 0 && (
          <ul className="space-y-2 border-t border-border pt-2">
            {occasions.map(({ en, mnw }) => (
              <li key={en}>
                {mnw && <p lang="mnw" className="mon-calendar-text font-semibold">{mnw}</p>}
                <p lang="en">{en}</p>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
