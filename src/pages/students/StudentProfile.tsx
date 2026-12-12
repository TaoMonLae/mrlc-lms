import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Edit, FileText, CalendarDays, CreditCard, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/ui/user-avatar';
import { ProfilePhotoUploader } from '../../components/profile/ProfilePhotoUploader';
import { useRequest } from '../../hooks/useRequest';
import { StudentActions } from './StudentActions';
import { studentName, studentDate, studentStatus, type DirectoryStudent } from './studentDirectory';
import { StudentDocuments } from '@/src/components/students/StudentDocuments';
import { OfficialStudentCard } from '@/src/components/students/OfficialStudentCard';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '../../providers/AuthProvider';
import { usePermissions } from '@/src/lib/permissions';
import { studentAttendanceSummary } from '../../../shared/schoolReports';
import { studentCouncilRoleLabel } from '../../../shared/studentCouncil';
import { StudentProfileTabsList } from '../../components/students/StudentProfileTabsList';

interface StudentRecord extends DirectoryStudent {
  dateOfBirth?: string;
  country?: string;
  boardingType?: string;
  identityType?: string;
  identityNumber?: string;
  guardianName?: string;
  guardianPhone?: string;
  contactNumber?: string;
  emergencyContact?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  address?: string;
  notes?: string;
}
interface FeeTotals {
  currency: string;
  totalExpected: number;
  totalPaid: number;
  balance: number;
}
interface ProfileSummary {
  fees:
    | (FeeTotals & {
        totals: FeeTotals[];
        paymentCount: number;
        rows: Array<{
          id: string;
          receiptNumber: string;
          description: string;
          currency: string;
          amount: number;
          paidAmount: number;
          status: string;
          paymentDate?: string;
        }>;
      })
    | null;
  exams: {
    average: number | null;
    results: Array<{
      id: string;
      title: string;
      subject: string;
      score: number;
      total: number;
      percentage: number;
      grade: string;
      date: string;
    }>;
    available: Array<{
      id: string;
      title: string;
      subject: string;
      type: string;
      date: string;
      totalMarks: number;
      durationMinutes: number;
      questions: number;
    }>;
  } | null;
}
type CaseRow = {
  id: string;
  title: string;
  status: string;
  category: string;
  priority: string;
  description: string;
  createdAt: string;
  _count?: { notes: number };
};

function LoadingSection({ name, error, retry }: { name: string; error?: string; retry: () => void }) {
  return error ? (
    <div role="alert" className="space-y-3 text-sm">
      <p>
        Couldn’t load {name}. {error}
      </p>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      Loading {name}…
    </p>
  );
}

function Details({ title, fields }: { title: string; fields: Record<string, string | undefined | null> }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <dl className="space-y-3 text-sm">
        {Object.entries(fields).map(([key, value]) => (
          <div key={key} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{key}</dt>
            <dd className="text-right font-medium">{value || 'Not recorded'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function StudentProfile() {
  const { id } = useParams<{ id: string }>();
  return <Profile key={id} id={id!} />;
}

function Profile({ id }: { id: string }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const { hasPermission } = usePermissions();
  const canViewCases = isAdmin || hasPermission('view_cases');
  const canViewFees = isAdmin;
  const record = useRequest<StudentRecord>('/api/students/' + id);
  const student = record.data;
  const summary = useRequest<ProfileSummary>(student ? '/api/students/' + id + '/profile-data' : undefined);
  const attendance = useRequest<{ rows: Parameters<typeof studentAttendanceSummary>[0] }>(
    student ? '/api/reports/attendance?classId=all&studentId=' + encodeURIComponent(id) : undefined,
  );
  const cases = useRequest<CaseRow[]>(student && canViewCases ? '/api/cases?studentId=' + id : undefined);
  const back = (
    <Button
      variant="ghost"
      className="-ml-3 text-muted-foreground"
      render={<Link to="/students" state={state} />}
      nativeButton={false}
    >
      <ArrowLeft />
      Back to Students
    </Button>
  );
  if (!student)
    return (
      <div className="space-y-4">
        {back}
        <LoadingSection name="student profile" {...record} />
      </div>
    );
  const attendanceData = studentAttendanceSummary(attendance.data?.rows ?? [], id);
  const feesData = summary.data?.fees;
  const examData = summary.data?.exams;
  const casesData = cases.data;
  const name = studentName(student);
  const photo = student.profilePhotoUrl || student.user?.profilePhotoUrl;
  const emergency =
    [student.emergencyContactName, student.emergencyContactPhone].filter(Boolean).join(' · ') ||
    student.emergencyContact;
  const council = studentCouncilRoleLabel(student.studentCouncilRole);

  const formatCurrency = (amount: number, currency = 'MYR') =>
    new Intl.NumberFormat('en-MY', { style: 'currency', currency }).format(Number(amount || 0));
  const totals = feesData?.totals?.length ? feesData.totals : feesData ? [feesData] : [];
  return (
    <div className="mx-auto max-w-[1400px] space-y-5 [overflow-wrap:anywhere]">
      {back}
      <header className="flex flex-wrap items-center gap-4">
        {isAdmin ? (
          <ProfilePhotoUploader
            targetType="student"
            targetId={id}
            currentUrl={photo}
            fallbackText={name}
            imageClassName="size-16 rounded-full"
            className="max-sm:w-full max-sm:flex-row"
          />
        ) : (
          <UserAvatar name={name} src={photo} className="size-16" />
        )}
        <div className="min-w-0 flex-1 basis-48 space-y-1">
          <h1 className="text-2xl font-bold">{name}</h1>
          <p className="text-sm text-muted-foreground">
            {[
              student.studentCode,
              student.class?.name || 'Unassigned',
              student.class?.academicYear,
              studentStatus(student.status),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('view_reports') && (
            <Button variant="outline" render={<Link to="/reports/students" />} nativeButton={false}>
              <FileText />
              Class report
            </Button>
          )}
          {isAdmin && (
            <>
              <Button render={<Link to={'/students/' + id + '/edit'} state={state} />} nativeButton={false}>
                <Edit />
                Edit profile
              </Button>
              <StudentActions
                student={student}
                profile
                onSaved={(action) =>
                  action === 'delete' ? navigate('/students', { replace: true, state }) : record.retry()
                }
              />
            </>
          )}
        </div>
      </header>
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 md:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="order-last min-w-0 space-y-5 rounded-sm border border-border bg-card p-4 md:order-first">
          <Details
            title="Student details"
            fields={{
              ...(student.preferredName ? { 'Preferred name': student.preferredName } : {}),
              Enrolled: studentDate(student.enrollmentDate),
              Gender: studentStatus(student.gender),
              'Date of birth': studentDate(student.dateOfBirth),
              Country: student.country,
              Residence:
                student.boardingType === 'BOARDING'
                  ? 'Boarding'
                  : student.boardingType === 'DAY'
                    ? 'Day student'
                    : undefined,
              ...(council ? { Council: council } : {}),
              [student.identityType?.replaceAll('_', ' ') || 'ID number']: student.identityNumber,
            }}
          />
          <hr className="border-border" />
          <Details
            title="Contacts"
            fields={{
              Guardian: student.guardianName,
              'Guardian phone': student.guardianPhone,
              'Student phone': student.contactNumber,
              Emergency: emergency,
              Address: student.address,
            }}
          />
        </aside>
        <div className="min-w-0 overflow-hidden rounded-sm border border-border bg-card">
          <Tabs defaultValue="overview" className="min-w-0 w-full gap-0">
            <StudentProfileTabsList canViewFees={canViewFees} canViewCases={canViewCases} />

            <TabsContent value="overview" className="m-0 space-y-5 p-4 sm:p-5">
              <h2 className="text-lg font-semibold">At a glance</h2>
              {!attendance.data ? (
                <LoadingSection name="attendance" {...attendance} />
              ) : (
                <p className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 text-sm">
                  <span>Attendance</span>
                  <strong className="tabular-nums">
                    {attendanceData
                      ? attendanceData.rate +
                        '% · ' +
                        (attendanceData.present + attendanceData.late) +
                        ' of ' +
                        attendanceData.total +
                        ' days'
                      : 'No records'}
                  </strong>
                </p>
              )}
              {!summary.data ? (
                <LoadingSection name="exam and fee records" {...summary} />
              ) : (
                <>
                  <p className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 text-sm">
                    <span>Exam average</span>
                    <strong className="tabular-nums">
                      {examData?.average != null ? examData.average + '%' : 'No graded exams'}
                    </strong>
                  </p>
                  {canViewFees && (
                    <p className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 text-sm">
                      <span>Fee balance</span>
                      <strong className="tabular-nums">
                        {feesData?.rows.length
                          ? totals.map((t) => formatCurrency(t.balance, t.currency)).join(' · ')
                          : 'No fees recorded'}
                      </strong>
                    </p>
                  )}
                </>
              )}
              <section className="space-y-2">
                <h2 className="text-lg font-semibold">Notes</h2>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {student.notes || 'No notes recorded.'}
                </p>
              </section>
            </TabsContent>
            <TabsContent value="attendance" className="m-0 p-4 sm:p-5">
              {!attendance.data ? (
                <LoadingSection name="attendance" {...attendance} />
              ) : attendanceData ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
                    {[
                      { label: 'Attendance Rate', value: `${attendanceData.rate}%` },
                      { label: 'Total Records', value: attendanceData.total },
                      { label: 'Present', value: attendanceData.present },
                      { label: 'Late', value: attendanceData.late },
                      { label: 'Absent', value: attendanceData.absent },
                      { label: 'Excused', value: attendanceData.excused },
                    ].map((item) => (
                      <div key={item.label} className="rounded-sm border border-border p-4">
                        <p className="text-2xl font-bold text-foreground">{item.value}</p>
                        <p className="text-xs font-semibold text-muted-foreground">{item.label}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Daily attendance counts present and late days across all recorded classes.
                  </p>
                </div>
              ) : (
                <div className="min-h-[240px] flex items-center justify-center text-center text-muted-foreground">
                  <div>
                    <CalendarDays className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
                    <p>No attendance records found for this student.</p>
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent
              value="exams"
              className="p-4 sm:p-5 m-0 border-none min-h-[300px] focus-visible:outline-none focus-visible:ring-0"
            >
              {!summary.data ? (
                <LoadingSection name="exams" {...summary} />
              ) : examData && (examData.results?.length > 0 || examData.available?.length > 0) ? (
                <div className="space-y-6">
                  <p className="text-sm text-muted-foreground">
                    {[
                      examData.average == null ? null : examData.average + '% average',
                      examData.results.length + ' graded',
                      examData.available.length + ' pending',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {examData.results?.length > 0 && (
                    <div>
                      <h3 className="font-bold text-foreground mb-3">Exam Results</h3>
                      <div className="overflow-x-auto rounded-sm border border-border">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-muted/50 text-xs text-muted-foreground">
                            <tr>
                              <th className="px-4 py-3">Exam</th>
                              <th className="px-4 py-3">Subject</th>
                              <th className="px-4 py-3">Score</th>
                              <th className="px-4 py-3">Grade</th>
                              <th className="px-4 py-3">Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {examData.results.map((result) => (
                              <tr key={result.id}>
                                <td className="px-4 py-3 font-semibold text-foreground">{result.title}</td>
                                <td className="px-4 py-3 text-muted-foreground">{result.subject}</td>
                                <td className="px-4 py-3 text-muted-foreground">
                                  {result.score}/{result.total} ({result.percentage}%)
                                </td>
                                <td className="px-4 py-3">
                                  <Badge variant="outline">{result.grade}</Badge>
                                </td>
                                <td className="px-4 py-3 text-muted-foreground">{result.date}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {examData.available?.length > 0 && (
                    <div>
                      <h3 className="font-bold text-foreground mb-3">Pending Exams</h3>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {examData.available.map((exam) => (
                          <div key={exam.id} className="rounded-sm border border-border p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-semibold text-foreground">{exam.title}</p>
                                <p className="text-sm text-muted-foreground">
                                  {exam.subject} • {exam.type}
                                </p>
                              </div>
                              <Badge variant="secondary">{exam.date}</Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-3">
                              {exam.questions} questions • {exam.totalMarks || 'N/A'} marks •{' '}
                              {exam.durationMinutes ? `${exam.durationMinutes} min` : 'No time limit'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="min-h-[240px] flex items-center justify-center text-center text-muted-foreground">
                  <div>
                    <FileText className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
                    <p>No exam results or pending exams found for this student.</p>
                  </div>
                </div>
              )}
            </TabsContent>

            {canViewFees && (
              <TabsContent
                value="fees"
                className="p-4 sm:p-5 m-0 border-none min-h-[300px] focus-visible:outline-none focus-visible:ring-0"
              >
                {!summary.data ? (
                  <LoadingSection name="fees" {...summary} />
                ) : feesData && feesData.rows?.length > 0 ? (
                  <div className="space-y-6">
                    {totals.map((t) => (
                      <dl key={t.currency} className="flex flex-wrap justify-between gap-4">
                        {Object.entries({
                          'Total fees': t.totalExpected,
                          Paid: t.totalPaid,
                          Balance: t.balance,
                        }).map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-sm text-muted-foreground">{label}</dt>
                            <dd className="text-lg font-semibold tabular-nums">
                              {formatCurrency(value, t.currency)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ))}
                    <div className="overflow-x-auto rounded-sm border border-border">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/50 text-xs text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3">Receipt</th>
                            <th className="px-4 py-3">Description</th>
                            <th className="px-4 py-3">Amount</th>
                            <th className="px-4 py-3">Paid</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {feesData.rows.map((fee) => (
                            <tr key={fee.id}>
                              <td className="px-4 py-3 font-mono text-muted-foreground">
                                {fee.receiptNumber || '—'}
                              </td>
                              <td className="px-4 py-3 font-semibold text-foreground">
                                {fee.description || 'School fee'}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">
                                {formatCurrency(fee.amount, fee.currency)}
                              </td>
                              <td className="px-4 py-3">{formatCurrency(fee.paidAmount, fee.currency)}</td>
                              <td className="px-4 py-3">
                                <Badge
                                  variant={fee.status === 'PAID' ? 'default' : 'secondary'}
                                  className={fee.status === 'PAID' ? 'bg-emerald-500' : ''}
                                >
                                  {fee.status}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">
                                {fee.paymentDate ? studentDate(fee.paymentDate) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="min-h-[240px] flex items-center justify-center text-center text-muted-foreground">
                    <div>
                      <CreditCard className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
                      <p>No fee payment records found for this student.</p>
                    </div>
                  </div>
                )}
              </TabsContent>
            )}

            <TabsContent
              value="documents"
              className="p-4 sm:p-5 m-0 border-none focus-visible:outline-none focus-visible:ring-0"
            >
              <div className="space-y-6">
                <OfficialStudentCard studentId={id || undefined} />
                <div className="border-t border-border pt-6">
                  <StudentDocuments studentId={id || ''} />
                </div>
              </div>
            </TabsContent>

            {canViewCases && (
              <TabsContent
                value="cases"
                className="p-4 sm:p-5 m-0 border-none min-h-[300px] focus-visible:outline-none focus-visible:ring-0"
              >
                {!casesData ? (
                  <LoadingSection name="case records" {...cases} />
                ) : casesData.length === 0 ? (
                  <div className="flex items-center justify-center min-h-[240px]">
                    <div className="text-center text-muted-foreground">
                      <AlertTriangle className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
                      <p>No case records for this student.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {casesData.map((c) => (
                      <Link
                        key={c.id}
                        to={`/cases/${c.id}`}
                        className="block rounded-sm border border-border p-4 hover:border-primary hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="font-semibold text-foreground">{c.title}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge
                              className={
                                c.status === 'RESOLVED'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border-0'
                                  : c.status === 'IN_PROGRESS'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-0'
                                    : c.status === 'CLOSED'
                                      ? 'bg-muted text-muted-foreground border-0'
                                      : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-0'
                              }
                            >
                              {(c.status || 'OPEN').replace('_', ' ')}
                            </Badge>
                            <Badge
                              variant={c.priority === 'URGENT' ? 'destructive' : 'outline'}
                              className="uppercase text-xs"
                            >
                              {c.priority}
                            </Badge>
                          </div>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{c.description}</p>
                        <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                          {c.category && <span>{c.category}</span>}
                          <span>Opened {studentDate(c.createdAt)}</span>
                          {c._count?.notes > 0 && (
                            <span>
                              {c._count.notes} note{c._count.notes === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
    </div>
  );
}
