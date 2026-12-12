import { useParams } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { useRequest } from '../../hooks/useRequest';
import CaseForm, { type CaseRecord } from './CaseForm';

export default function CaseEdit() {
  const { id } = useParams();
  const { data, error, retry } = useRequest<CaseRecord>('/api/cases/' + id);
  if (error) return <LoadError title="Case unavailable" message={error} onRetry={retry} />;
  if (!data) return <p role="status">Loading case…</p>;
  return <CaseForm key={data.id} record={data} />;
}
