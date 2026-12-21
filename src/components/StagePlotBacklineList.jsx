import { useRef, useState } from 'react';
import useConfirm from './ui/useConfirm';
import CanvasNotesPopover from './CanvasNotesPopover';
import { stagePlotNotesToPlainText } from '../lib/stagePlotNotes';
import { useToast } from './ui/Toast';
import { groupItems, groupSuggestions } from '../lib/productionGroups';

const PROVIDED_BY_OPTIONS = ['', 'band', 'venue', 'rental'];
const PROVIDED_BY_LABELS = { band: 'Band', venue: 'Venue', rental: 'Rental' };
const cellInputClass = 'w-full px-1.5 py-1 rounded border border-transparent hover:border-slate-200 focus:border-indigo-400 text-xs bg-transparent';

// Equipment the venue/production needs on hand (amps, drum kit, risers,
// monitors) — same "own panel next to the canvas, not drawn on it" reasoning
// as StagePlotChannelList's Production List, per server/src/routes/stagePlots.js's
// StagePlotBacklineItem model. Not linked to canvas icons like a channel can
// be — backline is a rider list, not a specific placed instrument.
export default function StagePlotBacklineList({ api, items, onItemsChange }) {
  const [askConfirm, confirmDialog] = useConfirm();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState(null);
  const [openItemId, setOpenItemId] = useState(null);
  const saveSequence = useRef(new Map());

  async function handleAdd() {
    const item = await api.addItem({ item: 'New Item' });
    onItemsChange([...items, item]);
  }

  async function handleFieldChange(item, patch) {
    const previous = item;
    const sequence = (saveSequence.current.get(item.id) || 0) + 1;
    saveSequence.current.set(item.id, sequence);
    onItemsChange(items.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    setBusyId(item.id);
    try {
      await api.updateItem(item.id, patch);
    } catch (err) {
      if (saveSequence.current.get(item.id) === sequence) {
        onItemsChange(items.map((current) => (current.id === item.id ? previous : current)));
        showToast(err.message || 'Could not save the backline item. Your previous value was restored.', 'error');
      }
    } finally {
      if (saveSequence.current.get(item.id) === sequence) setBusyId(null);
    }
  }

  async function handleDelete(item) {
    setBusyId(item.id);
    try {
      await api.deleteItem(item.id);
      onItemsChange(items.filter((i) => i.id !== item.id));
    } catch (err) {
      showToast(err.message || 'Could not delete the backline item', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="w-full mt-4">
      {confirmDialog}
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold text-slate-500">Backline List</div>
        <button type="button" onClick={handleAdd} data-testid="stageplot-add-backline-item-button" className="text-xs font-semibold text-indigo-600">+ Add Item</button>
      </div>
      <datalist id="stageplot-backline-group-names">{groupSuggestions(items).map((name) => <option key={name} value={name} />)}</datalist>
      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs min-w-[42rem]">
          <thead className="bg-slate-50 text-slate-400">
            <tr>
              <th className="px-2 py-1.5 text-left">Item</th>
              <th className="px-2 py-1.5 text-left w-24" title="The section this belongs to, such as Drums or Systems (PA, LED, lighting)">Group</th>
              <th className="px-2 py-1.5 text-left w-16">Qty</th>
              <th className="px-2 py-1.5 text-left w-24">Provided By</th>
              <th className="px-2 py-1.5 text-left w-64">Notes</th>
              <th className="px-2 py-1.5 text-right w-8" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-4 text-center text-slate-400">No backline items yet.</td>
              </tr>
            )}
            {groupItems(items).flatMap((group) => [...(group.name ? [{ heading: group.name, count: group.items.length }] : []), ...group.items]).map((item) => item.heading !== undefined ? (
              <tr key={`group-${item.heading}`} className="border-t border-slate-200 bg-slate-100" data-testid="stageplot-backline-group-heading">
                <td colSpan={6} className="px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">{item.heading} <span className="font-normal normal-case text-slate-400">· {item.count}</span></td>
              </tr>
            ) : (
              <tr key={item.id} data-testid="stageplot-backline-row" className={`border-t border-slate-100 ${busyId === item.id ? 'opacity-50' : ''}`}>
                <td className="px-1 py-1">
                  <input
                    value={item.item}
                    onChange={(e) => handleFieldChange(item, { item: e.target.value })}
                    data-testid="stageplot-backline-item-input"
                    className={cellInputClass}
                  />
                  <label className="mt-0.5 flex items-center gap-1 px-1.5 text-[11px] text-slate-400">
                    <input type="checkbox" checked={!!item.fragile} onChange={(e) => handleFieldChange(item, { fragile: e.target.checked })} data-testid="stageplot-backline-fragile-checkbox" />
                    <span className={item.fragile ? 'font-semibold text-red-600' : ''}>Fragile</span>
                  </label>
                </td>
                <td className="px-1 py-1">
                  <input
                    value={item.groupName || ''}
                    list="stageplot-backline-group-names"
                    placeholder="Group"
                    maxLength={40}
                    onChange={(e) => handleFieldChange(item, { groupName: e.target.value })}
                    aria-label="Group"
                    data-testid="stageplot-backline-group-input"
                    className={cellInputClass}
                  />
                </td>
                <td className="px-1 py-1">
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(e) => handleFieldChange(item, { quantity: e.target.value })}
                    data-testid="stageplot-backline-quantity-input"
                    className={cellInputClass}
                  />
                </td>
                <td className="px-1 py-1">
                  <select
                    value={item.providedBy || ''}
                    onChange={(e) => handleFieldChange(item, { providedBy: e.target.value })}
                    data-testid="stageplot-backline-providedby-select"
                    className={cellInputClass}
                  >
                    {PROVIDED_BY_OPTIONS.map((v) => <option key={v} value={v}>{v ? PROVIDED_BY_LABELS[v] : 'TBD'}</option>)}
                  </select>
                </td>
                <td className="px-1 py-1 relative">
                  <button
                    type="button"
                    onClick={() => setOpenItemId(item.id)}
                    data-testid="stageplot-backline-notes-button"
                    className={`block w-full text-left truncate px-1.5 py-1 rounded hover:bg-slate-50 ${item.notesHtml ? 'text-slate-600' : 'text-slate-300'}`}
                    title={stagePlotNotesToPlainText(item.notesHtml) || 'Add notes'}
                  >
                    {stagePlotNotesToPlainText(item.notesHtml) || 'Add notes…'}
                  </button>
                  {openItemId === item.id && (
                    <CanvasNotesPopover
                      initialHtml={item.notesHtml}
                      onCommit={(html) => handleFieldChange(item, { notesHtml: html })}
                      onClose={() => setOpenItemId(null)}
                      testIdPrefix="backline-notes-popover"
                    />
                  )}
                </td>
                <td className="px-1 py-1 text-right">
                  <button type="button" onClick={() => askConfirm({ title: 'Delete this backline item?', description: `"${item.name || 'This item'}" will be removed. This can't be undone.`, confirmLabel: 'Delete', onConfirm: () => handleDelete(item) })} data-testid="stageplot-backline-delete-button" className="text-slate-300 hover:text-red-500">×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
