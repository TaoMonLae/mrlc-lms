import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BookOpen, Calendar, Download, FileCheck, Loader2, ShieldAlert, Users, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { downloadAuthenticatedFile } from "../../lib/api";

type ExportFormat = "csv" | "json";
type ExportModule = { id: string; title: string; icon: LucideIcon; description: string; sensitive: boolean };

const exportModules: ExportModule[] = [
  { id: "students", title: "Students", icon: Users, description: "Student profiles and enrolment details.", sensitive: false },
  { id: "teachers", title: "Teachers", icon: Users, description: "Teacher profiles and class assignments.", sensitive: false },
  { id: "classes", title: "Classes", icon: BookOpen, description: "Classes and how they are organised.", sensitive: false },
  { id: "attendance", title: "Attendance", icon: Calendar, description: "Every daily attendance mark.", sensitive: false },
  { id: "exams", title: "Exam results", icon: FileCheck, description: "Assessment and exam scores.", sensitive: false },
  { id: "fees", title: "Fee payments", icon: Wallet, description: "Payment history and fee status.", sensitive: false },
  { id: "library", title: "Library resources", icon: BookOpen, description: "The library catalogue.", sensitive: false },
  { id: "cases", title: "Case summaries", icon: ShieldAlert, description: "Safeguarding and discipline cases. Restricted.", sensitive: true },
];

const FORMATS: Array<{ value: ExportFormat; label: string; note: string }> = [
  { value: "csv", label: "CSV", note: "Opens in Excel or Google Sheets" },
  { value: "json", label: "JSON", note: "For moving data to another system" },
];

export default function ExportDataPage() {
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [pending, setPending] = useState<ExportModule | null>(null);
  const [running, setRunning] = useState<string | null>(null);

  const runExport = async (module: ExportModule) => {
    setRunning(module.id);
    try {
      await downloadAuthenticatedFile(`/api/export/${module.id}?format=${format}`, `${module.id}.${format}`);
      toast.success(`${module.title} downloaded as ${format.toUpperCase()}`, { description: "The download is recorded in the audit log." });
    } catch (error: any) {
      toast.error(error.message || `${module.title} could not be exported. Try again.`);
    } finally {
      setRunning(null);
    }
  };

  const requestExport = (module: ExportModule) => {
    if (module.sensitive) setPending(module);
    else void runExport(module);
  };

  return (
    <div className="mx-auto max-w-[1480px] space-y-6 pb-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.035em] text-foreground">Export data</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Download a full copy of one part of the school record for reports or analysis. Each download is recorded in the audit log.</p>
      </header>

      <section aria-labelledby="export-format" className="border border-border bg-card p-4 sm:p-5">
        <h2 id="export-format" className="text-sm font-semibold text-foreground">File type</h2>
        <div role="radiogroup" aria-labelledby="export-format" className="mt-3 grid max-w-xl sm:grid-cols-2">
          {FORMATS.map((option, index) => {
            const active = format === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setFormat(option.value)}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  const next = FORMATS[(index + 1) % FORMATS.length];
                  setFormat(next.value);
                  (event.currentTarget.parentElement?.children[(index + 1) % FORMATS.length] as HTMLButtonElement | undefined)?.focus();
                }}
                className={`border p-3 text-left transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "z-[1] border-academic-navy-deep bg-academic-navy-deep text-white" : "border-border bg-card hover:bg-muted/55"} -mt-px first:mt-0 sm:mt-0 sm:-ml-px sm:first:ml-0`}
              >
                <span className="block text-sm font-semibold">{option.label}</span>
                <span className={`mt-0.5 block text-xs ${active ? "text-white/80" : "text-muted-foreground"}`}>{option.note}</span>
              </button>
            );
          })}
        </div>
      </section>

      <ul className="divide-y divide-border border border-border bg-card">
        {exportModules.map((module) => {
          const Icon = module.icon;
          const busy = running === module.id;
          return (
            <li key={module.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <Icon className={`size-5 shrink-0 ${module.sensitive ? "text-destructive" : "text-muted-foreground"}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{module.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{module.description}</p>
              </div>
              <Button variant="outline" className={`sm:w-48 ${module.sensitive ? "text-destructive" : ""}`} disabled={running !== null} onClick={() => requestExport(module)}>
                {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
                {busy ? "Preparing…" : `Download ${format.toUpperCase()}`}
              </Button>
            </li>
          );
        })}
      </ul>

      <Dialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Download restricted records?</DialogTitle>
            <DialogDescription>
              {pending?.title} contain safeguarding and protection records about students. Keep the file on an encrypted device, do not share it, and delete it when you are done. Your name is recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>Cancel</Button>
            <Button
              id="confirm-sensitive-export-btn"
              className="border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { const module = pending; setPending(null); if (module) void runExport(module); }}
            >
              <Download aria-hidden="true" /> Download {format.toUpperCase()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
