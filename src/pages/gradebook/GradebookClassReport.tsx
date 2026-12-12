import { BarChart3 } from 'lucide-react';
import { GradeFilters, GradeLoadError } from './GradeFilters';
import { useGradebookScope, useGradeQuery } from './useGradebook';
import { CATEGORY_LABELS } from './gradebookModel';

const SUBJECT_LABELS: Record<string, string> = { RLA: 'RLA', MATH: 'Math', SCIENCE: 'Science', SOCIAL_STUDIES: 'Social Studies' };
const STATUS_LABELS: Record<string, string> = {
  NOT_READY: 'Not Ready', DEVELOPING: 'Developing', NEAR_READY: 'Near Ready', READY: 'Ready', TEST_SCHEDULED: 'Scheduled', PASSED: 'Passed',
};
const GRADES = ['A+', 'A', 'B', 'C', 'D', 'F'];

interface Report {
  studentCount: number;
  gradedCount: number;
  classAverage: number | null;
  categoryAverages: Record<string, number | null>;
  distribution: Record<string, number>;
  warnings: number;
  readinessDistribution: Record<string, Record<string, number>>;
}

export default function GradebookClassReport() {
  const scope = useGradebookScope();
  const { classId, classQuery, params } = scope;
  const { data: report, error, reload, loading } = useGradeQuery<Report>(classId ? `/api/reports/class-performance?${params}` : null);
  const maxDist = report ? Math.max(1, ...GRADES.map((g) => report.distribution[g] || 0)) : 1;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" /> Class Performance
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Grade distribution, category averages and GED readiness across the class.</p>
        </div>
        <GradeFilters scope={scope} />
      </div>
      {classQuery.error ? <GradeLoadError error={classQuery.error} retry={classQuery.reload} /> :
        loading || classQuery.loading ? <p role="status">Loading report…</p> :
        error ? <GradeLoadError error={error} retry={reload} /> :
        !classId && <p>No classes available.</p>}

      {!loading && report && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-border py-4 tabular-nums">
            {[
              { label: 'Students', value: report.studentCount },
              { label: 'Graded', value: report.gradedCount },
              { label: 'Class Average', value: report.classAverage != null ? `${report.classAverage}%` : '—' },
              { label: 'Academic Warnings', value: report.warnings, warn: report.warnings > 0 },
            ].map((s) => (
              <div key={s.label}>
                <p className="text-sm font-medium text-muted-foreground">{s.label}</p>
                <p className={`text-2xl font-bold mt-1 ${s.warn ? 'text-destructive' : 'text-foreground'}`}>{s.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Grade distribution */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-bold text-foreground mb-4 text-sm">Grade Distribution</h3>
              <div className="flex items-end gap-3 h-44">
                {GRADES.map((g) => (
                  <div key={g} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-xs font-semibold text-muted-foreground">{report.distribution[g] || 0}</span>
                    <div className="w-full rounded-t bg-primary" style={{ height: `${((report.distribution[g] || 0) / maxDist) * 130}px` }} />
                    <span className="text-xs font-bold text-muted-foreground">{g}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Category averages */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-bold text-foreground mb-4 text-sm">Category Averages</h3>
              <div className="space-y-3">
                {Object.keys(CATEGORY_LABELS).map((c) => {
                  const v = report.categoryAverages[c];
                  return (
                    <div key={c}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-muted-foreground">{CATEGORY_LABELS[c]}</span>
                        <span className="font-semibold text-foreground">{v != null ? `${v}%` : '—'}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${v ?? 0}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* GED readiness distribution */}
          <div className="bg-card border border-border rounded-lg p-6">
            <h3 className="font-bold text-foreground mb-4 text-sm">GED readiness for the whole class</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground font-semibold text-xs">
                  <tr>
                    <th className="py-2 pr-4">Subject</th>
                    {Object.keys(STATUS_LABELS).map((st) => <th key={st} className="py-2 px-3 text-center">{STATUS_LABELS[st]}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {Object.keys(SUBJECT_LABELS).map((sub) => (
                    <tr key={sub}>
                      <td className="py-2 pr-4 font-medium text-foreground">{SUBJECT_LABELS[sub]}</td>
                      {Object.keys(STATUS_LABELS).map((st) => (
                        <td key={st} className="py-2 px-3 text-center text-muted-foreground">{report.readinessDistribution?.[sub]?.[st] || 0}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
