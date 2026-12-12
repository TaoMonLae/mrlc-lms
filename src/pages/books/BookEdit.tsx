import { useParams } from 'react-router';
import BookForm from './BookForm';
import { CatalogBackLink, useCatalog, type CatalogBook } from './catalog';

export default function BookEdit() {
  const { id } = useParams();
  const { data, fallback } = useCatalog<CatalogBook>('/api/books/' + id);
  if (!data)
    return (
      <div className="space-y-4">
        <CatalogBackLink />
        {fallback}
      </div>
    );
  return <BookForm key={id} book={data} />;
}
