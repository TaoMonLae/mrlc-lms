import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { useGradebookScope } from './useGradebook';

type FilterProps = {
  scope: ReturnType<typeof useGradebookScope>;
  disabled?: boolean;
  beforeChange?: () => boolean;
};

export function GradeFilters({ scope, disabled, beforeChange }: FilterProps) {
  const { classId, setClassId, subjects, classes, subjectId, setSubjectId, details } = scope;
  return (
    <div className="grid w-full grid-cols-2 gap-3 lg:w-auto">
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="gradebook-class" className="text-xs text-muted-foreground">
          Class
        </Label>
        <Select
          value={classId}
          onValueChange={(id) => {
            if (id && id !== classId && beforeChange?.() !== false) setClassId(id);
          }}
          disabled={disabled || !classes.length}
        >
          <SelectTrigger
            id="gradebook-class"
            aria-label="Filter gradebook by class"
            className="min-h-11 w-full lg:w-52"
          >
            <SelectValue placeholder="Select a class">
              <span className="truncate">{classes.find((c) => c.id === classId)?.name || 'Select a class'}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {classes.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="gradebook-subject" className="text-xs text-muted-foreground">
          Subject
        </Label>
        <Select
          value={subjectId}
          onValueChange={(id) => {
            if (id && id !== subjectId && beforeChange?.() !== false) setSubjectId(id);
          }}
          disabled={disabled || !classId || !subjects.length}
        >
          <SelectTrigger
            id="gradebook-subject"
            aria-label="Filter gradebook by subject"
            className="min-h-11 w-full lg:w-52"
          >
            <SelectValue>
              <span className="truncate">{subjects.find((s) => s.id === subjectId)?.name || 'All subjects'}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All subjects</SelectItem>
            {subjects.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {details.error && (
        <p role="alert" className="text-sm sm:col-span-2">
          Could not load subjects.{' '}
          <Button variant="link" onClick={details.reload}>
            Retry
          </Button>
        </p>
      )}
    </div>
  );
}

export function GradeLoadError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
      <span>Could not load this view. {error}</span>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
