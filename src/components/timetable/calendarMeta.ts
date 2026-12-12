import { BookOpen, CalendarOff, FileCheck2, Flag, Users, type LucideIcon } from 'lucide-react';
import type { ScheduleType, TimetableEntry } from '@/src/lib/timetable';
import { scheduleTypeOf, type Occurrence } from '@/src/lib/calendarModel';

export type TypeMeta = {
  label: string;
  plural: string;
  icon: LucideIcon;
  swatch: string;
  tone: string;
};

export const TYPE_META: Record<ScheduleType, TypeMeta> = {
  CLASS: {
    label: 'Class',
    plural: 'Classes',
    icon: BookOpen,
    swatch: 'bg-primary',
    tone: 'border-primary/30 bg-primary/[0.08] hover:bg-primary/[0.14]',
  },
  EXAM: {
    label: 'Exam',
    plural: 'Exams',
    icon: FileCheck2,
    swatch: 'bg-chart-3',
    tone: 'border-chart-3/45 bg-chart-3/[0.1] hover:bg-chart-3/[0.17]',
  },
  MEETING: {
    label: 'Meeting',
    plural: 'Meetings',
    icon: Users,
    swatch: 'bg-muted-foreground',
    tone: 'border-input/55 bg-secondary hover:bg-secondary/70',
  },
  SPECIAL_EVENT: {
    label: 'Special event',
    plural: 'Special events',
    icon: Flag,
    swatch: 'bg-academic-gold',
    tone: 'border-academic-gold bg-academic-gold/20 hover:bg-academic-gold/30',
  },
  HOLIDAY: {
    label: 'Holiday',
    plural: 'Holidays',
    icon: CalendarOff,
    swatch: 'bg-academic-coral',
    tone: 'border-academic-coral/70 bg-academic-coral/[0.16] hover:bg-academic-coral/25',
  },
};

export const CANCELLED_TONE = 'border-dashed border-input/70 bg-card text-muted-foreground hover:bg-muted/60';
export const CLOSED_TONE = 'border-dashed border-border bg-muted/50 text-muted-foreground hover:bg-muted';

export function metaFor(entry: TimetableEntry) {
  return TYPE_META[scheduleTypeOf(entry)];
}

export function occurrenceTone(occurrence: Occurrence) {
  if (occurrence.closedBy) return CLOSED_TONE;
  if (occurrence.entry.status === 'CANCELLED') return CANCELLED_TONE;
  return metaFor(occurrence.entry).tone;
}

export function occurrenceNote(occurrence: Occurrence) {
  if (occurrence.closedBy) return 'No class · holiday';
  if (occurrence.entry.status === 'CANCELLED') return 'Cancelled';
  if (occurrence.entry.status === 'SUBSTITUTED') {
    return occurrence.entry.substituteTeacherName ? `Cover: ${occurrence.entry.substituteTeacherName}` : 'Cover teacher';
  }
  return '';
}

export function isStruck(occurrence: Occurrence) {
  return Boolean(occurrence.closedBy) || occurrence.entry.status === 'CANCELLED';
}
