import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import CanvasStage, { ICON_SIZE } from '../lib/canvasEngine/CanvasStage';
import { useUndoRedo } from '../lib/canvasEngine/history';
import { createEmptyScene, deleteElement, deleteAnnotation, deleteStroke, addLayer, updateLayer } from '../lib/canvasEngine/sceneModel';
import { scaleFromCalibration } from '../lib/canvasEngine/measurement';
import { centerElementsInArea } from '../lib/canvasEngine/stageCentering';
import { alignElementsCenter, distributeElements, centerElementsOnStage, autoAlignAll } from '../lib/canvasEngine/alignment';
import { stagePlotPaletteIcons, STAGE_PLOT_ICONS, ICON_CREDITS } from '../lib/canvasEngine/stagePlotIcons';
import { fitBoundsToViewport, sceneContentBounds } from '../lib/stagePlotCapture';
import CanvasIconPalette from './CanvasIconPalette';
import StageDefinitionPanel from './StageDefinitionPanel';
import StageSetupCard from './StageSetupCard';
import StageLayoutsModal from './StageLayoutsModal';
import StagePlotPaModal from './StagePlotPaModal';
import StagePlotLedModal from './StagePlotLedModal';
import StagePlotTrussModal from './StagePlotTrussModal';
import { normalizePa, paLabel, paLayout, paPlacement } from '../lib/stagePlotPa';
import { ledLabel, ledPlacement, ledSpec, normalizeLed } from '../lib/stagePlotLed';
import { normalizeTruss, trussLabel, trussLayout, trussPlacement } from '../lib/stagePlotTruss';
import { layoutForStage } from '../lib/stagePlotLayouts';
import { useStagePlotIconLibrary } from '../lib/stagePlotIconLibrary';
import { useToast } from './ui/Toast';
import { stagePixelGeometry, stageDefinition } from '../lib/canvasEngine/stageGeometry';
import { SYSTEM_VIEWS, hasSystemElements } from '../lib/canvasEngine/plotGroups';
import { describeMoves, resolveOverlaps } from '../lib/canvasEngine/overlap';

const AUTOSAVE_DELAY_MS = 2000;
const MIN_STAGE_WIDTH = 280;
const DEFAULT_STAGE_WIDTH = 820;
const STAGE_HEIGHT = 580;
const PHONE_STAGE_HEIGHT = 360; // leaves room for the gear list under the drawing
const SAVE_RETRY_MS = 20000;
const smallButtonClass = 'px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:border-indigo-300 disabled:opacity-40 disabled:hover:border-slate-300';
const segmentClass = 'border-r border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 last:border-r-0 hover:bg-slate-50';
const segmentOnClass = '!bg-indigo-600 !text-white';

// A labelled cluster of toolbar buttons, so the bar reads as a few clear sections instead of one long row.
function ToolGroup({ label, children }) {
  return (
    <div className="flex flex-col gap-1 max-sm:shrink-0">
      <span className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5 max-sm:flex-nowrap">{children}</div>
    </div>
  );
}

const menuItemClass = 'block w-full rounded-md px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed';

// A compact "More" dropdown for the rarer tools, so the bar shows only what most people reach for.
function ToolMenu({ label, testId, title, active, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid={testId}
        title={title}
        className={`${smallButtonClass} ${active ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : ''}`}
      >
        {label} ▾
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute left-0 top-full z-20 mt-1 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg" onClick={() => setOpen(false)}>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

const alignActionClass = 'w-full text-left px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed';

function recoveryKey(pageId) {
  return `gigworks:stage-plot-recovery:${pageId}`;
}

function initialSceneForPage(page) {
  const persisted = page.scene && Object.keys(page.scene).length > 0 ? page.scene : createEmptyScene();
  try {
    const recovered = sessionStorage.getItem(recoveryKey(page.id));
    if (!recovered) return persisted;
    // Only restore edits made on top of this same version; anything older would overwrite newer work.
    const { scene: kept, baseUpdatedAt } = JSON.parse(recovered);
    return baseUpdatedAt === page.updatedAt && kept?.elements && kept?.layers ? kept : persisted;
  } catch {
    return persisted;
  }
}

// The saved thumbnail (shown on the page tab AND embedded in the exported
// PDF) has to be the whole stage plot, not whatever's in the viewport when
// autosave happens to fire — the zoom controls make it easy to be zoomed
// in on a detail at that moment. Snapping the Konva stage back to its
// default view, capturing, then restoring is synchronous (no await between
// reset and restore), so the on-screen view never visibly jumps for the
// person still editing.
//
// The picture is cropped to the stage and whatever is placed beyond it (see lib/stagePlotCapture.js), and drawn as
// large as the canvas allows, so the stage fills the printed page and only shrinks when gear sits off the stage.
function captureCleanThumbnail(stage, scene, pixelRatio = 2) {
  const originalScale = stage.scale();
  const originalPosition = stage.position();
  const fit = fitBoundsToViewport(sceneContentBounds(scene, STAGE_PLOT_ICONS), stage.width(), stage.height());
  stage.scale({ x: fit.scale, y: fit.scale });
  stage.position({ x: fit.x, y: fit.y });
  stage.batchDraw();
  const dataUrl = stage.toDataURL({ ...fit.crop, pixelRatio });
  stage.scale(originalScale);
  stage.position(originalPosition);
  stage.batchDraw();
  return dataUrl;
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

// Owns one page's live editing session: undo/redo history, debounced
// autosave, and the toolbar/palette/canvas around it. Mounted fresh (via
// `key={page.id}` in StagePlotEditorPage) on every page switch so each
// page gets its own isolated undo/redo stack, never a shared/bleeding one.
//
// forwardRef + a `flush()` handle exist for exactly one caller: deleting
// this page. The server's orphaned-channel cleanup on page delete
// (stagePlots.js) reads the page's *saved* scene to find which elements
// lived on it — but autosave is debounced up to 2s behind the live edit,
// so deleting a page right after placing an icon on it could race a save
// that hasn't landed yet, leaving that icon's channel un-cleaned. Flushing
// on demand before the delete request closes that window.
// Fine enough to put gear where it really goes: 6 inches, or 10 cm on a metric plot.
const SNAP_STEPS = { ft: { size: 0.5, label: '6 in' }, m: { size: 0.1, label: '10 cm' }, in: { size: 6, label: '6 in' } };
const SNAP_STORAGE_KEY = 'stageplot-snap';

const StagePlotPageEditor = forwardRef(function StagePlotPageEditor({ venue, onSavePage, onKeepAsNewPage, page, onSaved, selectedElementId, onSelectElement, onElementDeleted, onElementAdded, onCreateChannels, elementNumbers, elementContent, onUpdateElementContent }, ref) {
  const { showToast } = useToast();
  useStagePlotIconLibrary(); // pulls the stored icon library into the shared registry (re-renders when it changes)
  const initialScene = initialSceneForPage(page);
  const { scene, apply, replaceCurrent, undo, redo, canUndo, canRedo } = useUndoRedo(initialScene);
  const [mode, setMode] = useState('select');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState(() => new Set());
  const [pendingIconId, setPendingIconId] = useState(null);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [alignPopoverOpen, setAlignPopoverOpen] = useState(false);
  const [centerNote, setCenterNote] = useState('');
  const [overlapNote, setOverlapNote] = useState('');
  const [cleanCapture, setCleanCapture] = useState(false);
  const [systemsView, setSystemsView] = useState('all');
  const [stageWidth, setStageWidth] = useState(DEFAULT_STAGE_WIDTH);
  // Focus mode gives the drawing the whole window. It is the same element tree with different classes, so the
  // editing session (undo history, autosave, selection) is never remounted or reset by entering or leaving it.
  const [focusMode, setFocusMode] = useState(false);
  const [gearHidden, setGearHidden] = useState(false);
  const [snapOn, setSnapOn] = useState(() => localStorage.getItem(SNAP_STORAGE_KEY) !== 'off');
  const hasSelection = !!selectedElementId || multiSelectedIds.size > 0 || !!selectedAnnotationId || !!selectedStrokeId;
  const [stagePanelOpen, setStagePanelOpen] = useState(false);
  const [layoutsOpen, setLayoutsOpen] = useState(false);
  const [paOpen, setPaOpen] = useState(false);
  const [paEditId, setPaEditId] = useState(null);
  const [ledOpen, setLedOpen] = useState(false);
  const [ledEditId, setLedEditId] = useState(null);
  const [trussOpen, setTrussOpen] = useState(false);
  const [trussEditId, setTrussEditId] = useState(null);
  const [focusCanvasHeight, setFocusCanvasHeight] = useState(STAGE_HEIGHT);
  const [fitCanvasHeight, setFitCanvasHeight] = useState(STAGE_HEIGHT);
  const focusModeRef = useRef(false);
  focusModeRef.current = focusMode;
  const stagePanelOpenRef = useRef(false);
  stagePanelOpenRef.current = stagePanelOpen;
  const stageRef = useRef(null);
  const canvasApiRef = useRef(null);
  const canvasContainerRef = useRef(null);
  const saveTimer = useRef(null);
  const dirtyRef = useRef(false);
  const persistedSceneRef = useRef(JSON.stringify(page.scene && Object.keys(page.scene).length > 0 ? page.scene : createEmptyScene()));
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;
    // The canvas takes the width of its column and the height left on screen below it (never shorter than the
    // default), so the stage is as large as the window allows.
    const resize = () => {
      const rect = container.getBoundingClientRect();
      setStageWidth(Math.max(MIN_STAGE_WIDTH, Math.floor(rect.width)));
      const shortest = window.innerWidth < 640 ? PHONE_STAGE_HEIGHT : STAGE_HEIGHT;
      if (rect.width > 0) setFitCanvasHeight(Math.min(1100, Math.max(shortest, Math.floor(window.innerHeight - (rect.top + window.scrollY) - 24))));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, []);

  useEffect(() => {
    if (!focusMode) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function measure() {
      const top = canvasContainerRef.current?.getBoundingClientRect().top ?? 160;
      setFocusCanvasHeight(Math.max(420, Math.floor(window.innerHeight - top - 24)));
    }
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      document.body.style.overflow = previousOverflow;
    };
  }, [focusMode, gearHidden]);

  // Whatever the canvas size does, keep the stage in view after the space changes.
  const lastFocusModeRef = useRef(false);
  useEffect(() => {
    // Compare with the previous value (not "first run") so React StrictMode's double mount doesn't refit the view.
    if (lastFocusModeRef.current === focusMode) return undefined;
    lastFocusModeRef.current = focusMode;
    const timer = setTimeout(() => canvasApiRef.current?.fitToStage?.(), 120);
    return () => clearTimeout(timer);
  }, [focusMode]);

  // Adds a starter arrangement (and, optionally, its input-list rows) in one undo step. The icons go onto the canvas
  // first so each new row has a real icon to point at; rows are created one at a time because the server numbers
  // them as "highest + 1" and parallel requests collide.
  async function handleApplyLayout(layout, { withChannels }) {
    const geometry = stagePixelGeometry(scene);
    const layerId = scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id;
    const { elements, channels } = layoutForStage(layout, { stage: geometry, scale: geometry.scale }, { layerId });
    apply((s) => ({ ...s, elements: [...s.elements, ...elements] }));
    setTimeout(() => canvasApiRef.current?.fitToStage?.(), 150);
    let created = 0;
    if (withChannels && onCreateChannels && channels.length) {
      try {
        created = await onCreateChannels(channels);
      } catch (err) {
        showToast(err.message || 'The layout was added, but some input list rows could not be created.', 'error');
      }
    }
    showToast(`Added the ${layout.name} layout${created ? ` and ${created} input list rows` : ''}`);
  }

  // Every picture of the plot (saved thumbnail, PNG download, kept copy) is taken from one frame drawn without selection
  // outlines, handles, guides and readouts, so what is highlighted on screen never ends up in a PDF, email or image.
  const captureClean = useCallback(async (pixelRatio = 2) => {
    if (!stageRef.current) return undefined;
    setCleanCapture(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return captureCleanThumbnail(stageRef.current, sceneRef.current, pixelRatio);
    } finally {
      setCleanCapture(false);
    }
  }, []);
  const savingRef = useRef(false);
  const persist = useCallback(async () => {
    savingRef.current = true;
    setSaveStatus('saving');
    try {
      // Render one editor-free frame before capturing. Selection outlines,
      // resize handles, smart guides, and rotation readouts are interaction
      // affordances and must never appear in emailed/PDF thumbnails.
      const thumbnailBase64 = await captureClean();
      const saved = await onSavePage(page.id, { scene: sceneRef.current, thumbnailBase64, expectedUpdatedAt: page.updatedAt });
      onSaved({ scene: saved.scene, hasThumbnail: saved.hasThumbnail, updatedAt: saved.updatedAt });
      persistedSceneRef.current = JSON.stringify(saved.scene);
      dirtyRef.current = false;
      sessionStorage.removeItem(recoveryKey(page.id));
      savingRef.current = false;
      setSaveStatus('saved');
      return saved;
    } catch (err) {
      setCleanCapture(false);
      savingRef.current = false;
      setSaveStatus(err?.status === 409 ? 'conflict' : 'failed');
      return null;
    }
  }, [onSavePage, page.id, page.updatedAt, onSaved, captureClean]);

  // persist's identity changes on every save (onSaved is a fresh closure
  // from the parent each render) — a ref lets the debounce/unmount-flush
  // effects below always call the latest persist without needing it in
  // their dep arrays. Depending on [persist] directly here previously
  // caused a runaway autosave loop: each completed save produced a new
  // persist identity, which retriggered the debounce effect (and the old
  // unmount-flush effect's cleanup), which saved again, forever — hammering
  // the API continuously instead of only after real edits.
  const persistRef = useRef(persist);
  persistRef.current = persist;

  // A failed save tries again when the connection returns, and every so often in case no event says it did.
  useEffect(() => {
    if (saveStatus !== 'failed') return undefined;
    const retry = () => persistRef.current();
    window.addEventListener('online', retry);
    const timer = setTimeout(retry, SAVE_RETRY_MS);
    return () => { window.removeEventListener('online', retry); clearTimeout(timer); };
  }, [saveStatus]);

  const [keepingCopy, setKeepingCopy] = useState(false);
  async function handleKeepAsNewPage() {
    setKeepingCopy(true);
    clearTimeout(saveTimer.current);
    const wasDirty = dirtyRef.current;
    dirtyRef.current = false; // switching pages must not try to save over the other version again
    try {
      const thumbnailBase64 = await captureClean();
      await onKeepAsNewPage(page.id, { scene: sceneRef.current, thumbnailBase64 });
    } catch (err) {
      dirtyRef.current = wasDirty;
      setKeepingCopy(false);
      showToast(err.message || 'Your version could not be saved. It is still here.', 'error');
    }
  }

  useImperativeHandle(ref, () => ({
    // A sharp, whole-plot PNG of this page for download (the autosaved thumbnail is deliberately small).
    exportPng: async () => (await captureClean(3)) || null,
    flush: () => { clearTimeout(saveTimer.current); return persistRef.current(); },
    hasUnsavedChanges: () => dirtyRef.current,
  }), [captureClean]);

  // A ref, not an effect dependency: re-running the autosave effect on each save is how it once looped.
  const updatedAtRef = useRef(page.updatedAt);
  updatedAtRef.current = page.updatedAt;

  useEffect(() => {
    if (JSON.stringify(scene) === persistedSceneRef.current && !savingRef.current) {
      // Undone back to what is saved: nothing is waiting any more.
      dirtyRef.current = false;
      try { sessionStorage.removeItem(recoveryKey(page.id)); } catch { /* storage is best-effort */ }
      setSaveStatus((status) => (status === 'conflict' ? status : 'saved'));
      return undefined;
    }
    dirtyRef.current = true;
    try { sessionStorage.setItem(recoveryKey(page.id), JSON.stringify({ scene, baseUpdatedAt: updatedAtRef.current })); } catch { /* storage is best-effort */ }
    setSaveStatus('unsaved');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persistRef.current(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(saveTimer.current);
  }, [scene, page.id]);

  // Flush on true unmount only (e.g. switching to another page) instead of
  // losing up to AUTOSAVE_DELAY_MS of edits to a debounce timer that never
  // fires. Empty deps — this must run its cleanup exactly once, on unmount,
  // not on every persist() identity change (see persistRef comment above).
  useEffect(() => () => {
    clearTimeout(saveTimer.current);
    if (dirtyRef.current) persistRef.current();
  }, []);

  // Undo/redo (history.js) only reverts the scene snapshot — it never
  // touches selection state, which lives here in the parent. Without this,
  // undoing past a delete (or redoing one) leaves a selection pointing at an
  // element/annotation/stroke that no longer exists in the scene: "+ Add
  // Channel for Selected Icon" stays enabled and would link a channel to a
  // nonexistent elementId, and the toolbar's rotate/duplicate/delete buttons
  // stay enabled against nothing.
  useEffect(() => {
    if (selectedElementId && !scene.elements.some((e) => e.id === selectedElementId)) {
      onSelectElement(null);
    }
    setMultiSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => scene.elements.some((e) => e.id === id)));
      return next.size === prev.size ? prev : next;
    });
    if (selectedAnnotationId && !scene.annotations.some((a) => a.id === selectedAnnotationId)) {
      setSelectedAnnotationId(null);
    }
    if (selectedStrokeId && !scene.strokes.some((s) => s.id === selectedStrokeId)) {
      setSelectedStrokeId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  // Wraps the raw onSelectElement prop with shift-click multi-select:
  // shift+click toggles an icon in/out of multiSelectedIds (also making it
  // the "primary" selection, so the single-node Transformer and the ⟲/⟳
  // buttons still target it); a plain click clears any multi-selection and
  // behaves exactly as before.
  //
  // The first shift-click after a plain click seeds the set with whatever
  // was already the lone selection — otherwise "click A, then shift-click
  // B, then shift-click C" would only ever bulk-act on {B, C}, silently
  // dropping A even though it's still visibly selected.
  function handleSelectElement(id, shiftKey) {
    if (shiftKey && id) {
      setMultiSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.size === 0 && selectedElementId && selectedElementId !== id) next.add(selectedElementId);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
      onSelectElement(id);
      return;
    }
    setMultiSelectedIds(new Set());
    onSelectElement(id);
  }

  function handleDeleteSelected() {
    if (multiSelectedIds.size > 0) {
      const ids = [...multiSelectedIds];
      for (const id of ids) onElementDeleted?.(id);
      apply((s) => ids.reduce((acc, id) => deleteElement(acc, id), s));
      setMultiSelectedIds(new Set());
      onSelectElement(null);
      return;
    }
    if (selectedElementId) {
      onElementDeleted?.(selectedElementId);
      apply((s) => deleteElement(s, selectedElementId));
      onSelectElement(null);
    } else if (selectedAnnotationId) {
      apply((s) => deleteAnnotation(s, selectedAnnotationId));
      setSelectedAnnotationId(null);
    } else if (selectedStrokeId) {
      apply((s) => deleteStroke(s, selectedStrokeId));
      setSelectedStrokeId(null);
    }
  }

  function rotateSelected(delta) {
    const ids = multiSelectedIds.size > 0 ? [...multiSelectedIds] : selectedElementId ? [selectedElementId] : [];
    if (!ids.length) return;
    const idSet = new Set(ids);
    apply((s) => ({
      ...s,
      elements: s.elements.map((e) => (idSet.has(e.id) ? { ...e, rotation: (e.rotation + delta + 360) % 360 } : e)),
    }));
  }

  // Same "manual cleanup" tool as the live smart-guides that snap while
  // dragging (CanvasStage.jsx) — center-to-center, not true edge alignment,
  // since every icon shares the same fixed on-screen size (see
  // alignment.js's own comment on this). Popover stays open after an
  // action so several can be chained (e.g. align center, then distribute)
  // without reopening it each time.
  function handleAlign(action) {
    const ids = multiSelectedIds.size > 0 ? [...multiSelectedIds] : selectedElementId ? [selectedElementId] : [];
    if (!ids.length) return;
    const stage = stagePixelGeometry(scene);
    const stageCenter = { x: stage.x + stage.widthPx / 2, y: stage.y + stage.depthPx / 2 };
    if (action.startsWith('center-area')) {
      const axis = action === 'center-area-x' ? 'x' : action === 'center-area-y' ? 'y' : 'both';
      const result = centerElementsInArea(scene, ids, axis);
      setCenterNote(result.area ? `Centred in ${result.area.name}` : '');
      apply((s) => ({ ...s, elements: centerElementsInArea(s, ids, axis).elements }));
      return;
    }
    apply((s) => ({
      ...s,
      elements: action === 'align-center' ? alignElementsCenter(s.elements, ids, 'x')
        : action === 'align-middle' ? alignElementsCenter(s.elements, ids, 'y')
        : action === 'distribute-horizontal' ? distributeElements(s.elements, ids, 'x')
        : action === 'distribute-vertical' ? distributeElements(s.elements, ids, 'y')
        : action === 'center-on-stage' ? centerElementsOnStage(s.elements, ids, stageCenter)
        : s.elements,
    }));
  }

  // Applies the next elements, first moving any production system (PA, LED, truss) that lands on another to the closest
  // clear space, and says what moved. One undo step.
  function applyClear(nextElements, movingIds) {
    const result = resolveOverlaps({ ...scene, elements: nextElements }, movingIds, STAGE_PLOT_ICONS);
    setOverlapNote(result.moves.length ? describeMoves(result.moves) : '');
    apply((s) => ({ ...s, elements: result.elements }));
  }

  // Adds a PA system (or updates the selected one) in a single undo step.
  function handleApplyPa(config) {
    const perFoot = scene.unit === 'm' ? 1 / 3.28084 : scene.unit === 'in' ? 12 : 1;
    if (paEditId) {
      const layout = paLayout(config);
      applyClear(scene.elements.map((element) => (element.id === paEditId ? {
        ...element, pa: config, label: paLabel(config), realWidth: Math.round(Math.max(layout.width, 1.5) * perFoot * 100) / 100, realDepth: Math.round(Math.max(layout.depth, 1.5) * perFoot * 100) / 100,
      } : element)), [paEditId]);
      return;
    }
    const layerId = scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id;
    const elements = paPlacement(config, { stage: stagePixelGeometry(scene), unit: scene.unit, layerId });
    applyClear([...scene.elements, ...elements], elements.map((e) => e.id));
    setTimeout(() => canvasApiRef.current?.fitToContent?.(), 150);
  }

  const unitFeet = () => (scene.unit === 'm' ? 1 / 3.28084 : scene.unit === 'in' ? 12 : 1);
  const roundTo = (value) => Math.round(value * 100) / 100;

  function handleApplyLed(config) {
    if (ledEditId) {
      const spec = ledSpec(config);
      // A full-width backdrop is re-fitted to the stage (position, size) each time it is edited.
      const refit = config.fit === 'stage' ? ledPlacement(config, { stage: stagePixelGeometry(scene), unit: scene.unit, layerId: undefined })[0] : null;
      applyClear(scene.elements.map((element) => (element.id === ledEditId ? { ...element, ...(refit ? { x: refit.x, y: refit.y, rotation: refit.rotation } : {}), led: refit ? refit.led : spec.cfg, label: ledLabel(refit ? refit.led : config), realWidth: roundTo((refit ? ledSpec(refit.led) : spec).widthFt * unitFeet()), realDepth: roundTo(spec.depthFt * unitFeet()) } : element)), [ledEditId]);
      return;
    }
    const layerId = scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id;
    const elements = ledPlacement(config, { stage: stagePixelGeometry(scene), unit: scene.unit, layerId });
    applyClear([...scene.elements, ...elements], elements.map((e) => e.id));
  }

  function handleApplyTruss(config) {
    if (trussEditId) {
      // A perimeter is re-fitted to the stage (size, position, facing) each time it is edited.
      const refit = config.structure === 'perimeter' ? trussPlacement(config, { stage: stagePixelGeometry(scene), unit: scene.unit })[0] : null;
      const layout = trussLayout(refit ? refit.truss : config);
      applyClear(scene.elements.map((element) => (element.id === trussEditId ? { ...element, ...(refit ? { x: refit.x, y: refit.y, rotation: refit.rotation } : {}), truss: layout.cfg, label: trussLabel(layout.cfg), realWidth: roundTo(layout.width * unitFeet()), realDepth: roundTo(layout.depth * unitFeet()) } : element)), [trussEditId]);
      return;
    }
    const layerId = scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id;
    const elements = trussPlacement(config, { stage: stagePixelGeometry(scene), unit: scene.unit, layerId });
    applyClear([...scene.elements, ...elements], elements.map((e) => e.id));
  }

  function resizeSelected(rawSize) {
    const size = Math.max(8, Math.min(600, Number(rawSize) || ICON_SIZE));
    const ids = multiSelectedIds.size > 0 ? multiSelectedIds : new Set(selectedElementId ? [selectedElementId] : []);
    if (!ids.size) return;
    apply((s) => ({
      ...s,
      elements: s.elements.map((element) => {
        if (!ids.has(element.id)) return element;
        const isLinear = !!STAGE_PLOT_ICONS[element.iconId]?.linearKind;
        if (isLinear) return { ...element, width: size, scaleX: 1, scaleY: 1 };
        if (element.realWidth) {
          const ratio = (element.realDepth || element.realWidth) / element.realWidth;
          const realWidth = Math.round((size / scene.scalePxPerUnit) * 1000) / 1000;
          return { ...element, realWidth, realDepth: Math.round(realWidth * ratio * 1000) / 1000, width: size, height: size * ratio, scaleX: 1, scaleY: 1 };
        }
        const currentWidth = Math.max(20, element.width || ICON_SIZE * (element.scaleX || 1));
        const currentHeight = Math.max(20, element.height || ICON_SIZE * (element.scaleY || 1));
        return { ...element, width: size, height: size * (currentHeight / currentWidth), scaleX: 1, scaleY: 1 };
      }),
    }));
  }

  function resetSelectedSize() {
    const ids = multiSelectedIds.size > 0 ? multiSelectedIds : new Set(selectedElementId ? [selectedElementId] : []);
    if (!ids.size) return;
    apply((s) => ({
      ...s,
      elements: s.elements.map((element) => (ids.has(element.id)
        ? { ...element, width: STAGE_PLOT_ICONS[element.iconId]?.linearKind ? 160 : ICON_SIZE, height: ICON_SIZE, scaleX: 1, scaleY: 1 }
        : element)),
    }));
  }

  function rotateSelectedTo(rawRotation) {
    const rotation = ((Number(rawRotation) || 0) % 360 + 360) % 360;
    const ids = multiSelectedIds.size > 0 ? multiSelectedIds : new Set(selectedElementId ? [selectedElementId] : []);
    if (!ids.size) return;
    apply((s) => ({ ...s, elements: s.elements.map((element) => (ids.has(element.id) ? { ...element, rotation } : element)) }));
  }

  function resizeSelectedRiser(axis, rawUnits) {
    if (!selectedElementId) return;
    const units = Math.max(0.25, Number(rawUnits) || 1);
    apply((s) => ({
      ...s,
      elements: s.elements.map((element) => (element.id === selectedElementId
        ? {
          ...element,
          [axis === 'width' ? 'realWidth' : 'realDepth']: units,
          [axis === 'width' ? 'width' : 'height']: units * s.scalePxPerUnit,
          scaleX: 1,
          scaleY: 1,
        }
        : element)),
    }));
  }

  // Clones whichever selection is active (multi, or the single selected
  // icon) with a small offset so the copies land visibly apart from their
  // originals rather than stacked exactly on top of them, then arms the new
  // copies as the selection — ready to be dragged into place immediately.
  //
  // onElementAdded calls are awaited one at a time, not fired in parallel —
  // the server assigns each new channel's number as "current max + 1" from
  // a fresh read, so overlapping requests can both read the same max and
  // then collide on the same number (a 409 the server's create route
  // doesn't even catch, so it surfaced as a raw 500). Sequential awaits
  // guarantee each request sees the previous one's channel already
  // committed.
  async function handleDuplicateSelected() {
    const ids = multiSelectedIds.size > 0 ? [...multiSelectedIds] : selectedElementId ? [selectedElementId] : [];
    if (!ids.length) return;
    const idSet = new Set(ids);
    // Clones are computed here, outside apply()'s updater, and only
    // written into the scene below — apply()'s updater must stay a pure
    // function of its input with no outside side effects, since StrictMode
    // deliberately invokes it twice in development to catch exactly this
    // (an earlier version pushed into `newElements` from inside the
    // updater, silently doubling every duplicate).
    await addCopies(sceneRef.current.elements.filter((e) => idSet.has(e.id)));
  }

  async function addCopies(originals) {
    const clones = originals.map((e, i) => ({
      ...e,
      id: `el_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}_${i}`,
      x: e.x + 24,
      y: e.y + 24,
    }));
    apply((s) => ({ ...s, elements: [...s.elements, ...clones] }));
    for (const el of clones) {
      // eslint-disable-next-line no-await-in-loop
      await onElementAdded?.(el);
    }
    setMultiSelectedIds(new Set(clones.map((e) => e.id)));
    onSelectElement(clones[clones.length - 1]?.id || null);
    return clones;
  }

  const clipboardRef = useRef([]);
  const selectedIds = () => (multiSelectedIds.size > 0 ? [...multiSelectedIds] : selectedElementId ? [selectedElementId] : []);

  // Arrows move by one snap step, or four with Shift.
  function nudgeSelected(dx, dy, big) {
    const ids = new Set(selectedIds());
    const step = (SNAP_STEPS[scene.unit] || SNAP_STEPS.ft).size * scene.scalePxPerUnit * (big ? 4 : 1);
    apply((s) => ({ ...s, elements: s.elements.map((e) => (ids.has(e.id) ? { ...e, x: e.x + dx * step, y: e.y + dy * step } : e)) }));
  }

  // The key handler is attached less often than the plot changes, so it reaches these through a ref.
  const shortcutsRef = useRef({});
  shortcutsRef.current = {
    hasSelection: selectedIds().length > 0,
    nudge: nudgeSelected,
    duplicate: handleDuplicateSelected,
    copy: () => { const ids = new Set(selectedIds()); clipboardRef.current = sceneRef.current.elements.filter((e) => ids.has(e.id)); },
    // Pasting again steps on from the last copy, so copies do not pile up in one spot.
    paste: async () => { clipboardRef.current = await addCopies(clipboardRef.current); },
    canPaste: () => clipboardRef.current.length > 0,
  };

  // Tapping a palette icon arms it for click-to-place — the touch-friendly
  // alternative to dragging, since native HTML5 drag-and-drop (the only
  // other way to place an icon) doesn't exist on touch devices at all.
  function handleIconTap(iconId) {
    setPendingIconId(iconId);
    setMode('place-icon');
  }

  // CanvasStage reports the two calibration points + the real-world
  // distance the user typed; scaleFromCalibration (measurement.js) turns
  // that into a pixels-per-unit value, same math a "click two points, tell
  // me the distance" CAD tool uses. Scene-setting change, not an
  // undo-worthy edit — same as the plain "Pixels per ft" input below.
  // The double-click popup's "Name" field (CanvasStage.jsx) writes to the
  // linked Production List channel's `source` — that's the field that
  // actually needs to survive a page reload/PDF export, so onUpdateElementContent
  // (from the parent) persists it there. But the icon's on-canvas label
  // (element.label, what's actually visible on the plot itself) was never
  // updated to match, so renaming here looked like it did nothing on the
  // canvas. Mirroring the new name onto the element's own label — an
  // ordinary undo-worthy edit, same as any other canvas change — is what
  // makes this a real rename instead of a Production-List-only edit. An
  // empty name isn't force-written as a blank label: ElementShape's own
  // `element.label || icon?.label` fallback already means clearing this
  // field naturally reverts the canvas to the icon's default label, exactly
  // as if it had never been renamed.
  function handleUpdateElementContent(elementId, { name, description }) {
    apply((s) => ({
      ...s,
      elements: s.elements.map((e) => (e.id === elementId ? { ...e, label: name } : e)),
    }));
    return onUpdateElementContent?.(elementId, { name, description });
  }

  // Never runs unless clicked — this is the whole-canvas "neaten everything
  // up" pass (see autoAlignAll's own comment for the row/cluster detection
  // it does), as opposed to the Align popover above, which only ever acts
  // on a manual selection. One undo-able history step, same as any other
  // edit, so a result the user doesn't like is a single Cmd/Ctrl+Z away,
  // and every icon it moved is still freely draggable afterward — this
  // never re-applies itself or locks anything in place.
  function handleAutoAlignAll() {
    apply((s) => ({
      ...s,
      elements: autoAlignAll(s.elements, ICON_SIZE, (e) => !!STAGE_PLOT_ICONS[e.iconId]?.linearKind),
    }));
  }

  function handleCalibrate(pointA, pointB, distance) {
    const newScale = scaleFromCalibration(pointA, pointB, distance);
    if (newScale) replaceCurrent((s) => ({ ...s, scalePxPerUnit: newScale }));
    setMode('select');
  }

  // Delete/Backspace deletes whatever's selected; Cmd/Ctrl+Z undoes;
  // Cmd/Ctrl+Shift+Z (or Cmd/Ctrl+Y) redoes; Escape backs out of
  // place-icon/calibrate mode and clears any multi-selection. Skipped
  // entirely while focus is in a text field — otherwise deleting a
  // character in the Scale input or the channel Notes textarea would also
  // delete the selected icon.
  useEffect(() => {
    function handleKeyDown(e) {
      if (isTypingTarget(e.target)) return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if (meta && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      const shortcuts = shortcutsRef.current;
      const key = e.key.toLowerCase();
      if (meta && (key === 'd' || key === 'c') && shortcuts.hasSelection && !(key === 'c' && window.getSelection()?.toString())) {
        e.preventDefault();
        if (key === 'd') shortcuts.duplicate(); else shortcuts.copy();
        return;
      }
      if (meta && key === 'v' && shortcuts.canPaste()) {
        e.preventDefault();
        shortcuts.paste();
        return;
      }
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (arrow && !meta && shortcuts.hasSelection) {
        e.preventDefault();
        shortcuts.nudge(arrow[0], arrow[1], e.shiftKey);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (multiSelectedIds.size > 0 || selectedElementId || selectedAnnotationId || selectedStrokeId) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (stagePanelOpenRef.current) { setStagePanelOpen(false); return; }
        const hadToolActive = mode !== 'select' || !!pendingIconId || multiSelectedIds.size > 0;
        setMode('select');
        setPendingIconId(null);
        setMultiSelectedIds(new Set());
        // With nothing left to cancel, Escape leaves focus mode.
        if (!hadToolActive && focusModeRef.current) setFocusMode(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedElementId, selectedAnnotationId, selectedStrokeId, multiSelectedIds, mode, pendingIconId, undo, redo]);

  // Offered on a plot's first page until the stage has been chosen (or deliberately kept) — only for a page opened empty.
  // Decided once at open, so placing the first icon doesn't make the card vanish and shove the canvas up mid-click.
  const openedEmptyRef = useRef(scene.elements.length === 0 && scene.strokes.length === 0 && scene.annotations.length === 0);
  const showSystemsToggle = hasSystemElements(scene.elements, STAGE_PLOT_ICONS);
  const showStageSetup = !scene.stage?.configured && (page.order ?? 0) === 0 && openedEmptyRef.current;

  return (
    // No flex-1/min-w-0 here on purpose: those let this shrink below the
    // palette+canvas row's own natural width, which squeezed the canvas
    // into wrapping below the (now much taller) palette instead of the
    // *intended* reflow — the Production List (StagePlotEditorPage.jsx's own
    // flex-wrap row) dropping to its own line first. Leaving this as a
    // plain block keeps its default min-width:auto, so the browser wraps
    // the Production List away before it ever squeezes this.
    <div
      className={focusMode ? 'fixed inset-0 z-[35] overflow-auto bg-white p-4' : 'w-full min-w-0'}
      data-testid="stageplot-editor-root"
      data-focus={focusMode ? 'true' : 'false'}
    >
      {showStageSetup && (
        <StageSetupCard
          scene={scene}
          venue={venue}
          onApply={(updater) => { apply(updater); setTimeout(() => canvasApiRef.current?.fitToStage?.(), 150); }}
          onSkip={() => apply((s) => ({ ...s, stage: { ...stageDefinition(s), configured: true } }))}
        />
      )}
      <div className="mb-3 flex flex-wrap items-start gap-x-4 gap-y-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1" data-testid="stageplot-toolbar">
        <ToolGroup label="Stage">
          <button
            type="button"
            onClick={() => setStagePanelOpen((open) => !open)}
            aria-expanded={stagePanelOpen}
            data-testid="stageplot-stage-button"
            title="Stage size, shape, zones and venue plan"
            className={`${smallButtonClass} font-semibold ${stagePanelOpen ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : ''}`}
          >
            Stage · {stageDefinition(scene).width}×{stageDefinition(scene).depth} {scene.unit}
          </button>
          <button type="button" onClick={() => setLayoutsOpen(true)} data-testid="stageplot-layouts-button" title="Drop a typical arrangement (rock band, jazz trio, strings…) onto the stage" className={smallButtonClass}>Layouts</button>
        </ToolGroup>

        <ToolGroup label="Add">
          <button type="button" onClick={() => { setPaEditId(null); setPaOpen(true); }} data-testid="stageplot-pa-button" title="Add a ground stack or flown PA system, with the boxes and subs you choose" className={smallButtonClass}>+ PA system</button>
          <button type="button" onClick={() => { setLedEditId(null); setLedOpen(true); }} data-testid="stageplot-led-button" title="Add an LED video wall: panels, pitch, size, mounting, resolution and power" className={smallButtonClass}>+ LED screen</button>
          <button type="button" onClick={() => { setTrussEditId(null); setTrussOpen(true); }} data-testid="stageplot-truss-button" title="Add a truss structure: span, goalpost, roof, frame, ladder or ring" className={smallButtonClass}>+ Truss</button>
        </ToolGroup>

        <ToolGroup label="Tool">
          <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Drawing tool">
          <button type="button" onClick={() => setMode('select')} aria-pressed={mode === 'select'} className={`${segmentClass} ${mode === 'select' ? segmentOnClass : ''}`}>Select</button>
          <button type="button" onClick={() => setMode('draw')} aria-pressed={mode === 'draw'} className={`${segmentClass} ${mode === 'draw' ? segmentOnClass : ''}`}>Draw</button>
          <ToolMenu label={['arrow', 'note', 'text', 'calibrate'].includes(mode) ? ({ arrow: 'Arrow', note: 'Note', text: 'Text', calibrate: 'Set scale' })[mode] : 'More'} active={['arrow', 'note', 'text', 'calibrate'].includes(mode)} testId="stageplot-tools-more-button">
          <button type="button" onClick={() => setMode('arrow')} data-testid="stageplot-arrow-button" title="Draw an arrow" aria-pressed={mode === 'arrow'} className={`${menuItemClass} ${mode === 'arrow' ? 'bg-indigo-50 font-semibold text-indigo-700' : ''}`}>Arrow</button>
          <button type="button" onClick={() => setMode('note')} data-testid="stageplot-note-button" title="Add a note" aria-pressed={mode === 'note'} className={`${menuItemClass} ${mode === 'note' ? 'bg-indigo-50 font-semibold text-indigo-700' : ''}`}>Add Note</button>
          <button type="button" onClick={() => setMode('text')} data-testid="stageplot-text-button" title="Add a line of text" aria-pressed={mode === 'text'} className={`${menuItemClass} ${mode === 'text' ? 'bg-indigo-50 font-semibold text-indigo-700' : ''}`}>Add Text</button>
          <button type="button" onClick={() => setMode('calibrate')} data-testid="stageplot-calibrate-button" title="Click two points a known distance apart to set the scale" aria-pressed={mode === 'calibrate'} className={`${menuItemClass} ${mode === 'calibrate' ? 'bg-indigo-50 font-semibold text-indigo-700' : ''}`}>Set Scale</button>
          </ToolMenu>
          </div>
        </ToolGroup>

        {showSystemsToggle && (
          <ToolGroup label="Show on plot">
            <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="What to show on the plot" data-testid="stageplot-systems-view">
              {SYSTEM_VIEWS.map((item) => (
                <button key={item.id} type="button" onClick={() => setSystemsView(item.id)} title={item.title} aria-pressed={systemsView === item.id} data-testid={`stageplot-view-${item.id}`} className={`${segmentClass} ${systemsView === item.id ? segmentOnClass : ''}`}>{item.label}</button>
              ))}
            </div>
          </ToolGroup>
        )}

        {hasSelection && (
        <ToolGroup label="Selected icon">
          <button type="button" onClick={() => rotateSelected(-15)} disabled={!selectedElementId && multiSelectedIds.size === 0} data-testid="stageplot-rotate-left-button" className={smallButtonClass} title="Rotate left 15°">⟲</button>
          <button type="button" onClick={() => rotateSelected(15)} disabled={!selectedElementId && multiSelectedIds.size === 0} data-testid="stageplot-rotate-right-button" className={smallButtonClass} title="Rotate right 15°">⟳</button>
          <button type="button" onClick={handleDuplicateSelected} disabled={!selectedElementId && multiSelectedIds.size === 0} data-testid="stageplot-duplicate-button" className={smallButtonClass} title="Duplicate selected (Cmd/Ctrl+Z to undo)">Duplicate</button>
        <div className="relative">
          <button
            type="button"
            onClick={() => { setCenterNote(''); setAlignPopoverOpen((v) => !v); }}
            disabled={!selectedElementId && multiSelectedIds.size === 0}
            data-testid="stageplot-align-button"
            className={smallButtonClass}
            title="Align, distribute, or center the selected icon(s)"
          >
            Align
          </button>
          {alignPopoverOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setAlignPopoverOpen(false)} />
              <div className="absolute left-0 top-full mt-1 w-56 bg-white rounded-lg border border-slate-200 shadow-lg z-20 p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleAlign('align-center')}
                  disabled={multiSelectedIds.size < 2}
                  data-testid="stageplot-align-center-button"
                  className={alignActionClass}
                  title="Line up on the same vertical axis"
                >
                  Align Center
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('align-middle')}
                  disabled={multiSelectedIds.size < 2}
                  data-testid="stageplot-align-middle-button"
                  className={alignActionClass}
                  title="Line up on the same horizontal axis"
                >
                  Align Middle
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('distribute-horizontal')}
                  disabled={multiSelectedIds.size < 3}
                  data-testid="stageplot-distribute-horizontal-button"
                  className={alignActionClass}
                  title="Space evenly left to right (3+ icons)"
                >
                  Distribute Horizontally
                </button>
                <button
                  type="button"
                  onClick={() => handleAlign('distribute-vertical')}
                  disabled={multiSelectedIds.size < 3}
                  data-testid="stageplot-distribute-vertical-button"
                  className={alignActionClass}
                  title="Space evenly top to bottom (3+ icons)"
                >
                  Distribute Vertically
                </button>
                <div className="h-px bg-slate-100 my-1" />
                <button
                  type="button"
                  onClick={() => handleAlign('center-on-stage')}
                  data-testid="stageplot-center-on-stage-button"
                  className={alignActionClass}
                  title="Move the selection to the center of the stage"
                >
                  Center on Stage
                </button>
                <div className="h-px bg-slate-100 my-1" />
                <button type="button" onClick={() => handleAlign('center-area')} data-testid="stageplot-center-area-button" className={alignActionClass} title="Move the selection to the middle of the riser, level or zone it is in, or the stage if it is not in one">
                  Center in Riser / Stage
                </button>
                <div className="flex gap-1">
                  <button type="button" onClick={() => handleAlign('center-area-x')} data-testid="stageplot-center-area-x-button" className={`${alignActionClass} text-xs`} title="Center left to right only">Across only</button>
                  <button type="button" onClick={() => handleAlign('center-area-y')} data-testid="stageplot-center-area-y-button" className={`${alignActionClass} text-xs`} title="Center front to back only">Depth only</button>
                </div>
                {centerNote && <div className="px-3 pb-1 text-[11px] text-indigo-600" data-testid="stageplot-center-note">{centerNote}</div>}
              </div>
            </>
          )}
        </div>
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={multiSelectedIds.size === 0 && !selectedElementId && !selectedAnnotationId && !selectedStrokeId}
            data-testid="stageplot-delete-selected-button"
            className={`${smallButtonClass} border-red-300 text-red-600`}
          >
            Delete{multiSelectedIds.size > 1 ? ` (${multiSelectedIds.size})` : ''}
          </button>
        </ToolGroup>
        )}

        <ToolGroup label="View">
          <button type="button" onClick={undo} disabled={!canUndo} data-testid="stageplot-undo-button" className={smallButtonClass}>Undo</button>
          <button type="button" onClick={redo} disabled={!canRedo} data-testid="stageplot-redo-button" className={smallButtonClass}>Redo</button>
          <button type="button" onClick={() => canvasApiRef.current?.fitToStage()} data-testid="stageplot-fit-stage-button" title="Fit the defined stage in view" className={smallButtonClass}>Fit Stage</button>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(SNAP_STORAGE_KEY, snapOn ? 'off' : 'on');
              setSnapOn(!snapOn);
            }}
            aria-pressed={snapOn}
            data-testid="stageplot-snap-button"
            title={snapOn ? 'Icons snap to a fine grid. Click to place them freely.' : 'Icons are placed freely. Click to snap to a fine grid.'}
            className={`${smallButtonClass} ${snapOn ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : ''}`}
          >
            {snapOn ? `Snap: ${(SNAP_STEPS[scene.unit] || SNAP_STEPS.ft).label}` : 'Snap: off'}
          </button>
          <ToolMenu label="Tidy" testId="stageplot-tidy-more-button" title="Center everything in view, or line icons up automatically">
            <button type="button" onClick={() => canvasApiRef.current?.fitToContent()} data-testid="stageplot-center-all-button" title="Zoom and pan to fit everything on the page in view" className={menuItemClass}>Center All</button>
            <button type="button" onClick={handleAutoAlignAll} disabled={scene.elements.length < 2} data-testid="stageplot-auto-align-all-button" title="Line up icons that are already roughly in a row and space them evenly — undo (Cmd/Ctrl+Z) if you don't like the result" className={menuItemClass}>Tidy up</button>
          </ToolMenu>
          <button
            type="button"
            onClick={() => setFocusMode((on) => !on)}
            aria-pressed={focusMode}
            data-testid="stageplot-focus-button"
            title={focusMode ? 'Back to the normal layout (Esc)' : 'Give the drawing the whole window'}
            className={`${smallButtonClass} ${focusMode ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : ''}`}
          >
            {focusMode ? 'Exit full screen' : 'Full screen'}
          </button>
          {focusMode && (
            <button type="button" onClick={() => setGearHidden((hidden) => !hidden)} data-testid="stageplot-gear-toggle-button" className={smallButtonClass}>
              {gearHidden ? 'Show gear panel' : 'Hide gear panel'}
            </button>
          )}
        </ToolGroup>
        <span data-testid="stageplot-save-status" className="ml-auto self-center text-xs text-slate-400">
          {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'unsaved' ? 'Unsaved changes…' : saveStatus === 'failed' ? (
            <button type="button" className="font-semibold text-amber-600 underline" onClick={() => persistRef.current()}>Couldn't save — retry</button>
          ) : saveStatus === 'conflict' ? (
            <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <span className="font-semibold text-red-600">Updated elsewhere.</span>
              <button type="button" disabled={keepingCopy} data-testid="stageplot-keep-copy-button" className="font-semibold text-indigo-700 underline disabled:opacity-50" onClick={handleKeepAsNewPage}>{keepingCopy ? 'Saving…' : 'Keep mine as a new page'}</button>
              <button type="button" className="font-semibold text-red-600 underline" onClick={() => { if (window.confirm('Someone else saved this page. Reloading shows their version and discards your unsaved changes here.')) window.location.reload(); }}>Discard mine and reload</button>
            </span>
          ) : 'Saved'}
        </span>
      </div>

      {overlapNote && (
        <div role="status" data-testid="stageplot-overlap-note" className="mb-2 flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          <span>{overlapNote}.</span>
          <button type="button" onClick={() => setOverlapNote('')} className="shrink-0 font-semibold underline">Dismiss</button>
        </div>
      )}

      <StagePlotPaModal
        open={paOpen}
        onClose={() => setPaOpen(false)}
        onApply={handleApplyPa}
        editing={!!paEditId}
        initial={paEditId ? normalizePa(scene.elements.find((e) => e.id === paEditId)?.pa, scene.elements.find((e) => e.id === paEditId)?.iconId) : null}
        hasSystem={scene.elements.some((e) => e.iconId === 'pa-ground-stack' || e.iconId === 'pa-flown-array')}
      />

      <StagePlotLedModal
        open={ledOpen}
        onClose={() => setLedOpen(false)}
        onApply={handleApplyLed}
        editing={!!ledEditId}
        initial={ledEditId ? normalizeLed(scene.elements.find((e) => e.id === ledEditId)?.led) : { fit: 'stage', mount: 'ground', bottom: 0, rows: 5 }}
        stageAlongFt={(() => { const st = stageDefinition(scene); const along = st.audienceEdge === 'left' || st.audienceEdge === 'right' ? st.depth : st.width; return Math.round((along / unitFeet()) * 100) / 100; })()}
      />
      <StagePlotTrussModal
        open={trussOpen}
        onClose={() => setTrussOpen(false)}
        onApply={handleApplyTruss}
        editing={!!trussEditId}
        initial={trussEditId ? normalizeTruss(scene.elements.find((e) => e.id === trussEditId)?.truss) : null}
        stageFit={(() => { const st = stageDefinition(scene); const side = st.audienceEdge === 'left' || st.audienceEdge === 'right'; return { A: Math.round(((side ? st.depth : st.width) / unitFeet()) * 100) / 100, B: Math.round(((side ? st.width : st.depth) / unitFeet()) * 100) / 100, shape: st.shape }; })()}
      />

      <StageLayoutsModal
        open={layoutsOpen}
        onClose={() => setLayoutsOpen(false)}
        onApply={handleApplyLayout}
        canCreateChannels={!!onCreateChannels}
        hasContent={scene.elements.length > 0}
      />

      {stagePanelOpen && (
        <aside
          role="dialog"
          aria-label="Stage setup"
          data-testid="stageplot-stage-panel"
          className="fixed right-4 top-24 z-[38] max-h-[75vh] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">Stage setup</h3>
            <button type="button" onClick={() => setStagePanelOpen(false)} data-testid="stageplot-stage-panel-close-button" aria-label="Close stage setup" className="rounded p-1 text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <StageDefinitionPanel scene={scene} onChange={apply} venue={venue} />
        </aside>
      )}

      <div className="flex gap-4 w-full min-w-0 max-sm:flex-col-reverse">
        <div className={`w-44 shrink-0 space-y-4 max-sm:w-full max-sm:max-h-56 max-sm:overflow-y-auto ${focusMode && gearHidden ? 'hidden' : ''}`}>
          <CanvasIconPalette
            icons={stagePlotPaletteIcons()}
            title="Gear"
            testIdPrefix="stageplot-icon"
            onIconTap={handleIconTap}
            activeIconId={mode === 'place-icon' ? pendingIconId : null}
            creditNote={ICON_CREDITS}
          />

          <div>
            <div className="text-xs font-semibold text-slate-500 mb-2">Scale</div>
            <label className="block text-[11px] text-slate-400 mb-1">Pixels per {scene.unit}</label>
            <input
              type="number"
              value={scene.scalePxPerUnit}
              onChange={(e) => replaceCurrent((s) => ({ ...s, scalePxPerUnit: Number(e.target.value) || 1 }))}
              className="w-full px-2 py-1 rounded border border-slate-300 text-sm"
            />
            <p className="text-[11px] text-slate-400 mt-1">Or use "Set Scale" above to calibrate from two points.</p>
          </div>

          {(selectedElementId || multiSelectedIds.size > 0) && (
            <div data-testid="stageplot-size-inspector">
              <div className="text-xs font-semibold text-slate-500 mb-2">
                {multiSelectedIds.size > 1 ? `${multiSelectedIds.size} icons selected` : 'Selected icon'}
              </div>
              {multiSelectedIds.size <= 1 && /^pa-(ground-stack|flown-array)$/.test(scene.elements.find((e) => e.id === selectedElementId)?.iconId || '') && (
                <button type="button" onClick={() => { setPaEditId(selectedElementId); setPaOpen(true); }} data-testid="stageplot-pa-edit-button" className="mb-2 w-full rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
                  Edit PA system…
                </button>
              )}
              {multiSelectedIds.size <= 1 && scene.elements.find((e) => e.id === selectedElementId)?.iconId === 'led-wall' && (
                <button type="button" onClick={() => { setLedEditId(selectedElementId); setLedOpen(true); }} data-testid="stageplot-led-edit-button" className="mb-2 w-full rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
                  Edit LED screen…
                </button>
              )}
              {multiSelectedIds.size <= 1 && scene.elements.find((e) => e.id === selectedElementId)?.iconId === 'truss-structure' && (
                <button type="button" onClick={() => { setTrussEditId(selectedElementId); setTrussOpen(true); }} data-testid="stageplot-truss-edit-button" className="mb-2 w-full rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
                  Edit truss…
                </button>
              )}
              <label className="block text-[11px] text-slate-400 mb-1">
                {selectedElementId && STAGE_PLOT_ICONS[scene.elements.find((e) => e.id === selectedElementId)?.iconId]?.linearKind ? 'Length' : 'Size'} (px)
              </label>
              <input
                type="number"
                min="8"
                max="600"
                value={Math.round((scene.elements.find((e) => e.id === selectedElementId)?.realWidth ? scene.elements.find((e) => e.id === selectedElementId).realWidth * scene.scalePxPerUnit : 0) || scene.elements.find((e) => e.id === selectedElementId)?.width || ICON_SIZE * (scene.elements.find((e) => e.id === selectedElementId)?.scaleX || 1))}
                onChange={(e) => resizeSelected(e.target.value)}
                data-testid="stageplot-selected-size-input"
                className="w-full px-2 py-1 rounded border border-slate-300 text-sm"
              />
              {scene.elements.find((e) => e.id === selectedElementId)?.iconId === 'riser' && (
                <div className="grid grid-cols-2 gap-1.5 mt-2">
                  <label className="text-[11px] text-slate-400">Riser width ({scene.unit})
                    <input type="number" min="0.25" step="0.25" value={scene.elements.find((e) => e.id === selectedElementId)?.realWidth || Math.round(((scene.elements.find((e) => e.id === selectedElementId)?.width || ICON_SIZE) / scene.scalePxPerUnit) * 100) / 100} onChange={(e) => resizeSelectedRiser('width', e.target.value)} className="w-full px-2 py-1 rounded border border-slate-300 text-sm" data-testid="stageplot-riser-width-input" />
                  </label>
                  <label className="text-[11px] text-slate-400">Riser depth ({scene.unit})
                    <input type="number" min="0.25" step="0.25" value={scene.elements.find((e) => e.id === selectedElementId)?.realDepth || Math.round(((scene.elements.find((e) => e.id === selectedElementId)?.height || ICON_SIZE) / scene.scalePxPerUnit) * 100) / 100} onChange={(e) => resizeSelectedRiser('depth', e.target.value)} className="w-full px-2 py-1 rounded border border-slate-300 text-sm" data-testid="stageplot-riser-depth-input" />
                  </label>
                </div>
              )}
              <button type="button" onClick={resetSelectedSize} data-testid="stageplot-reset-size-button" className="mt-1.5 text-xs font-semibold text-indigo-600">
                Reset size
              </button>
              <label className="block text-[11px] text-slate-400 mt-2 mb-1">Equipment heading</label>
              <div className="grid grid-cols-4 gap-1 mb-1" aria-label="Equipment heading direction">
                {[['↓', 0, 'Face bottom'], ['←', 90, 'Face left'], ['↑', 180, 'Face top'], ['→', 270, 'Face right']].map(([arrow, angle, title]) => (
                  <button key={angle} type="button" title={title} aria-label={title} aria-pressed={((Math.round(scene.elements.find((e) => e.id === selectedElementId)?.rotation || 0) % 360) + 360) % 360 === angle} onClick={() => rotateSelectedTo(angle)} className="rounded border border-slate-300 py-1 text-sm aria-pressed:bg-indigo-100 aria-pressed:border-indigo-500">{arrow}</button>
                ))}
              </div>
              <label className="block text-[11px] text-slate-400 mb-1">Rotation (degrees)</label>
              <input
                type="number"
                min="0"
                max="359"
                value={Math.round(scene.elements.find((e) => e.id === selectedElementId)?.rotation || 0)}
                onChange={(e) => rotateSelectedTo(e.target.value)}
                data-testid="stageplot-selected-rotation-input"
                className="w-full px-2 py-1 rounded border border-slate-300 text-sm"
              />
              {multiSelectedIds.size > 1 && <p className="text-[11px] text-slate-400 mt-1">Applies the heading to every selected icon.</p>}
            </div>
          )}

          <div>
            <div className="text-xs font-semibold text-slate-500 mb-2">Layers</div>
            <div className="space-y-1">
              {scene.layers.map((layer) => (
                <label key={layer.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={layer.visible} onChange={(e) => apply((s) => updateLayer(s, layer.id, { visible: e.target.checked }))} />
                  {layer.name}
                </label>
              ))}
            </div>
            <button type="button" onClick={() => apply((s) => addLayer(s))} className="mt-2 text-xs font-semibold text-indigo-600">+ Add layer</button>
          </div>
        </div>

        <div ref={canvasContainerRef} className="flex-1 min-w-0 overflow-x-auto max-w-full">
          <CanvasStage
            ref={canvasApiRef}
            scene={scene}
            onMutate={apply}
            onAdjust={replaceCurrent}
            mode={mode}
            selectedElementId={selectedElementId}
            onSelectElement={handleSelectElement}
            multiSelectedIds={multiSelectedIds}
            selectedAnnotationId={selectedAnnotationId}
            onSelectAnnotation={setSelectedAnnotationId}
            selectedStrokeId={selectedStrokeId}
            onSelectStroke={setSelectedStrokeId}
            stageRef={stageRef}
            width={stageWidth}
            height={focusMode ? focusCanvasHeight : fitCanvasHeight}
            showGrid={false}
            snapEnabled={snapOn}
            snapSpacing={(SNAP_STEPS[scene.unit] || SNAP_STEPS.ft).size}
            iconRegistry={STAGE_PLOT_ICONS}
            planSymbols
            elementNumbers={elementNumbers}
            elementContent={elementContent}
            onUpdateElementContent={handleUpdateElementContent}
            addToListLabel="+ Add to Production List"
            onElementAdded={onElementAdded}
            pendingIconId={pendingIconId}
            onCalibrate={handleCalibrate}
            cleanRender={cleanCapture}
            systemsViewMode={systemsView}
            onOverlapMoves={(moves) => setOverlapNote(describeMoves(moves))}
          />
        </div>
      </div>
    </div>
  );
});

export default StagePlotPageEditor;
