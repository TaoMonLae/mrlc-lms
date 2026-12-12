import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AttendanceAnalyticsData } from '@/shared/schoolReports';
import type { ExportSection } from '../../lib/exportReport';

type Day = AttendanceAnalyticsData['trend'][number];
type Counts = Omit<Day, 'date'>;

const dateLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const tick = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

export function formatPeriod(start: string, end: string) {
  return dateLabel.formatRange(new Date(start), new Date(end));
}

function formatDay(key: string) {
  return dateLabel.format(new Date(key));
}

export function attendanceSections(data: AttendanceAnalyticsData, admin: boolean) {
  const sections: ExportSection[] = [];
  function add<T extends Counts>(label: string, rows: T[] | undefined, name: (row: T) => string) {
    if (!rows?.length) return;
    sections.push({
      heading: 'By ' + label.toLowerCase(),
      columns: [label, 'Rate (%)', 'Students', 'Records', 'Present', 'Late', 'Absent', 'Excused'],
      rows: rows.map((row) => [
        name(row),
        row.rate,
        row.uniqueStudents,
        row.total,
        row.present,
        row.late,
        row.absent,
        row.excused,
      ]),
    });
  }
  add('Class', data.byClass, (row) => row.className);
  if (data.mode === 'session') {
    add('Subject', data.bySubject, (row) => row.subjectName);
    if (admin) add('Teacher', data.byTeacher, (row) => row.teacherName);
  }
  add('Date', data.trend, (row) => formatDay(row.date));
  return sections;
}

function DayDetails({ day }: { day?: Day }) {
  if (!day) return null;
  return (
    <div className="rounded-md border border-border bg-popover p-3 text-sm text-popover-foreground tabular-nums">
      <p className="mb-1 font-semibold">
        {formatDay(day.date)} · {day.rate}%
      </p>
      <p>
        {day.present} present · {day.late} late
      </p>
      <p>
        {day.absent} absent · {day.excused} excused
      </p>
    </div>
  );
}

export function AttendanceTrend({ days }: { days: Day[] }) {
  return (
    <figure className="min-w-0 border-t border-border px-4 py-4 sm:px-5">
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">Attendance by date</h2>
        <span className="text-sm text-muted-foreground">
          {days.length} {days.length === 1 ? 'recorded day' : 'recorded days'} · Unmarked dates omitted
        </span>
      </figcaption>
      <div className="h-44 w-full min-w-0 sm:h-52">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={days}
            margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            accessibilityLayer
            title="Attendance rate by recorded date"
          >
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(value: string) => tick.format(new Date(value))}
              minTickGap={20}
              tickMargin={8}
              tickLine={false}
              axisLine={false}
              fontSize={12}
              stroke="var(--muted-foreground)"
            />
            <YAxis
              width={44}
              ticks={[0, 25, 50, 75, 100]}
              domain={[0, 100]}
              unit="%"
              tickLine={false}
              axisLine={false}
              fontSize={12}
              stroke="var(--muted-foreground)"
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)' }}
              isAnimationActive={false}
              content={({ payload }) => <DayDetails day={payload?.[0]?.payload} />}
            />
            <Bar
              dataKey="rate"
              name="Attendance rate"
              fill="var(--chart-1)"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
              maxBarSize={48}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function AttendanceBreakdown({ sections }: { sections: ExportSection[] }) {
  const [selected, setSelected] = useState(sections[0]?.heading);
  const section = sections.find((item) => item.heading === selected) ?? sections[0];
  if (!section) return null;
  return (
    <section
      aria-label="Attendance breakdown"
      className="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <h2 className="text-lg font-semibold">Breakdown</h2>
        <div role="group" aria-label="Group by" className="-mx-2 flex flex-wrap gap-1">
          {sections.map((item) => (
            <button
              type="button"
              key={item.heading}
              aria-pressed={section === item}
              className="min-h-11 rounded-sm px-2.5 text-sm font-semibold text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-primary/10 aria-pressed:text-primary sm:min-h-9"
              onClick={() => setSelected(item.heading)}
            >
              {item.heading}
            </button>
          ))}
        </div>
      </div>
      <div
        key={section.heading}
        role="region"
        aria-label={section.heading}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <table
          aria-label={section.heading}
          className="w-full border-separate border-spacing-0 text-right text-sm tabular-nums"
        >
          <thead>
            <tr>
              {section.columns.map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="whitespace-nowrap bg-muted px-3 py-3 font-semibold first:sticky first:left-0 first:pl-4 first:text-left last:pr-5 sm:first:pl-5"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.rows.map(([label, ...counts], i) => (
              <tr key={i} className="group">
                <th
                  scope="row"
                  className="sticky left-0 min-w-28 max-w-44 border-b border-border bg-card px-4 py-3 text-left font-medium wrap-anywhere group-last:border-0 group-hover:bg-muted sm:pl-5"
                >
                  {label}
                </th>
                {counts.map((value, j) => (
                  <td
                    key={section.columns[j + 1]}
                    className="border-b border-border px-3 py-3 last:pr-5 group-last:border-0 group-hover:bg-muted first-of-type:font-semibold"
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
