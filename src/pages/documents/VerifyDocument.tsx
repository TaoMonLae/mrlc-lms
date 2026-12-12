import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { Loader2, ShieldCheck, ShieldX, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiGet, ApiError } from '../../lib/api';
import { formatDocumentDate } from './documentLabels';

interface VerifyResult {
  valid: boolean;
  status: string;
  documentNumber: string;
  documentType: string;
  studentName: string;
  term: string | null;
  issueDate: string;
  expiryDate: string | null;
  school: { name: string; logoUrl: string | null; contactPhone: string | null };
}

const messages = {
  ACTIVE: ['Valid document', 'Check that the details below match your copy.'],
  CANCELLED: ['Cancelled document', 'The school cancelled this document. It is no longer valid.'],
  EXPIRED: ['Expired document', 'The validity period for this card has ended.'],
  REISSUED: ['Replaced document', 'The school issued a newer copy. This one is no longer valid.'],
};

export default function VerifyDocument() {
  const { token = '' } = useParams();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted px-4 py-8">
      <section className="w-full max-w-lg rounded-lg border border-border bg-card p-5 sm:p-7">
        <h1 className="text-lg font-semibold">Document verification</h1>
        <Verification key={token} token={token} />
      </section>
    </main>
  );
}

function Verification({ token }: { token: string }) {
  const [result, setResult] = useState<VerifyResult | 'error' | 'missing' | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiGet<VerifyResult>(`/api/verify/${encodeURIComponent(token)}`, {
      signal: controller.signal,
      timeoutMs: 15000,
    })
      .then((data) => {
        if (
          !data?.school?.name ||
          !data.documentNumber ||
          !Object.hasOwn(messages, data.status) ||
          data.valid !== (data.status === 'ACTIVE')
        )
          throw new Error('Invalid verification response');
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult(error instanceof ApiError && error.status === 404 ? 'missing' : 'error');
      });
    return () => controller.abort();
  }, [token, revision]);
  if (!result)
    return (
      <p role="status" className="flex items-center gap-2 pt-5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Checking the school record…
      </p>
    );
  if (result === 'error' || result === 'missing')
    return (
      <div role="alert" className="space-y-3 pt-5">
        <ShieldX className="size-7 text-destructive" aria-hidden />
        <h2 className="text-xl font-bold">
          {result === 'missing' ? 'Document not found' : 'Verification unavailable'}
        </h2>
        <p className="text-sm text-muted-foreground">
          {result === 'missing'
            ? 'No school record matches this link. Check the address or scan the QR code again.'
            : 'We could not reach the school record. Try again before relying on this copy.'}
        </p>
        {result === 'error' && (
          <Button
            onClick={() => {
              setResult(null);
              setRevision((value) => value + 1);
            }}
          >
            Try again
          </Button>
        )}
      </div>
    );
  const [title, description] = messages[result.status as keyof typeof messages];
  const Icon = result.valid ? ShieldCheck : ShieldAlert;
  const fields = [
    ['Document', result.documentType],
    ['Number', result.documentNumber],
    ['Issued to', result.studentName],
    ['Term', result.term],
    ['Issued', formatDocumentDate(result.issueDate)],
    ['Valid through', result.expiryDate && formatDocumentDate(result.expiryDate)],
    ['School contact', result.school.contactPhone],
  ];
  return (
    <>
      <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground wrap-anywhere">
        {result.school.logoUrl && <img src={result.school.logoUrl} className="size-6 object-contain" alt="" />}
        {result.school.name}
      </div>
      <div role="status" className="my-5 border-y border-border py-5">
        <h2
          className={`flex items-center gap-2 text-xl font-bold ${result.valid ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}
        >
          <Icon aria-hidden />
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <dl className="space-y-3 text-sm">
        {fields.map(
          ([label, value]) =>
            value && (
              <div key={label} className="grid grid-cols-[minmax(6rem,1fr)_2fr] gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-semibold wrap-anywhere">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </>
  );
}
