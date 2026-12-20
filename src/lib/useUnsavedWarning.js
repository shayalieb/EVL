import { useEffect } from 'react';

// Asks before unsaved work is thrown away by closing the tab or by following a link elsewhere in the app.
// (The router here cannot block navigation itself, so link clicks are caught first. The browser's Back button is not covered.)
export function useUnsavedWarning(unsaved, message) {
  useEffect(() => {
    if (!unsaved) return undefined;
    const beforeUnload = (event) => { event.preventDefault(); event.returnValue = ''; };
    const click = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (window.confirm(message)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', click, true);
    };
  }, [unsaved, message]);
}
