import { useState } from 'react';
import { Link } from 'react-router';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useApiList } from '../../hooks/useApiList';
import { downloadAuthenticatedFile } from '../../lib/api';
import { officialDocumentLabel, officialDocumentViewPath } from '@/shared/officialDocuments';
import { documentStatus, formatDocumentDate, type DocumentSummary } from '../documents/documentLabels';
import { DocumentStatus } from '../documents/DocumentStatus';

export default function StudentDocumentsPage() {
  const { data, loading, error, reload } = useApiList<DocumentSummary>('/api/student/documents');
  const current = data.filter((doc) => documentStatus(doc) === 'ACTIVE');
  const previous = data.filter((doc) => ['EXPIRED', 'REISSUED'].includes(documentStatus(doc)));

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <header>
        <h1 className="text-2xl font-bold">My Documents</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Open a document to print it or save a PDF. Use Verify to check its current status.
        </p>
      </header>
      {loading ? (
        <p role="status" className="py-8 text-center text-muted-foreground">
          Loading documents…
        </p>
      ) : error ? (
        <div role="alert" className="space-y-3 rounded-md border border-border bg-card p-6 text-center">
          <p>Could not load your documents.</p>
          <Button variant="outline" onClick={reload}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {current.length ? (
            <DocumentList title="Current documents" docs={current} />
          ) : (
            <p className="rounded-md border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              {previous.length
                ? 'You have no current documents. Contact the school office for a new copy.'
                : 'No documents have been issued to you yet.'}
            </p>
          )}
          {!!previous.length && <DocumentList title="Previous documents" docs={previous} />}
        </>
      )}
    </div>
  );
}

function DocumentList({ title, docs }: { title: string; docs: DocumentSummary[] }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-md border border-border bg-card">
        {docs.map((doc) => (
          <li
            key={doc.id}
            className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
          >
            <div className="min-w-0 space-y-1 wrap-anywhere">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="font-semibold">{officialDocumentLabel(doc.type)}</h3>
                <DocumentStatus status={documentStatus(doc)} />
              </div>
              <p className="text-sm">
                {doc.term && <>{doc.term} · </>}
                <span className="font-mono text-xs">{doc.documentNumber}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                Issued {formatDocumentDate(doc.issueDate)}
                {doc.expiryDate && <> · Valid through {formatDocumentDate(doc.expiryDate)}</>}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link state={{ fromDocuments: true }} to={officialDocumentViewPath(doc)} />}
              >
                Open
              </Button>
              {doc.type === 'STUDENT_ID_CARD' && documentStatus(doc) === 'ACTIVE' && <CardDownload doc={doc} />}
              <Button
                variant="ghost"
                nativeButton={false}
                render={<a href={`/verify/${doc.verifyToken}`} target="_blank" rel="noreferrer" />}
              >
                Verify <ExternalLink />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardDownload({ doc }: { doc: DocumentSummary }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadAuthenticatedFile(`/api/documents/${doc.id}/student-card.pdf`, `${doc.documentNumber}.pdf`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not download your card.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" onClick={download} disabled={busy} aria-label="Download student card PDF">
      {busy ? <Loader2 className="animate-spin" /> : <Download />} PDF
    </Button>
  );
}
