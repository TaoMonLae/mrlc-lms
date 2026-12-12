import { useEffect, useRef, useState } from 'react';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Search,
  Save,
  BookOpen,
  Clock as ClockIcon,
  MapPin
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { isDateOnlyKey, schoolDateKey } from '@/shared/schoolTime';
import { apiGet } from "../../lib/api";
import { toMinutes } from "../../lib/timetable";
import { sendOrQueueMutation } from "../../lib/offlineQueue";

interface RosterStudent { id: string; name: string; studentId: string; photo?: string | null; }
interface TimetableSession {
  id: string;
  classId: string;
  className: string;
  subjectId: string | null;
  subjectName: string;
  subjectColor: string;
  teacherId: string | null;
  teacherName: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string | null;
  status: string;
  scheduleType: string;
  eventDate: string | null;
}

type AttendanceMode = 'daily' | 'session';
type FamilyNotice = { id: string; studentId: string; type: string; startDate: string; endDate: string; status: string };
const NOTICE_LABELS: Record<string, string> = { ILLNESS: 'Illness', MEDICAL: 'Medical appointment', FAMILY: 'Family matter', TRAVEL: 'Travel', HOME_VISIT: 'Home visit', OTHER: 'Other reason' };

export default function TeacherAttendance() {
  // Deep link from the dashboard: /teacher/attendance?sessionId=... opens that
  // session directly in session mode.
  const initialSessionId = new URLSearchParams(window.location.search).get('sessionId') || '';
  const [mode, setMode] = useState<AttendanceMode>('session');
  const defaultToDailyIfEmpty = useRef(!initialSessionId);
  const [classOptions, setClassOptions] = useState<{ value: string; label: string }[]>([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [attendance, setAttendance] = useState<Record<string, 'present' | 'late' | 'absent' | 'excused'>>({});
  const [searchTerm, setSearchTerm] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [classError, setClassError] = useState('');
  const [retry, setRetry] = useState(0);
  const [notices, setNotices] = useState<Record<string, FamilyNotice>>({});

  // Session attendance state
  const [sessions, setSessions] = useState<TimetableSession[]>([]);
  const [selectedSession, setSelectedSession] = useState(initialSessionId);
  const [sessionDate, setSessionDate] = useState(schoolDateKey);
  const attendanceDate = mode === 'session' ? sessionDate : schoolDateKey();

  useEffect(() => {
    const controller = new AbortController();
    setClassError('');
    apiGet<{ id: string; name: string }[]>('/api/teacher/classes', { signal: controller.signal })
      .then(r => {
        if (controller.signal.aborted) return;
        const opts = (r ?? []).map(c => ({ value: c.id, label: c.name }));
        setClassOptions(opts);
        setSelectedClass(prev => opts.some(c => c.value === prev) ? prev : opts[0]?.value || '');
      }).catch(() => { if (!controller.signal.aborted) setClassError('Could not load your classes.'); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (mode !== 'session') return;
    const controller = new AbortController();
    setSessions([]); setSessionError('');
    if (!isDateOnlyKey(sessionDate)) return;
    apiGet<TimetableSession[]>(`/api/timetable?date=${encodeURIComponent(sessionDate)}&scheduleType=CLASS`, { signal: controller.signal })
      .then(r => {
        if (controller.signal.aborted) return;
        const list = (r ?? []).filter(s => s.status !== 'CANCELLED' && s.classId).sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
        if (defaultToDailyIfEmpty.current && !list.length) setMode('daily');
        defaultToDailyIfEmpty.current = false;
        setSessions(list);
        setSelectedSession(prev => {
          if (list.some(s => s.id === prev)) return prev;
          if (prev && prev === initialSessionId) return '';
          return list[0]?.id || '';
        });
      }).catch(() => { if (!controller.signal.aborted) setSessionError('Could not load scheduled sessions.'); });
    return () => controller.abort();
  }, [mode, sessionDate, retry, initialSessionId]);

  // Wait for the deep-linked session to load before resolving its roster.
  const rosterClassId = mode === 'session' ? sessions.find(s => s.id === selectedSession)?.classId : selectedClass;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStudents([]); setAttendance({}); setNotices({}); setRosterError(''); setSearchTerm('');
    setRosterLoading(Boolean(rosterClassId));
    if (!rosterClassId) return;
    const query = new URLSearchParams({ classId: rosterClassId });
    if (mode === 'session') {
      query.set('timetableEntryId', selectedSession);
      query.set('date', attendanceDate);
    }
    const noticeQuery = new URLSearchParams({ classId: rosterClassId, date: attendanceDate });
    Promise.all([
      apiGet<RosterStudent[]>(`/api/teacher/roster?${query}`, { signal, timeoutMs: 20000 }),
      apiGet<FamilyNotice[]>(`/api/family/absences/for-class?${noticeQuery}`, { signal, timeoutMs: 10000 })
        .catch(() => null),
    ]).then(([roster, rows]) => {
      if (signal.aborted) return;
      if (!rows) toast.warning('Family notices unavailable. Check absences before submitting.');
      const enrolled = new Set(roster.map(student => student.id));
      const notices = (rows ?? []).filter(row => enrolled.has(row.studentId));
      setNotices(Object.fromEntries(notices.map(row => [row.studentId, row])));
      setAttendance(Object.fromEntries(notices.map(row => [row.studentId, 'excused'])));
      setStudents(roster);
    })
      .catch(() => { if (!signal.aborted) setRosterError('Could not load students. Attendance has not been changed.'); })
      .finally(() => { if (!signal.aborted) setRosterLoading(false); });
    return () => controller.abort();
  }, [rosterClassId, mode, selectedSession, attendanceDate, retry]);

  const handleStatusChange = (studentId: string, status: 'present' | 'late' | 'absent' | 'excused') => {
    setAttendance(prev => ({ ...prev, [studentId]: status }));
  };

  const handleSave = async () => {
    if (savingRef.current || rosterLoading || !students.length || rosterError || (mode === 'session' ? sessionError : classError)) return;
    const unmarked = students.filter(s => !attendance[s.id]).length;
    if (unmarked) {
      toast.warning(`${unmarked} student${unmarked > 1 ? 's' : ''} not yet marked.`, {
        description: 'Please mark attendance for all students before submitting.',
      });
      return;
    }

    const sessionForApi = mode === 'session' ? sessions.find(s => s.id === selectedSession) : null;
    const classIdForApi = mode === 'session' ? sessionForApi?.classId : selectedClass;

    if (!classIdForApi) {
      toast.error('Please select a class or session first.');
      return;
    }

    savingRef.current = true; setSaving(true);
    try {
      const records = students.map((s) => ({
        studentId: s.id,
        status: attendance[s.id].toUpperCase(),
        remarks: notices[s.id] && attendance[s.id] === 'excused' ? `Family notice: ${(NOTICE_LABELS[notices[s.id].type] || 'absence').toLowerCase()}` : null,
      }));

      const payload: any = {
        classId: classIdForApi,
        date: attendanceDate,
        records,
      };

      if (mode === 'session' && sessionForApi) {
        payload.timetableEntryId = sessionForApi.id;
        payload.subjectId = sessionForApi.subjectId;
      }

      const result = await sendOrQueueMutation({ path: '/api/attendance', method: 'POST', body: payload });

      const successMsg = mode === 'session'
        ? `Session attendance saved for ${sessionForApi?.subjectName}!`
        : 'Daily attendance saved successfully!';

      toast.success(result.queued ? 'Attendance saved offline' : successMsg, {
        description: result.queued
          ? `${students.length} records will sync automatically when this device reconnects.`
          : `${students.length} student${students.length === 1 ? '' : 's'} recorded for ${new Date(attendanceDate).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}.`,
      });
    } catch (err: any) {
      toast.error(err.message || 'Failed to save attendance.');
    } finally {
      savingRef.current = false; setSaving(false);
    }
  };

  const markAllPresent = () => {
    const merged = { ...attendance };
    filteredStudents.forEach(s => {
      merged[s.id] = notices[s.id] ? 'excused' : 'present';
    });
    setAttendance(merged);
  };

  const filteredStudents = students.filter(s =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.studentId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const selectedSessionData = sessions.find(s => s.id === selectedSession);

  return (
    <div className="space-y-6">
      {(rosterError || (mode === 'session' ? sessionError : classError)) && <div role="alert" className="rounded-lg border border-destructive/30 p-4 space-y-3"><p>{rosterError || (mode === 'session' ? sessionError : classError)}</p><Button variant="outline" onClick={() => setRetry(n => n + 1)}>Retry</Button></div>}
      {rosterLoading && <p role="status" className="text-sm text-muted-foreground">Loading students…</p>}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight uppercase">Take Attendance</h1>
          <p className="text-sm text-muted-foreground mt-1 font-medium">Record attendance for your assigned classes and sessions.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={markAllPresent} disabled={saving || rosterLoading || !filteredStudents.length} className="h-10 px-4 font-bold text-[11px] uppercase tracking-widest border-border">
            {searchTerm ? 'Mark Shown Present' : 'Mark All Present'}
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || rosterLoading || !students.length || Boolean(rosterError || (mode === 'session' ? sessionError : classError))} className="h-10 px-6 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[11px] uppercase tracking-widest shadow-none">
            <Save className="h-3.5 w-3.5 mr-2" /> Save Attendance
          </Button>
        </div>
      </div>

      <Card className="border-border overflow-hidden bg-card shadow-sm">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row gap-4 items-center justify-between bg-muted/30">
          <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
            {/* Mode Selector */}
            <div className="flex flex-col gap-1.5 min-w-[140px]">
              <span className="text-[11px] font-black uppercase text-muted-foreground tracking-widest px-1">Mode</span>
              <Select value={mode} disabled={saving} onValueChange={(v) => {
                if (!v || v === mode) return;
                defaultToDailyIfEmpty.current = false;
                setSessions([]);
                setMode(v as AttendanceMode);
              }}>
                <SelectTrigger aria-label="Mode" className="h-10 border-border bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily Attendance</SelectItem>
                  <SelectItem value="session">Session Attendance</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Daily Mode: Class Selector */}
            {mode === 'daily' && (
              <div className="flex flex-col gap-1.5 min-w-[200px]">
                <span className="text-[11px] font-black uppercase text-muted-foreground tracking-widest px-1">Class</span>
                <Select value={selectedClass} onValueChange={setSelectedClass} disabled={saving}>
                  <SelectTrigger aria-label="Class" className="h-10 border-border bg-card">
                    <SelectValue placeholder="Select Class">
                      {classOptions.find(o => o.value === selectedClass)?.label ?? 'Select Class'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {classOptions.map(o => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Session Mode: Date and Session Selectors */}
            {mode === 'session' && (
              <>
                <div className="flex flex-col gap-1.5 min-w-[160px]">
                  <span className="text-[11px] font-black uppercase text-muted-foreground tracking-widest px-1">Date</span>
                  <Input
                    type="date"
                    aria-label="Date"
                    value={sessionDate}
                    disabled={saving}
                    onChange={(e) => {
                      defaultToDailyIfEmpty.current = false;
                      setSessions([]);
                      setSelectedSession('');
                      setSessionDate(e.target.value);
                    }}
                    className="h-10 border-border bg-card"
                  />
                </div>
                <div className="flex flex-col gap-1.5 min-w-[280px]">
                  <span className="text-[11px] font-black uppercase text-muted-foreground tracking-widest px-1">Session</span>
                  <Select value={selectedSession} onValueChange={setSelectedSession} disabled={saving || sessions.length === 0}>
                    <SelectTrigger aria-label="Session" className="h-10 border-border bg-card">
                      <SelectValue placeholder="Select Session">
                        {selectedSessionData ? (
                          <div className="flex items-center gap-2">
                            <Badge className={`h-5 w-5 rounded-full p-0 border-2 border-white shadow-sm ${selectedSessionData.subjectColor?.replace('bg-', 'bg-') || 'bg-blue-500'}`} />
                            <span className="font-bold text-xs">{selectedSessionData.subjectName}</span>
                            <span className="text-muted-foreground text-xs">{selectedSessionData.startTime} - {selectedSessionData.endTime}</span>
                          </div>
                        ) : 'Select Session'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {sessions.map(s => (
                        <SelectItem key={s.id} value={s.id}>
                          <div className="flex items-center gap-3">
                            <Badge className={`h-4 w-4 rounded-full p-0 ${s.subjectColor?.replace('bg-', 'bg-') || 'bg-blue-500'}`} />
                            <div className="flex flex-col">
                              <span className="font-bold text-xs">{s.subjectName}</span>
                              <span className="text-[11px] text-muted-foreground">{s.className} · {s.startTime} - {s.endTime} {s.room && `· ${s.room}`}</span>
                            </div>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Find student..."
              aria-label="Find student"
              className="pl-10 h-10 bg-card border-border"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        {/* Session Info Banner */}
        {mode === 'session' && selectedSessionData && (
          <div className="bg-muted/50 border-b border-border px-6 py-3">
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div className="flex items-center gap-2">
                <Badge className={`h-2 w-2 rounded-full p-0 ${selectedSessionData.subjectColor?.replace('bg-', 'bg-') || 'bg-blue-500'}`} />
                <span className="font-bold text-foreground">{selectedSessionData.subjectName}</span>
              </div>
              <div className="flex items-center gap-1 text-muted-foreground">
                <BookOpen className="h-3 w-3" />
                <span>{selectedSessionData.className}</span>
              </div>
              <div className="flex items-center gap-1 text-muted-foreground">
                <ClockIcon className="h-3 w-3" />
                <span>{selectedSessionData.startTime} - {selectedSessionData.endTime}</span>
              </div>
              {selectedSessionData.room && (
                <div className="flex items-center gap-1 text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  <span>{selectedSessionData.room}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="p-0">
          <div className="divide-y divide-border">
            {filteredStudents.map((student) => (
              <div key={student.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 px-6 hover:bg-muted/30 transition-colors gap-4">
                <div className="flex items-center gap-4">
                  <Avatar className="h-10 w-10 border border-border">
                    <AvatarImage src={student.photo} />
                    <AvatarFallback>{student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div>
                    <h4 className="text-sm font-bold text-foreground uppercase tracking-tight">{student.name}</h4>
                    <p className="text-[11px] font-bold text-muted-foreground tracking-widest uppercase">{student.studentId}</p>
                    {notices[student.id] && <p className="mt-1 text-xs font-medium text-primary">Family notice · {NOTICE_LABELS[notices[student.id].type] || 'Absence'}{notices[student.id].startDate.slice(0, 10) !== notices[student.id].endDate.slice(0, 10) ? ` · until ${new Intl.DateTimeFormat('en-MY', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(notices[student.id].endDate))}` : ''}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-1 bg-muted p-1 rounded-lg w-fit">
                  <Button
                    variant={attendance[student.id] === 'present' ? 'default' : 'ghost'}
                    size="sm"
                    disabled={saving}
                    aria-pressed={attendance[student.id] === 'present'}
                    aria-label={`${student.name} present`}
                    onClick={() => handleStatusChange(student.id, 'present')}
                    className={`h-9 px-3 font-bold text-[11px] uppercase tracking-wider rounded-md ${
                      attendance[student.id] === 'present'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-emerald-600'
                    }`}
                  >
                    P
                  </Button>
                  <Button
                    variant={attendance[student.id] === 'late' ? 'default' : 'ghost'}
                    size="sm"
                    disabled={saving}
                    aria-pressed={attendance[student.id] === 'late'}
                    aria-label={`${student.name} late`}
                    onClick={() => handleStatusChange(student.id, 'late')}
                    className={`h-9 px-3 font-bold text-[11px] uppercase tracking-wider rounded-md ${
                      attendance[student.id] === 'late'
                      ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-amber-500'
                    }`}
                  >
                    L
                  </Button>
                  <Button
                    variant={attendance[student.id] === 'absent' ? 'default' : 'ghost'}
                    size="sm"
                    disabled={saving}
                    aria-pressed={attendance[student.id] === 'absent'}
                    aria-label={`${student.name} absent`}
                    onClick={() => handleStatusChange(student.id, 'absent')}
                    className={`h-9 px-3 font-bold text-[11px] uppercase tracking-wider rounded-md ${
                      attendance[student.id] === 'absent'
                      ? 'bg-red-500 hover:bg-red-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-red-500'
                    }`}
                  >
                    A
                  </Button>
                  <Button
                    variant={attendance[student.id] === 'excused' ? 'default' : 'ghost'}
                    size="sm"
                    disabled={saving}
                    aria-pressed={attendance[student.id] === 'excused'}
                    aria-label={`${student.name} excused`}
                    onClick={() => handleStatusChange(student.id, 'excused')}
                    className={`h-9 px-3 font-bold text-[11px] uppercase tracking-wider rounded-md ${
                      attendance[student.id] === 'excused'
                      ? 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-blue-500'
                    }`}
                  >
                    E
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 bg-muted/30 border-t border-border">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex flex-wrap gap-6 text-[11px] font-bold text-muted-foreground uppercase tracking-widest">
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-emerald-500" /> Present: {Object.values(attendance).filter(v => v === 'present').length}</div>
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-amber-500" /> Late: {Object.values(attendance).filter(v => v === 'late').length}</div>
              <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-red-500" /> Absent: {Object.values(attendance).filter(v => v === 'absent').length}</div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[11px] text-muted-foreground font-medium italic">All records are logged with server timestamp.</p>
              <Button onClick={handleSave} disabled={saving || rosterLoading || !students.length || Boolean(rosterError || (mode === 'session' ? sessionError : classError))} className="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-bold text-[11px] uppercase tracking-widest px-6 h-10 shadow-none">
                {saving ? 'Saving…' : 'Finalize & Submit'}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
