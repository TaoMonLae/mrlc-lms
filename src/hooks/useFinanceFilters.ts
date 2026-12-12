import { useSearchParams } from 'react-router';

export function useFinanceFilters() {
  const [params, setParams] = useSearchParams();
  const filter = (key: string, fallback = 'ALL') => params.get(key) || fallback;
  const change = (key: string, ...clear: string[]) => (value: string | null) => {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      for (const field of clear) next.delete(field);
      if (value && value !== 'ALL') next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };
  const reset = params.size ? () => setParams({}, { replace: true }) : undefined;
  return { filter, change, reset };
}
