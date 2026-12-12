import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import QRCode from 'qrcode';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { officialDocumentBackPath, officialDocumentViewPath } from '@/shared/officialDocuments';
import { ApiError, apiGet } from '../../lib/api';
import { useAuth } from '../../providers/AuthProvider';
import type { DocumentSummary } from './documentLabels';

type DocRecord = DocumentSummary & {
  studentName: string;
  studentCode: string;
  className: string | null;
  issuedByName: string | null;
  payload: any;
};
type Branding = { name?: string; contactPhone?: string; logoUrl?: string | null; signatureUrl?: string | null };
type Preview = { doc: DocRecord; branding: Branding; qr: string; verifyUrl: string };

export function DocumentBackLink() {
  const { user } = useAuth();
  const { state, pathname } = useLocation();
  const profile = user?.role === 'STUDENT' && pathname.endsWith('/id-card') && !state?.fromDocuments;
  const target =
    user?.role === 'STUDENT' && !profile ? '/student/documents' : officialDocumentBackPath(user?.role);
  return (
    <Button variant="ghost" render={<Link to={target} />} nativeButton={false}>
      <ArrowLeft />
      Back to {profile ? 'My Profile' : user?.role === 'STUDENT' ? 'My Documents' : 'Documents'}
    </Button>
  );
}

export function DocumentPreview({
  card = false,
  children,
}: {
  card?: boolean;
  children: (preview: Preview) => ReactNode;
}) {
  const { id = '' } = useParams();
  return (
    <LoadPreview key={id} id={id} card={card}>
      {children}
    </LoadPreview>
  );
}

function LoadPreview({
  id,
  card,
  children,
}: {
  id: string;
  card: boolean;
  children: (preview: Preview) => ReactNode;
}) {
  const [preview, setPreview] = useState<Preview>();
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const { state } = useLocation();
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, timeoutMs: 15000 };
    async function load() {
      try {
        const [doc, branding] = await Promise.all([
          apiGet<DocRecord>(`/api/documents/${encodeURIComponent(id)}`, options),
          apiGet<Branding>('/api/settings', options),
        ]);
        if (controller.signal.aborted) return;
        if (doc?.id !== id || !doc.verifyToken || !doc.payload) throw new Error('Incomplete document');
        const verifyUrl = new URL(`/verify/${encodeURIComponent(doc.verifyToken)}`, window.location.origin).href;
        const qr = await QRCode.toDataURL(verifyUrl, { margin: 2, width: card ? 480 : 320 });
        if (!controller.signal.aborted) setPreview({ doc, branding, verifyUrl, qr });
      } catch (error) {
        if (!controller.signal.aborted)
          setFailure(
            error instanceof ApiError && [403, 404].includes(error.status)
              ? 'This document is unavailable to your account.'
              : 'Could not prepare the document for printing.',
          );
      }
    }
    void load();
    return () => controller.abort();
  }, [id, card, revision]);
  if (failure)
    return (
      <main role="alert" className="mx-auto max-w-md space-y-4 p-6 text-center">
        <p>{failure}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <DocumentBackLink />
          <Button
            onClick={() => {
              setFailure('');
              setRevision((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </div>
      </main>
    );
  if (!preview)
    return (
      <p role="status" className="py-20 text-center text-muted-foreground">
        Preparing document…
      </p>
    );
  if (card !== (preview.doc.type === 'STUDENT_ID_CARD'))
    return <Navigate replace state={state} to={officialDocumentViewPath(preview.doc)} />;
  return children(preview);
}

export type DocumentPreviewData = Preview;
