import { createPortal } from 'react-dom';
import { scheduleTypeOf, type CalendarView, type DayBucket, type Occurrence } from '@/src/lib/calendarModel';
import { timetableEntryTitle, toMinutes } from '@/src/lib/timetable';
import { MonCalendarDay } from './MonCalendarDay';

function slotKey(item: Occurrence) {
  return item.entry.startTime + '–' + item.entry.endTime;
}

function PrintItem({ item, showTime = false }: { item: Occurrence; showTime?: boolean }) {
  const { entry, closedBy } = item;
  const cancelled = entry.status === 'CANCELLED';
  const teacher = entry.status === 'SUBSTITUTED' ? entry.substituteTeacherName || entry.teacherName : entry.teacherName;
  const details = [...new Set([entry.className, teacher, entry.room].filter(Boolean))].join(' · ');
  const holiday = scheduleTypeOf(entry) === 'HOLIDAY';
  return <div className="mrlc-print-item">
    {showTime && <div className="mrlc-print-time">{holiday ? 'All day' : slotKey(item)}</div>}
    <strong className={cancelled || closedBy ? 'mrlc-print-cancelled' : undefined}>{timetableEntryTitle(entry)}</strong>
    {details && <div className="mrlc-print-details">{details}</div>}
    {(cancelled || closedBy) && <div className="mrlc-print-details">{cancelled ? 'Cancelled' : 'Closed: ' + timetableEntryTitle(closedBy!)}</div>}
    {entry.status === 'SUBSTITUTED' && !closedBy && <div className="mrlc-print-details">Substitute teacher</div>}
  </div>;
}

const styles = `
.mrlc-timetable-print { display: none; }
@media print {
  @page { size: A4 landscape; margin: 10mm; }
  html:has(.mrlc-timetable-print), body:has(.mrlc-timetable-print) {
    height: auto !important; min-height: 0 !important; overflow: visible !important;
    margin: 0 !important; padding: 0 !important; background: white !important;
  }
  body:has(.mrlc-timetable-print) > :not(.mrlc-timetable-print) { display: none !important; }
  body > .mrlc-timetable-print {
    display: block !important; visibility: visible !important; color: #111 !important;
    background: white !important; font: 10pt/1.4 Arial, sans-serif; width: 100%; max-width: none;
  }
  .mrlc-timetable-print * { visibility: visible !important; box-sizing: border-box; }
  .mrlc-print-header { border-bottom: 2px solid #222; padding-bottom: 3mm; margin-bottom: 4mm; }
  .mrlc-print-school { font-size: 10pt; font-weight: 700; }
  .mrlc-print-heading { font-size: 20pt; line-height: 1.2; margin: 1.5mm 0; font-weight: 700; }
  .mrlc-print-subtitle { font-size: 10pt; color: #333; }
  .mrlc-print-table { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 0 0 3mm; }
  .mrlc-print-table thead { display: table-header-group; }
  .mrlc-print-table th, .mrlc-print-table td { border: 0.3mm solid #999; padding: 2.5mm; vertical-align: top; text-align: left; overflow-wrap: anywhere; }
  .mrlc-print-table th { background: #eee; font-size: 9pt; font-weight: 700; }
  .mrlc-print-table tr { break-inside: avoid; }
  .mrlc-print-slot { width: 25mm; }
  .mrlc-print-date-col { width: 42mm; }
  .mrlc-print-item { font-size: 9pt; break-inside: avoid; }
  .mrlc-print-item + .mrlc-print-item { border-top: 0.2mm solid #bbb; margin-top: 2mm; padding-top: 2mm; }
  .mrlc-print-time, .mrlc-print-details { font-size: 8pt; color: #333; }
  .mrlc-print-cancelled { text-decoration: line-through; }
  .mrlc-print-empty { color: #555; }
  .mrlc-print-footer { border-top: 0.3mm solid #aaa; padding-top: 2mm; font-size: 8pt; color: #444; }
}
`;

export function PrintableTimetable({ days, view, title, printTitle, summary, loading, error }: {
  days: DayBucket[]; view: CalendarView; title: string; printTitle: string;
  summary: string; loading: boolean; error?: string;
}) {
  if (typeof document === 'undefined') return null;
  const slots = [...new Set(days.flatMap(day => day.items.map(slotKey)))].sort((a, b) =>
    toMinutes(a.split('–')[0]) - toMinutes(b.split('–')[0]) || toMinutes(a.split('–')[1]) - toMinutes(b.split('–')[1]));
  const hasHolidays = days.some(day => day.holidays.length);
  const hasItems = hasHolidays || slots.length > 0;
  return createPortal(<section className="mrlc-timetable-print" aria-label="Printable school timetable">
    <style>{styles}</style>
    <header className="mrlc-print-header">
      <div className="mrlc-print-school">Mon Refugee Learning Centre · MRLC-GED</div>
      <h1 className="mrlc-print-heading">{printTitle}</h1>
      <div className="mrlc-print-subtitle">{title}{summary ? ' · ' + summary : ''}</div>
    </header>
    {loading || error ? <p>{error || 'Timetable is loading.'}</p> : view === 'week' ? (
      <table className="mrlc-print-table">
        <thead><tr><th className="mrlc-print-slot" scope="col">Time</th>{days.map(day => <th key={day.key} scope="col">
          {day.date.toLocaleDateString('en-GB', { weekday: 'long' })}<br />{day.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          <MonCalendarDay date={day.date} printable />
        </th>)}</tr></thead>
        <tbody>
          {hasHolidays && <tr><th scope="row">All day</th>{days.map(day => <td key={day.key}>{day.holidays.map(item => <PrintItem key={item.key} item={item} />)}</td>)}</tr>}
          {slots.map(slot => <tr key={slot}><th scope="row">{slot}</th>{days.map(day => <td key={day.key}>{day.items.filter(item => slotKey(item) === slot).map(item => <PrintItem key={item.key} item={item} />)}</td>)}</tr>)}
          {!hasItems && <tr><td colSpan={days.length + 1} className="mrlc-print-empty">Nothing scheduled in this view.</td></tr>}
        </tbody>
      </table>
    ) : (
      <table className="mrlc-print-table">
        <thead><tr><th className="mrlc-print-date-col" scope="col">Date</th><th scope="col">Schedule</th></tr></thead>
        <tbody>{days.map(day => <tr key={day.key}><th scope="row">
          {day.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          <MonCalendarDay date={day.date} printable />
        </th><td>
          {[...day.holidays, ...day.items].map(item => <PrintItem key={item.key} item={item} showTime />)}
          {!day.holidays.length && !day.items.length && <span className="mrlc-print-empty">—</span>}
        </td></tr>)}</tbody>
      </table>
    )}
    <footer className="mrlc-print-footer">MRLC LMS · Printed timetable · Times follow the selected school schedule. Cancelled or closed sessions are crossed out.</footer>
  </section>, document.body);
}
