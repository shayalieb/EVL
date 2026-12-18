import { useEffect, useState } from 'react';
import { apiFetch } from '../context/AuthContext';
import { STAGE_PLOT_ICON_LIST, STAGE_PLOT_ICONS } from './canvasEngine/stagePlotIcons';
import { applyIconRows } from './stagePlotIconRows';

// The icon library lives in the database; the built-in registry is the fallback and the seed. This loads the
// table once per page load and folds it into the shared registry (in place, so every consumer sees it).
let loading = null;
let loaded = false;

export function loadStagePlotIconLibrary() {
  if (loaded) return Promise.resolve(false);
  if (!loading) {
    loading = apiFetch('/stage-plot-icons')
      .then((rows) => { loaded = true; return Array.isArray(rows) ? applyIconRows(STAGE_PLOT_ICON_LIST, STAGE_PLOT_ICONS, rows) : false; })
      .catch(() => false)
      .finally(() => { loading = null; });
  }
  return loading;
}

// Returns a counter that bumps when the library changed, so the palette re-renders with the stored icons.
export function useStagePlotIconLibrary() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loadStagePlotIconLibrary().then((changed) => { if (changed && !cancelled) setVersion((v) => v + 1); });
    return () => { cancelled = true; };
  }, []);
  return version;
}
