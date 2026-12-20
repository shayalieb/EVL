import { createContext, useContext, useEffect } from 'react';

export const SidePanelGuardContext = createContext(null);

// Lets whatever is inside a SidePanel refuse the ✕ button or Escape. `guard('escape' | 'close')` returns false to stay open.
export function useSidePanelGuard(guard) {
  const ref = useContext(SidePanelGuardContext);
  useEffect(() => {
    if (!ref) return undefined;
    ref.current = guard;
    return () => { ref.current = null; };
  });
}
