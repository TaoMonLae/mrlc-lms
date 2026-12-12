import { useEffect } from 'react';

export function useGradeLeaveGuard(dirty: boolean, busy: boolean, message: string) {
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        link.origin !== location.origin
      )
        return;
      if (busy || !window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', onLink, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', onLink, true);
    };
  }, [dirty, busy, message]);

  return () => !busy && (!dirty || window.confirm(message));
}
