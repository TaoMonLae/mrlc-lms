import { startTransition, useOptimistic } from 'react';
import { useSearchParams } from 'react-router';

export function useCommunityFilters() {
  const [search, setSearch] = useSearchParams();
  const [params, preview] = useOptimistic(search);

  function apply(next: URLSearchParams) {
    startTransition(() => {
      preview(next);
      setSearch(next, { replace: true });
    });
  }

  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    apply(next);
  }

  return { params, filter, clear: () => apply(new URLSearchParams()) };
}
