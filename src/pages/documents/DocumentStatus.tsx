import { Ban, CheckCircle2, Clock3, RefreshCw } from 'lucide-react';
import { DOCUMENT_STATUS_LABELS } from './documentLabels';

const tones = {
  ACTIVE: { icon: CheckCircle2, color: 'text-emerald-800 dark:text-emerald-300' },
  CANCELLED: { icon: Ban, color: 'text-red-800 dark:text-red-300' },
  EXPIRED: { icon: Clock3, color: 'text-amber-800 dark:text-amber-300' },
  REISSUED: { icon: RefreshCw, color: 'text-muted-foreground' },
};

export function DocumentStatus({ status }: { status: string }) {
  const { icon: Icon, color } = tones[status as keyof typeof tones] ?? tones.REISSUED;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${color}`}>
      <Icon className="size-4" aria-hidden />
      {DOCUMENT_STATUS_LABELS[status] || status}
    </span>
  );
}
