import React, { useRef, useState } from 'react';
import { studentCsvIssue } from '../../../shared/studentRecords';
import Papa from 'papaparse';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Upload, Download, AlertCircle, CheckCircle2, Loader2, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { apiSend } from '../../lib/api';
import { TemporaryCredentialsPanel, type TemporaryCredential } from '../auth/TemporaryCredentialsDialog';

// These must match the columns the /api/students/import endpoint reads.
const TEMPLATE_COLUMNS = [
  'studentCode',
  'firstName',
  'lastName',
  'email',
  'password',
  'gender',
  'dateOfBirth',
  'className',
  'academicYear',
  'boardingType',
  'studentCouncilRole',
  'guardianName',
  'guardianPhone',
  'address',
  'status',
  'notes',
];

const SAMPLE_ROWS = [
  [
    'STU-001',
    'Aung',
    'Ko',
    'aung.ko@example.com',
    '',
    'MALE',
    '2007-04-15',
    'Grade 10',
    '',
    'BOARDING',
    'PRESIDENT',
    'Daw Hla',
    '09-123456789',
    'Kuala Lumpur',
    'ACTIVE',
    '',
  ],
  [
    'STU-002',
    'Mya',
    'Win',
    'mya.win@example.com',
    '',
    'FEMALE',
    '2008-09-02',
    'Grade 9',
    '',
    'DAY',
    '',
    'U Tun',
    '09-987654321',
    '',
    'ACTIVE',
    'Transferred in',
  ],
];

/** Downloads the student import template CSV (headers + example rows). */
export function downloadStudentTemplate() {
  const csv = Papa.unparse({ fields: TEMPLATE_COLUMNS, data: SAMPLE_ROWS });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'student_import_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

interface CsvRow {
  [key: string]: string;
}
interface RowError {
  row: number;
  message: string;
}
interface ImportResult {
  createdCount: number;
  failedCount: number;
  errors: RowError[];
  credentials?: TemporaryCredential[];
}

export function StudentCsvImport({ onImported }: { onImported?: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<CsvRow[]>([]);
  const [clientErrors, setClientErrors] = useState<RowError[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);

  const parseVersion = useRef(0);
  const reset = () => {
    parseVersion.current++;
    setFile(null);
    setRows([]);
    setClientErrors([]);
    setResult(null);
  };
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    reset();
    if (!f) return;
    setFile(f);
    const version = parseVersion.current;
    Papa.parse<CsvRow>(f, {
      header: true,
      skipEmptyLines: 'greedy',
      preview: 1001,
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        if (version !== parseVersion.current) return;
        if (res.data.length > 1000) {
          setClientErrors([{ row: 1002, message: 'Import at most 1,000 students at a time.' }]);
          return;
        }
        const issues: RowError[] = res.errors.map((e) => ({ row: (e.row ?? 0) + 2, message: e.message }));
        const codes = new Set<string>();
        const emails = new Set<string>();
        res.data.forEach((row, i) => {
          const code = (row.studentCode || row.studentId || '').trim();
          const email = (row.email || '').trim().toLowerCase();
          const message =
            studentCsvIssue(row) ||
            (emails.has(email) || codes.has(code) ? 'Duplicate student ID or email.' : null);
          if (message) issues.push({ row: i + 2, message });
          codes.add(code);
          emails.add(email);
        });
        setRows(res.data);
        setClientErrors(issues);
        if (!res.data.length) toast.error('No students found in the file.');
      },
      error: () => {
        if (version === parseVersion.current) toast.error('Could not read the CSV file.');
      },
    });
  };

  const downloadTemplate = downloadStudentTemplate;

  const runImport = async () => {
    if (importing || !rows.length || clientErrors.length || result) return;
    setImporting(true);
    try {
      const res = await apiSend<ImportResult>('/api/students/import', 'POST', { rows });
      setResult(res);
      if (res.createdCount > 0) {
        toast.success(`Imported ${res.createdCount} student${res.createdCount === 1 ? '' : 's'}.`);
        onImported?.();
      }
      if (res.failedCount > 0) toast.warning(`${res.failedCount} row${res.failedCount === 1 ? '' : 's'} skipped.`);
    } catch (e: any) {
      toast.error(e?.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const validCount = clientErrors.length ? 0 : rows.length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (importing) return;
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <Upload />
            Import CSV
          </Button>
        }
      />
      <DialogContent
        showCloseButton={!importing}
        className="min-w-0 sm:max-w-2xl [&>*]:min-w-0 [overflow-wrap:anywhere]"
      >
        <DialogHeader>
          <DialogTitle>Import students from CSV</DialogTitle>
          <DialogDescription>
            {result
              ? 'Review the import results and save any one-time passwords before closing.'
              : 'Upload up to 1,000 students at a time. Leave passwords blank to generate one-time sign-in details.'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-4">
          {!result && (
            <>
              <div className="flex items-start gap-3 rounded-sm border border-border p-4">
                <FileSpreadsheet className="mt-1 size-5 shrink-0 text-primary" />
                <div className="space-y-2 text-sm">
                  <h3 className="font-semibold">Prepare the file</h3>
                  <p>
                    Include studentCode, firstName, lastName and email. Replace the example rows before uploading.
                  </p>
                  <p className="text-muted-foreground">
                    Use YYYY-MM-DD for birth dates. If active classes share a name, include academicYear or leave
                    className blank.
                  </p>
                  <Button onClick={downloadTemplate} variant="outline">
                    <Download />
                    Download template
                  </Button>
                </div>
              </div>
              <label className="grid min-w-0 gap-2 text-sm font-medium">
                Student CSV
                <input
                  type="file"
                  disabled={importing}
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="w-full min-w-0 rounded-sm border border-input p-2 text-sm file:mr-3 file:font-semibold file:text-primary"
                />
              </label>
              {file && rows.length > 0 && (
                <p role="status" className="text-sm text-muted-foreground">
                  {rows.length} {rows.length === 1 ? 'row' : 'rows'} in {file.name}
                </p>
              )}
            </>
          )}
          {clientErrors.length > 0 && !result && (
            <div className="rounded-md bg-amber-50 dark:bg-amber-900/10 p-3 text-amber-800 dark:text-amber-300">
              <h4 className="flex items-center font-semibold text-sm">
                <AlertCircle className="mr-2 h-4 w-4" /> Fix these rows before importing
              </h4>
              <ul className="mt-1 max-h-32 overflow-auto text-xs list-disc pl-5">
                {clientErrors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Server result */}
          {result && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> {result.createdCount} imported
                {result.failedCount > 0 && (
                  <span className="text-amber-700 dark:text-amber-400">· {result.failedCount} skipped</span>
                )}
              </div>
              {result.errors.length > 0 && (
                <div className="rounded-md bg-amber-50 dark:bg-amber-900/10 p-3 text-amber-800 dark:text-amber-300">
                  <ul className="max-h-40 overflow-auto text-xs list-disc pl-5">
                    {result.errors.map((e, i) => (
                      <li key={i}>
                        Row {e.row}: {e.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <TemporaryCredentialsPanel credentials={result.credentials ?? []} accountLabel="student" />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            disabled={importing}
            onClick={() => {
              reset();
              setOpen(false);
            }}
          >
            {result ? 'Close' : 'Cancel'}
          </Button>
          {!result && (
            <Button onClick={runImport} disabled={validCount === 0 || clientErrors.length > 0 || importing}>
              {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Import {validCount > 0 ? validCount : ''} student{validCount === 1 ? '' : 's'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
