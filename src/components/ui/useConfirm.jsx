import { useCallback, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

// For one-click removals that would otherwise change data immediately (most forms here autosave).
// Usage: const [askConfirm, confirmDialog] = useConfirm();
//   askConfirm({ title, description, confirmLabel, onConfirm }) ... then render {confirmDialog} once.
export default function useConfirm() {
  const [config, setConfig] = useState(null);
  const askConfirm = useCallback((next) => setConfig(next), []);
  const confirmDialog = (
    <ConfirmDialog
      open={!!config}
      onClose={() => setConfig(null)}
      onConfirm={() => { const run = config?.onConfirm; setConfig(null); run?.(); }}
      title={config?.title || 'Remove this item?'}
      description={config?.description}
      confirmLabel={config?.confirmLabel || 'Remove'}
      danger
    />
  );
  return [askConfirm, confirmDialog];
}
