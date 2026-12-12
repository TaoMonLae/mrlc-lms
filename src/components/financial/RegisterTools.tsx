import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function RegisterSummary({ items, loading }: { items: [string, string | number][]; loading: boolean }) {
  return <dl aria-busy={loading} className="flex flex-wrap gap-px overflow-hidden rounded-lg border border-border bg-border print:hidden">
    {items.map(([label, value]) => <div key={label} className="min-w-0 flex-[1_1_45%] bg-card px-4 py-3 sm:flex-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-lg font-semibold tabular-nums xl:text-xl">{loading ? '…' : value}</dd>
    </div>)}
  </dl>;
}

export function RegisterResults({ count, loading, reset, scope }: {
  count: number; loading: boolean; reset?: () => void; scope?: string;
}) {
  return <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground print:hidden">
    <span role="status">{loading ? 'Loading…' : `${count} ${count === 1 ? 'result' : 'results'}`}{scope && ` · ${scope}`}</span>
    {reset && <Button variant="ghost" size="sm" onClick={reset}><RotateCcw aria-hidden="true" />Clear filters</Button>}
  </div>;
}
