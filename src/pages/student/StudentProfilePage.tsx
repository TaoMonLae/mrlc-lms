import { useRequest } from '../../hooks/useRequest';
import { LoadError } from '../../components/ui/load-error';
import { Link } from 'react-router';
import {
  User,
  Mail,
  Calendar,
  ShieldCheck,
  Users,
  BookOpen,
  AlertCircle,
  Printer
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { HoloProfileHeader } from '@/src/components/profile/HoloProfileHeader';
import { OfficialStudentCard } from '@/src/components/students/OfficialStudentCard';

interface StudentProfile {
  name: string; studentId: string; role: string; status: string; class: string;
  profilePhotoUrl?: string | null;
  email: string; phone: string; address: string; birthDate: string; gender: string;
  enrollmentDate: string; guardian: { name: string; relationship: string; phone: string; email: string };
  attendanceRate: number | null; academicYear: string;
}

export default function StudentProfilePage() {
  const { data: student, error, retry } = useRequest<StudentProfile>('/api/student/profile');
  if (error) return <LoadError title="My profile" message="Could not load your profile." onRetry={retry} />;
  if (!student) return <p role="status">Loading your profile…</p>;
  const handlePrint = () => window.print();

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-10">
      {/* Print Button - Hidden in print */}
      <div className="flex justify-end no-print">
        <Button variant="outline" onClick={handlePrint}>
          <Printer className="mr-2 h-4 w-4" /> Print profile
        </Button>
      </div>

      <div className="flex flex-col md:flex-row items-center md:items-start gap-8">
        <HoloProfileHeader
          name={student.name}
          title={student.class || 'Student'}
          handle={student.studentId}
          status={student.status}
          photoUrl={student.profilePhotoUrl}
          onPhotoUploaded={retry}
          targetType="student"
          canEditPhoto={false}
          enableEffects={false}
          contactText="Print Profile"
          onContactClick={handlePrint}
        />
        <div className="flex-1 w-full bg-card p-8 rounded-sm border border-border shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-aubergine-500/5 rounded-full -mr-16 -mt-16" />
          <div className="flex flex-wrap justify-center md:justify-start gap-4 text-sm font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> {student.studentId}</span>
            <span className="flex items-center gap-1.5"><BookOpen className="h-4 w-4" /> {student.class}</span>
            <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4" /> Joined {student.enrollmentDate?.slice(0, 4) || '—'}</span>
          </div>
        </div>
      </div>

      <OfficialStudentCard />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-8">
          {/* General Information */}
          <Card className="border-border shadow-sm overflow-hidden">
            <CardHeader className="bg-muted/50 border-b border-border">
              <CardTitle className="text-base flex items-center gap-2">
                <User className="h-4 w-4 text-aubergine-600" /> General Information
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <InfoItem label="Full Name" value={student.name} />
                <InfoItem label="Student ID" value={student.studentId} />
                <InfoItem label="Date of Birth" value={student.birthDate} />
                <InfoItem label="Gender" value={student.gender} />
                <InfoItem label="Class" value={student.class} />
                <InfoItem label="Enrollment Date" value={student.enrollmentDate} />
              </div>
            </CardContent>
          </Card>

          {/* Contact Information */}
          <Card className="border-border shadow-sm overflow-hidden">
            <CardHeader className="bg-muted/50 border-b border-border">
              <CardTitle className="text-base flex items-center gap-2">
                <Mail className="h-4 w-4 text-aubergine-600" /> Contact Details
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <InfoItem label="Email Address" value={student.email} />
                <InfoItem label="Phone Number" value={student.phone} />
                <div className="sm:col-span-2">
                  <InfoItem label="Current Address" value={student.address} />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Guardian Information */}
          <Card className="border-border shadow-sm overflow-hidden">
            <CardHeader className="bg-muted/50 border-b border-border">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="h-4 w-4 text-aubergine-600" /> Guardian Details
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <InfoItem label="Guardian Name" value={student.guardian.name} />
                <InfoItem label="Relationship" value={student.guardian.relationship} />
                <InfoItem label="Guardian Phone" value={student.guardian.phone} />
                <InfoItem label="Guardian Email" value={student.guardian.email || 'N/A'} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-8">
          {/* Security Box */}
          <div className="bg-blue-50 dark:bg-blue-900/10 p-6 rounded-sm border border-blue-100 dark:border-blue-900/30 flex flex-col items-center text-center">
            <div className="p-3 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full mb-4">
              <AlertCircle className="h-8 w-8" />
            </div>
            <h4 className="text-sm font-bold text-blue-900 dark:text-blue-400 uppercase tracking-widest mb-2">Need to update info?</h4>
            <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
              For security reasons, students cannot modify their own profile data. Please contact the administrative office if you need to update any information.
            </p>
          </div>

          {/* Academic Summary */}
          <Card className="border-border shadow-sm overflow-hidden">
            <CardHeader className="pb-4">
              <CardTitle className="text-sm font-bold">Academic Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <Link to="/student/attendance" className="text-primary font-medium hover:underline">Daily attendance</Link>
                  <span className="text-foreground font-semibold">{student.attendanceRate == null ? 'No records' : student.attendanceRate + '%'}</span>
                </div>
                <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, Math.max(0, student.attendanceRate))}%` }} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs mb-2 border-t border-border pt-3">
                  <span className="text-muted-foreground font-medium font-bold uppercase tracking-tighter">Current Class</span>
                  <span className="text-aubergine-600 font-bold">{student.class}</span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs mb-2 border-t border-border pt-3">
                  <span className="text-muted-foreground font-medium font-bold uppercase tracking-tighter">Academic Year</span>
                  <span className="text-foreground font-bold">{student.academicYear || 'Unassigned'}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] uppercase font-bold tracking-widest text-muted-foreground leading-none mb-1.5">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value || '—'}</p>
    </div>
  );
}
