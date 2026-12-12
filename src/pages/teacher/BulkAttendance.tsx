import { useEffect, useRef, useState } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { isDateOnlyKey, schoolDateKey } from '@/shared/schoolTime';
import { apiGet, apiSend } from "../../lib/api";
import {
  Search,
  Save,
  Clock,
  MapPin,
  CheckCircle2
} from "lucide-react";

interface SessionData {
  id: string;
  classId: string;
  className: string;
  subjectId: string | null;
  subjectName: string;
  subjectColor: string;
  teacherId: string | null;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string | null;
  status?: string;
}

interface StudentData {
  id: string;
  name: string;
  studentId: string;
  photo?: string | null;
}

interface BulkSessionData {
  session: SessionData;
  students: StudentData[];
  attendance: Record<string, 'present' | 'late' | 'absent' | 'excused'>;
  selected: boolean;
  expanded: boolean;
}

function isComplete({ students, attendance }: BulkSessionData) {
  return students.length > 0 && students.every(student => Boolean(attendance[student.id]));
}

export default function BulkAttendance() {
  const [sessions, setSessions] = useState<BulkSessionData[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(schoolDateKey);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const savingRef = useRef(false);

  useEffect(() => {
    setSessions([]);
    setError('');
    if (!isDateOnlyKey(selectedDate)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const options = { signal: controller.signal, timeoutMs: 20000 };
    setLoading(true);
    async function load() {
      const response = await apiGet<SessionData[]>(`/api/timetable?date=${selectedDate}&scheduleType=CLASS`, options);
      const entries = response.filter(s => s.status !== 'CANCELLED' && s.classId);
      const data = await Promise.all(entries.map(async session => {
        const query = new URLSearchParams({ classId: session.classId, timetableEntryId: session.id, date: selectedDate });
        const students = await apiGet<StudentData[]>(`/api/teacher/roster?${query}`, options);
        return { session, students, attendance: {}, selected: students.length > 0, expanded: true };
      }));
      if (!controller.signal.aborted) setSessions(data);
    }
    load()
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Failed to load sessions.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selectedDate, retry]);

  const query = searchTerm.trim().toLowerCase();
  const filteredSessions = sessions.filter(({ session }) =>
    session.className.toLowerCase().includes(query) || session.subjectName?.toLowerCase().includes(query)
  );
  const available = filteredSessions.filter(s => s.students.length > 0);
  const allSelected = available.length > 0 && available.every(s => s.selected);
  const selectedSessions = available.filter(s => s.selected);
  const selectedComplete = selectedSessions.filter(isComplete).length;
  const canSave = !saving && !loading && !error && selectedSessions.length > 0 && selectedComplete === selectedSessions.length;
  const totalStudents = filteredSessions.reduce((sum, s) => sum + s.students.length, 0);
  const totalMarked = filteredSessions.reduce((sum, s) => sum + Object.keys(s.attendance).length, 0);

  const updateSession = (id: string, patch: Partial<BulkSessionData>) => {
    setSessions(prev => prev.map(s => s.session.id === id ? { ...s, ...patch } : s));
  };

  const toggleAllSessions = () => {
    const ids = new Set(available.map(s => s.session.id));
    setSessions(prev => prev.map(s => ids.has(s.session.id) ? { ...s, selected: !allSelected } : s));
  };

  const handleSave = async () => {
    if (savingRef.current || !canSave) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const sessionRecords = selectedSessions.map(s => ({
        timetableEntryId: s.session.id,
        records: s.students.map(student => ({
          studentId: student.id,
          status: s.attendance[student.id].toUpperCase(),
          remarks: null
        }))
      }));
      const result = await apiSend('/api/attendance/bulk', 'POST', { date: selectedDate, sessionRecords });
      if (result.sessionsSuccessful !== sessionRecords.length) {
        toast.error('Some sessions were not saved. Check the attendance report before retrying.');
        return;
      }
      const saved = new Set(sessionRecords.map(s => s.timetableEntryId));
      setSessions(prev => prev.map(s => saved.has(s.session.id) ? { ...s, selected: false } : s));
      toast.success('Bulk attendance saved', {
        description: `${result.sessionsSuccessful} session${result.sessionsSuccessful === 1 ? '' : 's'} recorded for ${selectedDate}.`
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to save bulk attendance");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight uppercase">Bulk Attendance</h1>
          <p className="text-sm text-muted-foreground mt-1 font-medium">Mark attendance for multiple sessions at once.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={toggleAllSessions} disabled={saving || !available.length} className="h-10 px-4 font-bold text-[11px] uppercase tracking-widest border-border">
            {allSelected ? 'Deselect' : 'Select'} {query ? 'Shown' : 'All'} Sessions
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!canSave} className="h-10 px-6 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[11px] uppercase tracking-widest shadow-none">
            <Save className="h-3.5 w-3.5 mr-2" /> {saving ? 'Saving…' : 'Save'} {selectedSessions.length > 0 ? `(${selectedSessions.length})` : ''}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border-border bg-card shadow-sm">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row gap-4 items-center justify-between bg-muted/30">
          <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
            <div className="flex flex-col gap-1.5 min-w-[160px]">
              <span className="text-[11px] font-black uppercase text-muted-foreground tracking-widest px-1">Date</span>
              <Input
                type="date" aria-label="Date" disabled={saving}
                value={selectedDate}
                onChange={(e) => { setSessions([]); setSelectedDate(e.target.value); }}
                className="h-10 border-border bg-card"
              />
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Find session..." aria-label="Find session" disabled={saving}
              className="pl-10 h-10 bg-card border-border"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        {query && <p className="px-4 py-2 text-sm text-muted-foreground">Selection and saving apply only to matching sessions.</p>}
        <div className="px-4 py-3 bg-muted/30 border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-4">
              <span className="text-muted-foreground">{totalStudents} total students</span>
              <span className="text-muted-foreground">{totalMarked} marked</span>
              <span className="text-emerald-600 font-medium">{selectedComplete}/{selectedSessions.length} sessions complete</span>
            </div>
            <div className="w-48 bg-muted rounded-full h-2">
              <div
                className="bg-emerald-500 h-2 rounded-full transition-all"
                style={{ width: `${totalStudents > 0 ? (totalMarked / totalStudents) * 100 : 0}%` }}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Sessions List */}
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          {error}
          <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Retry</Button>
        </div>
      ) : loading ? (
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="p-8 text-center">
            <p className="text-muted-foreground">Loading sessions...</p>
          </CardContent>
        </Card>
      ) : filteredSessions.length === 0 ? (
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="p-8 text-center">
            <p className="text-muted-foreground">{!selectedDate ? 'Choose a date.' : query ? 'No matching sessions.' : 'No sessions found for the selected date.'}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredSessions.map(sessionData => (
            <Card key={sessionData.session.id} className={`border-border bg-white dark:bg-surface-indigo shadow-sm overflow-hidden ${!sessionData.selected ? 'opacity-60' : ''}`}>
              {/* Session Header */}
              <div
                className="p-4 border-b border-border bg-muted/30"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      aria-label={`Select ${sessionData.session.subjectName} ${sessionData.session.className}`}
                      aria-pressed={sessionData.selected}
                      disabled={saving || !sessionData.students.length}
                      onClick={() => updateSession(sessionData.session.id, { selected: !sessionData.selected })}
                      className={`h-5 w-5 rounded border-2 flex items-center justify-center cursor-pointer ${
                        sessionData.selected
                          ? 'bg-primary border-primary'
                          : 'border-input bg-card'
                      }`}
                    >
                      {sessionData.selected && <CheckCircle2 className="h-3 w-3 text-primary-foreground" />}
                    </button>
                    <Badge className={`h-3 w-3 rounded-full p-0 ${sessionData.session.subjectColor || 'bg-blue-500'}`} />
                    <button
                      type="button"
                      aria-expanded={sessionData.expanded}
                      className="text-left hover:underline"
                      onClick={() => updateSession(sessionData.session.id, { expanded: !sessionData.expanded })}
                    >
                      <span className="text-sm font-bold text-foreground">{sessionData.session.subjectName}</span>
                      <span className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-3">
                        <span>{sessionData.session.className}</span>
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {sessionData.session.startTime} - {sessionData.session.endTime}</span>
                        {sessionData.session.room && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {sessionData.session.room}</span>}
                      </span>
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    {isComplete(sessionData) ? (
                      <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-xs">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Complete
                      </Badge>
                    ) : (
                      <Badge className="bg-amber-100 text-amber-700 border-amber-200 text-xs">
                        {Object.keys(sessionData.attendance).length}/{sessionData.students.length} marked
                      </Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => updateSession(sessionData.session.id, {
                        attendance: Object.fromEntries(sessionData.students.map(student => [student.id, 'present']))
                      })}
                      className="h-8 px-3 text-xs"
                      disabled={saving || !sessionData.selected}
                    >
                      Mark All Present
                    </Button>
                  </div>
                </div>
              </div>

              {/* Students List */}
              {sessionData.expanded && (
                <div className="p-0">
                  <div className="divide-y divide-border">
                    {sessionData.students.map((student) => (
                      <div key={student.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 px-6 hover:bg-muted/30 transition-colors gap-4">
                        <div className="flex items-center gap-4">
                          <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">
                            {student.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-foreground uppercase tracking-tight">{student.name}</h4>
                            <p className="text-[11px] font-bold text-muted-foreground tracking-widest uppercase">{student.studentId}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 bg-muted p-1 rounded-lg w-fit">
                          {(['present', 'late', 'absent', 'excused'] as const).map((status) => (
                            <Button
                              key={status}
                              variant={sessionData.attendance[student.id] === status ? 'default' : 'ghost'}
                              size="sm"
                              aria-pressed={sessionData.attendance[student.id] === status}
                              aria-label={`${student.name} ${status}`}
                              onClick={() => updateSession(sessionData.session.id, {
                                attendance: { ...sessionData.attendance, [student.id]: status }
                              })}
                              className={`h-8 px-3 font-bold text-[11px] uppercase tracking-wider rounded-md ${
                                sessionData.attendance[student.id] === status
                                  ? status === 'present' ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                                    : status === 'late' ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                                    : status === 'absent' ? 'bg-red-500 hover:bg-red-600 text-white shadow-sm'
                                    : 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                              disabled={saving || !sessionData.selected}
                            >
                              {status[0].toUpperCase()}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
