import { useState, type FormEvent, type ComponentProps } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowLeft, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MAX_BOOK_COPIES, latestPublicationYear, validBookCover } from '@/shared/bookCatalog';
import { apiSend } from '@/src/lib/api';
import type { CatalogBook } from './catalog';

const categories = [
  'Academic',
  'Biography',
  'Children',
  'Drama',
  'Fiction',
  'GED Preparation',
  'History',
  'Language Learning',
  'Mathematics',
  'Poetry',
  'Reference',
  'Religion',
  'Science',
  'Social Studies',
  'Technology',
];

function Field({
  name,
  label,
  ...props
}: ComponentProps<typeof Input> & { name: keyof CatalogBook; label: string }) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={name}>
        {label}
        {props.required && ' *'}
      </Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}

export default function BookForm({ book }: { book?: CatalogBook }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const back = book ? '/books/' + book.id : '/books';
  const minimumCopies = Math.max(1, book?.activeLoans || 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const cover = String(data.coverUrl).trim();
    if (cover && !validBookCover(cover)) {
      setError('Enter an HTTP or HTTPS cover URL or a local image path.');
      event.currentTarget.querySelector<HTMLInputElement>('#coverUrl')?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await apiSend<CatalogBook>(
        book ? '/api/books/' + book.id : '/api/books',
        book ? 'PUT' : 'POST',
        data,
      );
      toast.success(book ? 'Book updated.' : 'Book added to the catalog.');
      navigate('/books/' + result.id, { state, replace: true });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Couldn’t save this book. Check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-8">
      <header>
        <Link
          className="mb-2 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline focus-visible:outline-ring"
          to={back}
          state={state}
        >
          <ArrowLeft className="size-4" aria-hidden /> {book ? 'Book details' : 'Book Catalog'}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{book ? 'Edit book' : 'Add book'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Fields marked * are required.</p>
      </header>
      <form className="space-y-4" onSubmit={save}>
        <fieldset disabled={saving} className="space-y-6 rounded-lg border border-border bg-card p-4 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                name="title"
                label="Title"
                defaultValue={book?.title}
                required
                pattern=".*\S.*"
                title="Enter a title."
              />
            </div>
            <Field name="author" label="Author" defaultValue={book?.author || ''} />
            <Field name="isbn" label="ISBN" defaultValue={book?.isbn || ''} />
            <Field
              name="shelfLocation"
              label="Shelf location"
              defaultValue={book?.shelfLocation || ''}
              placeholder="e.g. A-12"
            />
            <div>
              <Field
                name="totalCopies"
                label="Total copies"
                type="number"
                step={1}
                min={minimumCopies}
                max={MAX_BOOK_COPIES}
                defaultValue={book?.totalCopies ?? 1}
                required
              />
              {!!book?.activeLoans && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {book.activeLoans} on loan. Keep at least {minimumCopies}.
                </p>
              )}
            </div>
          </div>
          <section className="space-y-4 border-t border-border pt-5">
            <h2 className="font-semibold">Book details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Category"
                name="category"
                defaultValue={book?.category || ''}
                list="categories"
                placeholder="Choose or type a category"
              />
              <datalist id="categories">
                {categories.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
              <Field label="Language" name="language" defaultValue={book?.language || ''} />
              <Field label="Publisher" name="publisher" defaultValue={book?.publisher || ''} />
              <Field
                label="Publication year"
                name="publishedYear"
                type="number"
                min={1}
                max={latestPublicationYear()}
                step={1}
                defaultValue={book?.publishedYear ?? ''}
              />
              <Field label="Edition" name="edition" defaultValue={book?.edition || ''} />
              <Field
                label="Cover image URL"
                name="coverUrl"
                defaultValue={book?.coverUrl || ''}
                inputMode="url"
                placeholder="https://…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description and notes</Label>
              <Textarea id="description" name="description" defaultValue={book?.description || ''} rows={3} />
            </div>
          </section>
        </fieldset>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => navigate(back, { state, replace: true })}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            <Save aria-hidden />
            {saving ? 'Saving…' : book ? 'Save changes' : 'Save book'}
          </Button>
        </div>
      </form>
    </div>
  );
}
