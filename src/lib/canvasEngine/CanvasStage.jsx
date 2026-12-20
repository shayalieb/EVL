import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Stage, Layer, Rect, Text, Line, Arrow, Group, Image as KonvaImage, Transformer, Circle, Shape } from 'react-konva';
import { gridLinePositions, snapPointToGrid } from './measurement';
import { computeDragSnap, SNAP_THRESHOLD_PX } from './alignment';
import { useSvgImage, useCanvasImage, preloadIconRegistry } from './useSvgImage';
import { stagePlotNotesToPlainText } from '../stagePlotNotes';
import { stagePlotPlanIcon } from '../stagePlotPlanIcon';
import { defaultRealSize } from './iconSizes';
import { isSystemElement } from './plotGroups';
import { resolveOverlaps } from './overlap';
import { isPlanStructure, ledPlan, pxPerFoot, trussPlan } from '../stagePlotStructurePlan';
import { stagePixelGeometry, stageOutlinePoints, thrustRectPx } from './stageGeometry';
import { zoneLocalOutline, zoneCentre } from './zoneShapes';
import { seatingLayout, sectionCapacity } from './seating';

// Exported for alignment.js's autoAlignAll — its row/cluster-gap thresholds
// scale off this same fixed icon footprint, so it reads sensibly against
// whatever size icons this canvas actually draws.
export const ICON_SIZE = 56;
// Cable ramp / drape / truss runs are commonly 20-50+ ft on a real stage
// plot — nothing like this engine's other icons, which are always drawn at
// one fixed size. Stretching a *raster* icon that long would smear its
// linework instead of just getting longer, so these three ("linearKind" in
// stagePlotIcons.js) are drawn procedurally from the element's own `width`
// instead — see LinearIconGraphic below.
const LINEAR_HEIGHT = 18;
const LINEAR_DEFAULT_WIDTH = 160;
const LINEAR_MIN_WIDTH = 40;
const LINEAR_STROKE = '#475569'; // matches CATEGORY_COLORS' neutral Staging/Utility slate
const LINEAR_FILL = '#cbd5e1';
const NOTE_WIDTH = 140;
const NOTE_HEIGHT = 60;
const TEXT_LABEL_WIDTH = 160;
const TEXT_LABEL_HEIGHT = 32;
// Every 15° — matches the toolbar's ⟲/⟳ step buttons (StagePlotPageEditor.jsx),
// so the drag-handle and the buttons land on the same angles.
const ROTATION_SNAPS = Array.from({ length: 24 }, (_, i) => i * 15);
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
// Comfortably beyond any realistic pan/zoom so a guide line never visibly
// runs out mid-canvas — Konva clips to the viewport anyway, so drawing this
// long costs nothing.
const GUIDE_LINE_EXTENT = 4000;

// Rotates an (x,y) offset by `deg` degrees around the origin — used to keep
// a rotated icon's label/number badge at a fixed position and orientation
// relative to the icon regardless of how the icon itself is rotated (see
// ElementShape's counter-rotated inner Groups below).
function rotateOffset(x, y, deg) {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

// Draws a cable ramp / drape / truss run at whatever length it's currently
// stretched to, regenerating the repeating tick/fold/cross-brace pattern to
// fit rather than scaling a fixed drawing — so a 6ft run and a 40ft run both
// look like correctly-proportioned real objects instead of one being a
// stretched-thin or squashed-fat version of the other. Drawn centered on
// the parent Group's own origin (matching ElementShape's icon convention)
// so rotation and the label/number anchors need no special-casing for it.
function LinearIconGraphic({ linearKind, width, isSelected }) {
  const w = Math.max(LINEAR_MIN_WIDTH, width);
  const h = LINEAR_HEIGHT;
  const strokeProps = { stroke: LINEAR_STROKE, strokeWidth: 2.5 };
  const shadowProps = isSelected ? { shadowColor: '#4f46e5', shadowBlur: 8, shadowOpacity: 0.6 } : {};

  if (linearKind === 'cable-ramp') {
    const spacing = 14;
    const inset = 8;
    const tickCount = Math.max(2, Math.floor((w - inset * 2) / spacing));
    const ticks = [];
    for (let i = 0; i <= tickCount; i++) {
      const tx = -w / 2 + inset + i * spacing;
      ticks.push(<Line key={i} points={[tx, -h / 2, tx + 6, h / 2]} {...strokeProps} />);
    }
    return (
      <>
        <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={3} fill={LINEAR_FILL} {...strokeProps} {...shadowProps} />
        {ticks}
      </>
    );
  }

  if (linearKind === 'truss') {
    const segment = 16;
    const segments = Math.max(2, Math.round(w / segment));
    const zigzag = [];
    for (let i = 0; i <= segments; i++) {
      const x = -w / 2 + i * (w / segments);
      zigzag.push(x, i % 2 === 0 ? -h / 2 : h / 2);
    }
    return (
      <>
        <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={1} fill={LINEAR_FILL} {...strokeProps} {...shadowProps} />
        <Line points={zigzag} stroke={LINEAR_STROKE} strokeWidth={1.5} />
      </>
    );
  }

  // drape
  const spacing = 12;
  const inset = 10;
  const foldCount = Math.max(1, Math.floor((w - inset * 2) / spacing));
  const folds = [];
  for (let i = 0; i <= foldCount; i++) {
    const fx = -w / 2 + inset + i * spacing;
    folds.push(
      <Line
        key={i}
        points={[fx, -h / 2, fx + 2, -h / 6, fx - 2, h / 6, fx, h / 2]}
        stroke={LINEAR_STROKE}
        strokeWidth={1.2}
        tension={0.5}
        lineCap="round"
      />
    );
  }
  return (
    <>
      <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={1} fill={LINEAR_FILL} dash={[3, 3]} {...strokeProps} {...shadowProps} />
      {folds}
    </>
  );
}

// Renders a placed element as its real hand-authored icon (see
// iconRegistry.js/stagePlotIcons.js/floorPlanIcons.js) when the scene's
// `iconRegistry` prop has an entry for it — falling back to a plain
// labeled box for anything unregistered (e.g. the internal canvas-engine
// demo page's placeholder icon set), so this component works whether or
// not a real icon set is wired up.
// An LED wall or truss structure in plan view: line work only, so a big perimeter truss or a backdrop never hides the
// gear on the stage; it is selected by clicking its lines.
function StructurePlan({ element, ppf, isSelected }) {
  const glow = isSelected ? { shadowColor: '#4f46e5', shadowBlur: 8, shadowOpacity: 0.7 } : {};
  if (element.iconId === 'led-wall') {
    const plan = ledPlan(element.led, ppf);
    if (plan.kind === 'arc') {
      const flat = plan.points.flat();
      return (
        <>
          <Line points={flat} stroke="#1e293b" strokeWidth={plan.thick} lineCap="butt" lineJoin="round" hitStrokeWidth={Math.max(plan.thick, 12)} {...glow} />
          <Line points={flat} stroke="#c084fc" strokeWidth={2} listening={false} />
        </>
      );
    }
    return (
      <>
        <Rect x={-plan.width / 2} y={-plan.thick / 2} width={plan.width} height={plan.thick} fill="#1e293b" stroke="#4f46e5" strokeWidth={1} hitStrokeWidth={8} {...glow} />
        <Line points={[-plan.width / 2, plan.thick / 2, plan.width / 2, plan.thick / 2]} stroke="#c084fc" strokeWidth={2} listening={false} />
        {plan.width / plan.cols >= 4 && plan.ticks.map((x) => <Line key={x} points={[x, -plan.thick / 2 - 4, x, -plan.thick / 2]} stroke="#64748b" strokeWidth={1} listening={false} />)}
      </>
    );
  }
  const plan = trussPlan(element.truss, ppf);
  return (
    <>
      {plan.lines.map((l, i) => (
        <Line key={`l${i}`} points={[l.x1, l.y1, l.x2, l.y2]} stroke="#6366f1" opacity={l.rung ? 0.25 : 0.4} strokeWidth={l.rung ? Math.max(2, plan.width * 0.6) : plan.width} lineCap="round" hitStrokeWidth={Math.max(plan.width, 12)} {...glow} />
      ))}
      {plan.lines.map((l, i) => <Line key={`c${i}`} points={[l.x1, l.y1, l.x2, l.y2]} stroke="#312e81" strokeWidth={1} dash={[4, 3]} listening={false} />)}
      {plan.joints.map((j, i) => (j.kind === 'splice' ? <Rect key={`j${i}`} x={j.x - 1.5} y={j.y - 1.5} width={3} height={3} fill="#ffffff" stroke="#312e81" strokeWidth={0.75} listening={false} /> : <Rect key={`j${i}`} x={j.x - 3} y={j.y - 3} width={6} height={6} fill="#312e81" stroke="#ffffff" strokeWidth={1} listening={false} />))}
      {plan.towers.map((t, i) => <Rect key={`t${i}`} x={t.x - 4} y={t.y - 4} width={8} height={8} fill="#475569" stroke="#fff" strokeWidth={1} listening={false} />)}
      {plan.hoists.map((h, i) => <Circle key={`h${i}`} x={h.x} y={h.y} radius={3.5} fill="#dc2626" stroke="#fff" strokeWidth={1} listening={false} />)}
      {plan.hangs.map((h, i) => <Circle key={`g${i}`} x={h.x} y={h.y} radius={2} fill="#f59e0b" stroke="#92400e" strokeWidth={0.5} listening={false} />)}
    </>
  );
}

function ElementShape({ element, icon, number, isSelected, isMultiSelected, onSelect, onEdit, onDragStart, onDragEnd, dragBoundFunc, shapeRef, unitScale, ppf, planSymbols = false, faded = false }) {
  const isLinear = !!icon?.linearKind;
  // Older scenes stored size as Group scale factors. New edits store actual
  // dimensions so an icon is rendered at its final resolution instead of
  // stretching a fixed 56px bitmap (which made SVG strokes look heavier).
  const renderedWidth = isLinear ? null : Math.max(element.realWidth ? 8 : 20, element.realWidth ? element.realWidth * unitScale : element.width || ICON_SIZE * (element.scaleX || 1));
  const renderedHeight = isLinear ? null : Math.max(element.realDepth ? 8 : 20, element.realDepth ? element.realDepth * unitScale : element.height || ICON_SIZE * (element.scaleY || 1));
  const image = useSvgImage(planSymbols ? stagePlotPlanIcon(icon, element.iconId) : icon?.svg, renderedWidth, renderedHeight);
  // Icon, label, and number badge all live inside one draggable/transformable
  // Group instead of as separate top-level siblings — Konva moves/transforms
  // a Group's whole subtree as one unit natively, which is what keeps the
  // label glued to the icon during a live drag (previously the icon alone
  // was draggable and dragged via Konva's internal pointer transaction,
  // bypassing React — the label, bound to element.x/y as a React prop,
  // stayed frozen at the old position until onDragEnd finally re-rendered
  // it). Children are positioned relative to the Group's own (0,0) origin.
  const baseLabel = element.label || icon?.label || element.iconId || '';
  const labelText = element.seats ? `${baseLabel} (${element.seats})` : baseLabel;
  const linearWidth = isLinear ? Math.max(LINEAR_MIN_WIDTH, element.width || LINEAR_DEFAULT_WIDTH) : null;
  // An LED wall is a thin bar: its name goes just above it, clear of the stage-edge labels beneath it.
  const labelY = linearWidth != null ? LINEAR_HEIGHT / 2 + 10 : isPlanStructure(element) && element.iconId === 'led-wall' ? -22 : icon ? renderedHeight / 2 + 12 : 24;
  // The label and number badge live inside the same rotatable/scalable Group
  // as the icon (see the file-level comment below) so they track drags
  // correctly, but readers shouldn't have to tilt their head to read a
  // rotated icon's name, or squint at a squashed/stretched one on an icon
  // that's been resized non-uniformly — counter-rotating and counter-scaling
  // these two inner Groups cancels the parent's spin and stretch, and
  // rotating their *offset* by the same amount keeps them anchored at the
  // same fixed spot next to the icon (below, and top-right) instead of
  // orbiting around it as it turns. boundBoxFunc below never lets scaleX/
  // scaleY reach 0, so this inverse is always finite.
  const counterRotation = -element.rotation;
  const counterScaleX = isLinear ? 1 / (element.scaleX || 1) : 1;
  const counterScaleY = isLinear ? 1 / (element.scaleY || 1) : 1;
  const labelX = isPlanStructure(element) && element.iconId === 'led-wall' && element.realWidth ? Math.min(0, -(element.realWidth * unitScale) / 2 + 40) : 0;
  const labelAnchor = rotateOffset(labelX, labelY, counterRotation);
  const numberAnchor = rotateOffset(linearWidth != null ? 16 : renderedWidth / 2 - 5, linearWidth != null ? -24 : -renderedHeight / 2 + 5, counterRotation);

  return (
    <Group
      ref={shapeRef}
      x={element.x}
      y={element.y}
      rotation={element.rotation}
      opacity={faded && !isSelected ? 0.28 : 1}
      scaleX={isLinear ? element.scaleX : 1}
      scaleY={isLinear ? element.scaleY : 1}
      draggable
      dragBoundFunc={dragBoundFunc}
      onClick={onSelect}
      onTap={onSelect}
      onDblClick={onEdit}
      onDblTap={onEdit}
      onDragStart={onDragStart}
      onDragEnd={(e) => onDragEnd(element.id, { x: e.target.x(), y: e.target.y() })}
    >
      {isMultiSelected && (
        <Rect
          width={(linearWidth ?? renderedWidth) + 10}
          height={(linearWidth != null ? LINEAR_HEIGHT : renderedHeight) + 10}
          offsetX={((linearWidth ?? renderedWidth) + 10) / 2}
          offsetY={((linearWidth != null ? LINEAR_HEIGHT : renderedHeight) + 10) / 2}
          stroke="#4f46e5"
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          dash={[4, 3]}
          cornerRadius={6}
          listening={false}
        />
      )}
      {linearWidth != null ? (
        <LinearIconGraphic linearKind={icon.linearKind} width={linearWidth} isSelected={isSelected} />
      ) : isPlanStructure(element) ? (
        <StructurePlan element={element} ppf={ppf} isSelected={isSelected} />
      ) : icon && image ? (
        <KonvaImage
          image={image}
          width={renderedWidth}
          height={renderedHeight}
          offsetX={renderedWidth / 2}
          offsetY={renderedHeight / 2}
          shadowColor={isSelected ? '#4f46e5' : undefined}
          shadowBlur={isSelected ? 8 : 0}
          shadowOpacity={isSelected ? 0.6 : 0}
        />
      ) : (
        <Rect
          width={40}
          height={40}
          offsetX={20}
          offsetY={20}
          fill={isSelected ? '#c7d2fe' : '#e2e8f0'}
          stroke={isSelected ? '#4f46e5' : '#94a3b8'}
          strokeWidth={2}
          cornerRadius={4}
        />
      )}
      <Group x={labelAnchor.x} y={labelAnchor.y} rotation={counterRotation} scaleX={counterScaleX} scaleY={counterScaleY} listening={false}>
        <Text
          x={-34}
          y={0}
          text={labelText}
          fontSize={10}
          fill="#334155"
          stroke="#ffffff"
          strokeWidth={3}
          fillAfterStrokeEnabled
          lineJoin="round"
          width={68}
          align="center"
          visible={!(faded && !isSelected)}
        />
      </Group>
      {number != null && (
        <Group x={numberAnchor.x} y={numberAnchor.y} rotation={counterRotation} scaleX={counterScaleX} scaleY={counterScaleY} listening={false}>
          <Circle radius={9} fill="#4f46e5" stroke="#fff" strokeWidth={1.5} />
          <Text
            text={String(number)}
            fontSize={10}
            fontStyle="bold"
            fill="#fff"
            width={18}
            height={18}
            offsetX={9}
            offsetY={9}
            align="center"
            verticalAlign="middle"
          />
        </Group>
      )}
    </Group>
  );
}

// A "sticky note" — background card + wrapped text, editable in place via
// an HTML textarea overlay (see the parent's editingAnnotationId/renders
// below Stage). Rendered as a Group positioned at its top-left corner
// (not centered like ElementShape) so its on-screen box lines up exactly
// with the textarea overlay used to edit it.
function AnnotationNote({ annotation, isSelected, isEditing, onSelect, onEdit, onDragEnd }) {
  if (isEditing) return null; // the HTML textarea overlay stands in while editing
  const hasText = !!annotation.text?.trim();
  const groupProps = {
    x: annotation.x,
    y: annotation.y,
    draggable: true,
    onClick: onSelect,
    onTap: onSelect,
    onDblClick: onEdit,
    onDblTap: onEdit,
    onDragEnd: (e) => onDragEnd(annotation.id, { x: e.target.x(), y: e.target.y() }),
  };

  // 'text' style: a free-floating label (zone/area labels like "FOH" or
  // "Green Room") — no card background, auto-sized to its content (no
  // `width` given to Konva's Text lets it size itself rather than wrap).
  if (annotation.style === 'text') {
    return (
      <Group {...groupProps}>
        <Text
          text={hasText ? annotation.text : 'Double-click to edit…'}
          fontSize={14}
          fill={isSelected ? '#4f46e5' : hasText ? '#1e293b' : '#94a3b8'}
          fontStyle={hasText ? 'normal' : 'italic'}
          padding={4}
        />
      </Group>
    );
  }

  return (
    <Group {...groupProps}>
      <Rect
        width={NOTE_WIDTH}
        height={NOTE_HEIGHT}
        fill="#fef9c3"
        stroke={isSelected ? '#4f46e5' : '#eab308'}
        strokeWidth={isSelected ? 2 : 1}
        cornerRadius={4}
        shadowColor="#000"
        shadowBlur={isSelected ? 5 : 2}
        shadowOpacity={0.15}
      />
      <Text
        text={hasText ? annotation.text : 'Double-click to edit…'}
        fontSize={12}
        fill={hasText ? '#78350f' : '#a16207'}
        fontStyle={hasText ? 'normal' : 'italic'}
        x={7}
        y={7}
        width={NOTE_WIDTH - 14}
        height={NOTE_HEIGHT - 14}
        wrap="word"
        ellipsis
      />
    </Group>
  );
}

// The shared Stage/Layer wrapper every canvas tool (Stage Plot, Floor Plan)
// renders on top of. Owns pan/zoom, grid rendering, drag-from-palette
// placement, and free-form select/move/transform — never owns the scene
// data itself (that's history.js/sceneModel.js in the parent).
//
// `onMutate(mutatorFn)` applies a mutator from sceneModel.js against the
// current scene (routes to history.apply — pushes an undo step).
// `onAdjust(mutatorFn)` is the same but for in-place, non-undo-worthy tweaks
// (routes to history.replaceCurrent).
//
// forwardRef exposes `{ fitToContent }` — separate from the `stageRef` prop
// below (which hands the caller the raw Konva Stage node for things like
// thumbnail capture). This ref is for the React component's own actions, so
// a real toolbar button in the parent (not just the small zoom-control
// widget in the corner here) can trigger the same "show me everything" fit.
const CanvasStage = forwardRef(function CanvasStage({
  scene,
  onMutate,
  onAdjust,
  width = 900,
  height = 600,
  showGrid = true,
  snapEnabled = true,
  // How finely drops snap, in scene units. Defaults to the grid line spacing.
  snapSpacing,
  mode = 'select', // 'select' | 'draw' | 'note' | 'text' | 'arrow' | 'place-icon' | 'calibrate'
  strokeColor = '#1e293b',
  selectedElementId,
  onSelectElement,
  multiSelectedIds,
  selectedAnnotationId,
  onSelectAnnotation,
  selectedStrokeId,
  onSelectStroke,
  stageRef,
  iconRegistry,
  planSymbols = false,
  elementNumbers,
  elementContent,
  onUpdateElementContent,
  onElementAdded,
  pendingIconId,
  onCalibrate,
  // Only Stage Plot passes this — it's what shows the "+ Add to Production
  // List" button in the popup below. Floor Plan's own elementContent is
  // keyed by name/description presence on the element itself (see
  // FloorPlanPageEditor.jsx), where every element is already editable with
  // no separate "add" step, so leaving this unset there keeps its popup
  // exactly as it already was.
  addToListLabel,
  cleanRender = false,
  // 'all' | 'focus' (production systems faded) | 'band' (hidden). Saved thumbnails (cleanRender) always show everything.
  systemsViewMode = 'all',
  // Stage plot only: called with what moved when a dropped system had to be nudged off another.
  onOverlapMoves,
}, ref) {
  const systemsView = cleanRender ? 'all' : systemsViewMode;
  const internalStageRef = useRef(null);
  const trRef = useRef(null);
  const shapeRefs = useRef({});
  const editTextareaRef = useRef(null);
  const nameInputRef = useRef(null);
  // Guide lines are plain Konva nodes updated imperatively (see
  // makeElementDragBoundFunc below), never through React state — see that
  // function's comment for why. lastGuidesRef carries the previous tick's
  // snap result within one drag gesture, for computeDragSnap's hysteresis.
  const verticalGuideRef = useRef(null);
  const horizontalGuideRef = useRef(null);
  const lastGuidesRef = useRef({ vertical: null, horizontal: null });
  const [zoom, setZoom] = useState(1);
  // Until the user zooms by hand, the view keeps the stage as large as the canvas allows (with room around it).
  const autoFitRef = useRef(true);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [drawingPoints, setDrawingPoints] = useState(null);
  const [editingAnnotationId, setEditingAnnotationId] = useState(null);
  const [draftText, setDraftText] = useState('');
  const [editingElementId, setEditingElementId] = useState(null);
  const [editingElementRect, setEditingElementRect] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [draftDescriptionHtml, setDraftDescriptionHtml] = useState('');
  const [liveRotation, setLiveRotation] = useState(null);
  const [liveSize, setLiveSize] = useState(null);
  const [calibrationPoints, setCalibrationPoints] = useState(null);
  const [calibrationDistance, setCalibrationDistance] = useState('');
  const [isPanning, setIsPanning] = useState(false);
  const backgroundImage = useCanvasImage(scene.backgroundPlan?.dataUrl);

  // Decode every registered icon once up front rather than lazily on first
  // placement — without this, the *first* time any given icon type is
  // dragged onto the canvas it briefly renders as a plain placeholder box
  // while its SVG decodes, then pops to the real icon. Cheap (icons are
  // small inline SVGs) and only ever runs once per icon set per mount.
  useEffect(() => {
    preloadIconRegistry(iconRegistry);
  }, [iconRegistry]);

  // Konva's Stage focuses its own container div on pointerdown (for its
  // keyboard-shortcut support), which races the just-opened note textarea's
  // own focus — Konva's steal wins if we focus synchronously, firing our
  // onBlur before the user ever types and deleting the note we just made.
  // Deferring to the next animation frame lets Konva's focus land first, so
  // ours reliably wins and sticks.
  useEffect(() => {
    if (!editingAnnotationId) return;
    const raf = requestAnimationFrame(() => editTextareaRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [editingAnnotationId]);

  // Same Konva-focus-steal race as the note textarea above, for the icon
  // popup's Name field (the first thing a user would want to type into).
  useEffect(() => {
    if (!editingElementId) return;
    const raf = requestAnimationFrame(() => nameInputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [editingElementId]);

  function assignStageRef(node) {
    internalStageRef.current = node;
    if (stageRef) stageRef.current = node;
  }

  // Attach/detach the Transformer to whichever shape is currently selected.
  // Also re-runs on scene.layers — hiding the selected element's layer
  // unmounts its Konva node (shapeRefs.current[id] goes stale/undefined),
  // and without layers in the dep list this effect wouldn't re-fire to
  // notice, leaving orphaned transform handles with nothing attached.
  useEffect(() => {
    const node = selectedElementId ? shapeRefs.current[selectedElementId] : null;
    if (trRef.current) {
      trRef.current.nodes(node ? [node] : []);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [selectedElementId, scene.elements, scene.layers]);

  // Konva already drags the Stage itself smoothly on every native pointer
  // event, entirely outside React. There is deliberately NO onDragMove
  // handler here syncing that into React state mid-drag — every HTML
  // overlay that's computed FROM stagePos (icon-notes popup, note
  // textarea, calibration labels) requires a different mode/selection that
  // can only be entered by clicking on the canvas, which blurs/commits
  // whatever overlay was open first; a plain background pan and a live
  // overlay can never be on-screen at the same time. So nothing needs
  // stagePos to be current *during* the gesture, only once it's over.
  // Syncing on every pointermove (or even throttled to one state update
  // per animation frame) forces React to re-render this whole scene —
  // every icon, connector, annotation — while Konva is *also* moving the
  // Stage on its own native loop; on the rare re-render that lands between
  // two native drag ticks, React re-applies the (already slightly stale by
  // then) x/y prop straight back onto the node, fighting Konva's own more
  // current position for a frame. That's what was actually behind the
  // "dragging the page is unstable/blinking" reports — not a missing
  // throttle, but React touching drag-owned state at all while the drag is
  // live. Committing only at dragend removes React from the hot path
  // completely; Konva's own drag is untouched by anything React does.
  // Konva's dragstart/dragend bubble by default (Node.startDrag's
  // bubbleEvent defaults to true, and DragAndDrop._endDragAfter fires
  // dragend with bubble=true too) — dragging a placed icon or annotation
  // bubbles its own dragend up through the Layer to this Stage, still
  // carrying the ORIGINAL node as e.target, not the Stage. Without this
  // guard, that bubbled event's e.target.x()/y() (the icon's small
  // scene-unit position) got written straight into stagePos — the camera's
  // pixel offset — yanking the whole canvas so every icon appeared to jump
  // whenever just one was dragged. Only an event that's actually the
  // Stage's own drag (started on empty canvas) should move the camera.
  function handleStageDragEnd(e) {
    if (e.target !== e.target.getStage()) return;
    setStagePos({ x: e.target.x(), y: e.target.y() });
    setIsPanning(false);
  }

  // Live "smart guide" snapping while dragging a placed icon — dropped near
  // the stage's true center (or lined up with another icon already on the
  // page), it snaps exactly onto it and shows a guide line; dropped further
  // away, nothing snaps and it lands wherever it was actually placed.
  // dragBoundFunc is Konva's own mechanism for redirecting a node's
  // position *during* its native drag (runs on Konva's smooth internal
  // loop, no React involved) — pos arrives in absolute/screen coordinates
  // (Konva's convention for this callback), so it's converted to scene
  // units, snapped, and converted back.
  //
  // The guide lines themselves are updated here too, imperatively via
  // direct Konva node calls (verticalGuideRef/horizontalGuideRef) rather
  // than through React state — same reasoning as dropping the pan's
  // onDragMove sync above: touching React state on every native drag tick
  // re-renders the whole scene while Konva is independently moving this
  // same node, and a re-render landing mid-gesture re-applies this
  // element's (unchanged-until-dragend) x/y prop over whatever Konva's own
  // loop had already moved it to, producing a visible stutter/flicker.
  // Driving the guide lines straight through Konva's own API keeps this
  // entire interaction on Konva's side, untouched by React until dragend.
  function makeElementDragBoundFunc(elementId) {
    return (absPos) => {
      const scenePos = { x: (absPos.x - stagePos.x) / zoom, y: (absPos.y - stagePos.y) / zoom };
      // Layer-visibility-filtered, not the raw scene list — an icon on a
      // hidden layer isn't drawn anywhere, so it shouldn't be a snap target
      // either; snapping to something invisible with no guide explaining
      // why is just confusing.
      const others = scene.elements.filter((e) => e.id !== elementId && visibleLayerIds.has(e.layerId));
      const stageCenter = { x: width / 2, y: height / 2 };
      const { pos, guides } = computeDragSnap(scenePos, others, stageCenter, SNAP_THRESHOLD_PX / zoom, lastGuidesRef.current);
      lastGuidesRef.current = guides;

      if (verticalGuideRef.current) {
        verticalGuideRef.current.visible(guides.vertical != null);
        if (guides.vertical != null) verticalGuideRef.current.points([guides.vertical, -GUIDE_LINE_EXTENT, guides.vertical, GUIDE_LINE_EXTENT]);
      }
      if (horizontalGuideRef.current) {
        horizontalGuideRef.current.visible(guides.horizontal != null);
        if (guides.horizontal != null) horizontalGuideRef.current.points([-GUIDE_LINE_EXTENT, guides.horizontal, GUIDE_LINE_EXTENT, guides.horizontal]);
      }
      verticalGuideRef.current?.getLayer()?.batchDraw();

      return { x: pos.x * zoom + stagePos.x, y: pos.y * zoom + stagePos.y };
    };
  }

  // Hysteresis (see alignment.js) only makes sense within one continuous
  // drag — reset it at the start of each one so a guide engaged near the
  // end of the *last* drag doesn't make this one artificially sticky.
  function handleElementDragStart() {
    lastGuidesRef.current = { vertical: null, horizontal: null };
  }

  function hideGuides() {
    verticalGuideRef.current?.visible(false);
    horizontalGuideRef.current?.visible(false);
    verticalGuideRef.current?.getLayer()?.batchDraw();
  }

  // Zooms toward a specific screen point (`anchor`, the canvas center) so
  // that point doesn't visually jump — used only by the toolbar zoom
  // buttons below. Deliberately no scroll-wheel/trackpad zoom binding: it
  // was reported as accidental and hard to control, hijacking normal page
  // scroll the moment the pointer happened to be over the canvas. Buttons
  // are the only way to zoom now.
  // Two-finger pinch zooms around the midpoint between the fingers and the same gesture pans the view, the way
  // every map or drawing app on a tablet behaves. One finger keeps its normal job (drag an icon, pan on empty
  // canvas, draw, place), so a pinch cancels whatever the first finger had started rather than moving an icon.
  const pinchRef = useRef(null);
  function touchGeometry(touchEvent, stage) {
    const [a, b] = [touchEvent.touches[0], touchEvent.touches[1]];
    const rect = stage.container().getBoundingClientRect();
    const p1 = { x: a.clientX - rect.left, y: a.clientY - rect.top };
    const p2 = { x: b.clientX - rect.left, y: b.clientY - rect.top };
    return { center: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) };
  }
  // Native listeners on the wrapper (not Konva's own touch events): Konva stops reporting touchmove once its
  // internal drag has started, which is exactly the moment the second finger lands.
  const wrapperRef = useRef(null);
  function handleTouchMove(touchEvent) {
    const stage = internalStageRef.current;
    if (!stage || !touchEvent.touches || touchEvent.touches.length !== 2) return;
    touchEvent.preventDefault();
    if (stage.isDragging()) stage.stopDrag();
    // A finger that had started dragging an icon: let go of it so the pinch doesn't carry the icon along.
    Object.values(shapeRefs.current).forEach((node) => { if (node?.isDragging?.()) node.stopDrag(); });
    const { center, dist } = touchGeometry(touchEvent, stage);
    const last = pinchRef.current;
    pinchRef.current = { center, dist };
    if (!last || !last.dist || !dist) { setIsPanning(false); return; }
    const oldScale = stage.scaleX();
    const newScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldScale * (dist / last.dist)));
    const scenePoint = { x: (last.center.x - stage.x()) / oldScale, y: (last.center.y - stage.y()) / oldScale };
    const next = { x: center.x - scenePoint.x * newScale, y: center.y - scenePoint.y * newScale };
    autoFitRef.current = false;
    setZoom(newScale);
    setStagePos(next);
  }
  function handleTouchEnd() { pinchRef.current = null; }
  const touchHandlersRef = useRef({});
  touchHandlersRef.current = { move: handleTouchMove, end: handleTouchEnd };
  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return undefined;
    const move = (event) => touchHandlersRef.current.move(event);
    const end = (event) => { if (!event.touches || event.touches.length < 2) touchHandlersRef.current.end(); };
    node.addEventListener('touchmove', move, { passive: false, capture: true });
    node.addEventListener('touchend', end, true);
    node.addEventListener('touchcancel', end, true);
    return () => {
      node.removeEventListener('touchmove', move, true);
      node.removeEventListener('touchend', end, true);
      node.removeEventListener('touchcancel', end, true);
    };
  }, []);

  function zoomToward(newScaleRaw, anchor) {
    const newScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newScaleRaw));
    const scenePoint = { x: (anchor.x - stagePos.x) / zoom, y: (anchor.y - stagePos.y) / zoom };
    autoFitRef.current = false;
    setZoom(newScale);
    setStagePos({ x: anchor.x - scenePoint.x * newScale, y: anchor.y - scenePoint.y * newScale });
  }

  function handleZoomButton(factor) {
    zoomToward(zoom * factor, { x: width / 2, y: height / 2 });
  }

  // The zoom "reset" used to just snap back to a fixed 100%/origin — no
  // help if the plot is naturally wider than the canvas even at 100%, and
  // no way back to "I can see everything" once zoomed into a corner with
  // no panning available. Computes the real bounding box of everything
  // placed (elements, notes/text, freehand strokes) and fits it in view
  // instead — the actual "I'm lost, show me the whole plot" escape hatch.
  // Never zooms IN past 100% for a small scene (e.g. one lone icon) — only
  // zooms out as far as needed for a large one.
  function handleFitToContent() {
    const points = [];
    for (const el of scene.elements) {
      const isLinear = iconRegistry?.[el.iconId]?.linearKind;
      const halfWidth = isLinear ? Math.max(LINEAR_MIN_WIDTH, el.width || LINEAR_DEFAULT_WIDTH) / 2 : Math.max(20, el.width || ICON_SIZE * (el.scaleX || 1)) / 2;
      const halfHeight = isLinear ? LINEAR_HEIGHT / 2 : Math.max(20, el.height || ICON_SIZE * (el.scaleY || 1)) / 2;
      points.push({ x: el.x - halfWidth, y: el.y - halfHeight }, { x: el.x + halfWidth, y: el.y + halfHeight });
    }
    for (const a of scene.annotations) {
      const w = a.style === 'text' ? TEXT_LABEL_WIDTH : NOTE_WIDTH;
      const h = a.style === 'text' ? TEXT_LABEL_HEIGHT : NOTE_HEIGHT;
      points.push({ x: a.x, y: a.y }, { x: a.x + w, y: a.y + h });
    }
    for (const s of scene.strokes) {
      for (let i = 0; i < s.points.length; i += 2) points.push({ x: s.points[i], y: s.points[i + 1] });
    }

    // With audience seating the whole room matters, not just what has been placed: take in the stage and every section.
    if (scene.seating?.length) {
      const geometry = stagePixelGeometry(scene);
      points.push({ x: geometry.x, y: geometry.y }, { x: geometry.x + geometry.widthPx, y: geometry.y + geometry.depthPx });
      for (const section of scene.seating) {
        const { box } = seatingLayout(section, scene, geometry);
        points.push({ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y + box.height });
      }
    }

    if (!points.length) {
      setZoom(1);
      setStagePos({ x: 0, y: 0 });
      return;
    }

    const minX = Math.min(...points.map((p) => p.x));
    const maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y));
    const maxY = Math.max(...points.map((p) => p.y));
    const FIT_PADDING = 40;
    const newZoom = Math.max(MIN_ZOOM, Math.min(1, Math.min(
      (width - FIT_PADDING * 2) / Math.max(maxX - minX, 1),
      (height - FIT_PADDING * 2) / Math.max(maxY - minY, 1),
    )));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    autoFitRef.current = false;
    setZoom(newZoom);
    setStagePos({ x: width / 2 - centerX * newZoom, y: height / 2 - centerY * newZoom });
  }

  // Fits the stage with a margin all round (about 12%) so there is still room to draw ground stacks and speakers on
  // stands beside and in front of it. Unlike "fit to content" this may zoom in past 100% to use the space.
  function handleFitToStage() {
    const stage = stagePixelGeometry(scene);
    const padX = Math.max(34, width * 0.12);
    const padY = Math.max(34, height * 0.12);
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min(
      (width - padX * 2) / Math.max(stage.widthPx, 1),
      (height - padY * 2) / Math.max(stage.depthPx, 1),
    )));
    autoFitRef.current = true;
    setZoom(nextZoom);
    setStagePos({
      x: width / 2 - (stage.x + stage.widthPx / 2) * nextZoom,
      y: height / 2 - (stage.y + stage.depthPx / 2) * nextZoom,
    });
  }

  useImperativeHandle(ref, () => ({ fitToContent: handleFitToContent, fitToStage: handleFitToStage }));

  const fitLatestRef = useRef(handleFitToStage);
  fitLatestRef.current = handleFitToStage;
  const fitGeometry = stagePixelGeometry(scene);
  const fitKey = `${width}|${height}|${fitGeometry.widthPx}|${fitGeometry.depthPx}|${fitGeometry.x}|${fitGeometry.y}`;
  useEffect(() => {
    if (autoFitRef.current) fitLatestRef.current();
  }, [fitKey]);

  // Scene coordinates from a point already in Konva's own pointer-position
  // space (container-relative CSS pixels, pre-pan/zoom) — used for every
  // interaction driven through Konva's own event system (mouse down/move,
  // stage clicks). Deliberately NOT routed through the DOM's
  // getBoundingClientRect() — Konva's getPointerPosition() already strips
  // that out, so re-adding and re-subtracting the container's page offset
  // (the previous implementation) was redundant and a needless source of
  // desync if the container ever moved mid-gesture (e.g. a scroll).
  function stagePointToScene({ x, y }) {
    const sx = (x - stagePos.x) / zoom;
    const sy = (y - stagePos.y) / zoom;
    return snapEnabled ? snapPointToGrid({ x: sx, y: sy }, scene.scalePxPerUnit, snapSpacing || scene.gridSpacing) : { x: sx, y: sy };
  }

  // Scene coordinates from genuine page/client coordinates (clientX/clientY)
  // — only the native HTML5 drag-and-drop `drop` event needs this, since
  // that's a plain DOM event with no Konva pointer-position equivalent.
  function toSceneCoords(clientX, clientY) {
    const rect = internalStageRef.current.container().getBoundingClientRect();
    return stagePointToScene({ x: clientX - rect.left, y: clientY - rect.top });
  }

  function handleDrop(e) {
    e.preventDefault();
    const iconId = e.dataTransfer.getData('application/x-canvas-icon');
    if (!iconId) return;
    const { x, y } = toSceneCoords(e.clientX, e.clientY);
    const label = iconRegistry?.[iconId]?.label || iconId;
    const element = {
      id: `el_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}`,
      layerId: scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id,
      iconId, x, y, rotation: 0, scaleX: 1, scaleY: 1, label,
      ...(iconRegistry?.[iconId]?.linearKind ? { width: LINEAR_DEFAULT_WIDTH } : {}),
      ...defaultRealSize(iconRegistry?.[iconId], scene.unit),
    };
    onMutate((s) => ({ ...s, elements: [...s.elements, element] }));
    onElementAdded?.(element);
  }

  function startEditingAnnotation(annotation) {
    setDraftText(annotation.text || '');
    setEditingAnnotationId(annotation.id);
  }

  // Commits the textarea overlay's content back into the scene — deletes
  // the annotation instead of saving empty text, so canceling out of a
  // just-created note (or clearing an old one) doesn't leave an invisible
  // blank sticky note behind.
  function commitEditingAnnotation() {
    const id = editingAnnotationId;
    if (!id) return;
    const text = draftText.trim();
    setEditingAnnotationId(null);
    onMutate((s) => (text
      ? { ...s, annotations: s.annotations.map((a) => (a.id === id ? { ...a, text: draftText } : a)) }
      : { ...s, annotations: s.annotations.filter((a) => a.id !== id) }));
  }

  // Anchors the popup to the icon's actual on-screen box (rotation/scale
  // aware, via Konva's own getClientRect) rather than its raw scene x/y —
  // an icon can be rotated via the toolbar's ⟲/⟳ buttons, and a fixed
  // offset from the unrotated origin would visibly drift off the icon once
  // rotated. relativeTo the Stage itself excludes the Stage's own pan/zoom
  // transform (so this comes back in the same scene-coordinate space as
  // element.x/y), which is then converted to screen position the same way
  // the note textarea overlay already does, below.
  function startEditingElement(elementId) {
    const node = shapeRefs.current[elementId];
    if (!node || !internalStageRef.current) return;
    setEditingElementRect(node.getClientRect({ relativeTo: internalStageRef.current }));
    const existing = elementContent?.[elementId];
    setDraftName(existing?.name || '');
    setDraftDescriptionHtml(stagePlotNotesToPlainText(existing?.description));
    setEditingElementId(elementId);
  }

  // Only actually calls onUpdateElementContent if there's something to
  // save (new content typed) or something to update (content already
  // existed) — opening and closing the popup on an icon with nothing typed
  // shouldn't silently create/number a channel or list row for it.
  function commitEditingElement() {
    const id = editingElementId;
    if (!id) return;
    setEditingElementId(null);
    const hadExisting = !!elementContent?.[id];
    const nameTrimmed = draftName.trim();
    const descriptionTextOnly = draftDescriptionHtml.trim();
    if (hadExisting || nameTrimmed || descriptionTextOnly) {
      onUpdateElementContent?.(id, { name: draftName, description: draftDescriptionHtml });
    }
  }

  // The explicit "add it as-is" path, alongside just typing a name/
  // description into the fields below (which also creates the row, once
  // the popup closes — see commitEditingElement's comment). This one's for
  // when there's nothing to type: it fills the Name field with the icon's
  // own current label and saves immediately, so adding a fresh icon to the
  // Production List doesn't require re-typing what's already on the plot.
  function handleAddToProductionList() {
    const id = editingElementId;
    if (!id) return;
    const element = scene.elements.find((e) => e.id === id);
    const name = draftName.trim() || element?.label || iconRegistry?.[element?.iconId]?.label || '';
    setDraftName(name);
    onUpdateElementContent?.(id, { name, description: draftDescriptionHtml });
  }

  function handleStageMouseDown(e) {
    const clickedEmptyCanvas = e.target === e.target.getStage();

    if (mode === 'note' || mode === 'text') {
      if (!clickedEmptyCanvas) return; // let the existing shape's own click/dblclick handle it
      const { x, y } = stagePointToScene(internalStageRef.current.getPointerPosition());
      const id = `note_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}`;
      const style = mode === 'text' ? 'text' : 'note';
      onMutate((s) => ({
        ...s,
        annotations: [...s.annotations, { id, layerId: s.layers.find((l) => !l.locked)?.id || s.layers[0]?.id, x, y, text: '', style }],
      }));
      setDraftText('');
      setEditingAnnotationId(id);
      return;
    }

    // Click-to-place — the touch-friendly alternative to dragging from the
    // palette (native HTML5 drag-and-drop doesn't exist on touch devices at
    // all). Tapping a palette icon arms `pendingIconId`; every tap on the
    // canvas after that places a copy, same as a drop would, and stays
    // armed so placing several of the same icon doesn't mean re-tapping the
    // palette each time — mirrors how the Note/Text/Arrow tools already work.
    if (mode === 'place-icon') {
      if (!clickedEmptyCanvas || !pendingIconId) return;
      const { x, y } = stagePointToScene(internalStageRef.current.getPointerPosition());
      const label = iconRegistry?.[pendingIconId]?.label || pendingIconId;
      const element = {
        id: `el_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}`,
        layerId: scene.layers.find((l) => !l.locked)?.id || scene.layers[0]?.id,
        iconId: pendingIconId, x, y, rotation: 0, scaleX: 1, scaleY: 1, label,
        ...(iconRegistry?.[pendingIconId]?.linearKind ? { width: LINEAR_DEFAULT_WIDTH } : {}),
        ...defaultRealSize(iconRegistry?.[pendingIconId], scene.unit),
      };
      onMutate((s) => ({ ...s, elements: [...s.elements, element] }));
      onElementAdded?.(element);
      return;
    }

    if (mode === 'arrow' || mode === 'calibrate') {
      const { x, y } = stagePointToScene(internalStageRef.current.getPointerPosition());
      setDrawingPoints([x, y, x, y]);
      return;
    }

    if (mode !== 'draw') {
      if (clickedEmptyCanvas) {
        onSelectElement?.(null);
        onSelectAnnotation?.(null);
        onSelectStroke?.(null);
      }
      return;
    }

    const { x, y } = stagePointToScene(internalStageRef.current.getPointerPosition());
    setDrawingPoints([x, y]);
  }

  function handleStageMouseMove() {
    if (!drawingPoints) return;
    const { x, y } = stagePointToScene(internalStageRef.current.getPointerPosition());
    if (mode === 'arrow' || mode === 'calibrate') {
      // Two points only (start, live end) — replaces the end point on every
      // move, unlike 'draw' below which appends every sampled point to
      // build up a freehand path.
      setDrawingPoints((prev) => [prev[0], prev[1], x, y]);
      return;
    }
    if (mode !== 'draw') return;
    setDrawingPoints((prev) => [...prev, x, y]);
  }

  function confirmCalibration() {
    const distance = Number(calibrationDistance);
    if (calibrationPoints && distance > 0) {
      onCalibrate?.(calibrationPoints.a, calibrationPoints.b, distance);
    }
    setCalibrationPoints(null);
    setCalibrationDistance('');
  }

  function cancelCalibration() {
    setCalibrationPoints(null);
    setCalibrationDistance('');
  }

  function handleStageMouseUp() {
    if (!drawingPoints) return;
    if (mode === 'arrow') {
      const isRealDrag = drawingPoints[0] !== drawingPoints[2] || drawingPoints[1] !== drawingPoints[3];
      if (isRealDrag) {
        onMutate((s) => ({
          ...s,
          strokes: [...s.strokes, {
            id: `stroke_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}`,
            layerId: s.layers[0]?.id,
            points: drawingPoints,
            color: strokeColor,
            strokeWidth: 2,
            kind: 'arrow',
          }],
        }));
      }
      setDrawingPoints(null);
      return;
    }
    // "Set Scale": click two points a known real-world distance apart —
    // finalizes into a floating distance-input popup (rendered below)
    // rather than a permanent scene element, since a calibration measurement
    // isn't part of the plot itself.
    if (mode === 'calibrate') {
      const isRealDrag = drawingPoints[0] !== drawingPoints[2] || drawingPoints[1] !== drawingPoints[3];
      if (isRealDrag) {
        setCalibrationPoints({ a: { x: drawingPoints[0], y: drawingPoints[1] }, b: { x: drawingPoints[2], y: drawingPoints[3] } });
        setCalibrationDistance('');
      }
      setDrawingPoints(null);
      return;
    }
    if (mode !== 'draw') return;
    if (drawingPoints.length >= 4) {
      onMutate((s) => ({
        ...s,
        strokes: [...s.strokes, {
          id: `stroke_${Date.now().toString(36)}_${Math.round(Math.random() * 1e6)}`,
          layerId: s.layers[0]?.id,
          points: drawingPoints,
          color: strokeColor,
          strokeWidth: 2,
          kind: 'line',
        }],
      }));
    }
    setDrawingPoints(null);
  }

  const grid = showGrid ? gridLinePositions(width * 3, height * 3, scene.scalePxPerUnit, scene.gridSpacing) : { vertical: [], horizontal: [] };
  const stageGeometry = stagePixelGeometry(scene);
  const stageGrid = stageGeometry.showGrid ? gridLinePositions(stageGeometry.widthPx, stageGeometry.depthPx, scene.scalePxPerUnit, scene.gridSpacing) : { vertical: [], horizontal: [] };
  const safeInsetPx = Math.min(stageGeometry.widthPx / 3, stageGeometry.depthPx / 3, Math.max(0, stageGeometry.safeArea * stageGeometry.scale));
  const oppositeEdge = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[stageGeometry.audienceEdge];
  const outlinePoints = stageOutlinePoints(stageGeometry);
  const thrust = thrustRectPx(stageGeometry);
  const sideLabels = { top: '', bottom: '', left: '', right: '' };
  sideLabels[stageGeometry.audienceEdge] = 'AUDIENCE / DOWNSTAGE (DS)';
  sideLabels[oppositeEdge] = 'UPSTAGE (US)';
  if (stageGeometry.audienceEdge === 'bottom') { sideLabels.left = 'STAGE RIGHT (SR)'; sideLabels.right = 'STAGE LEFT (SL)'; }
  if (stageGeometry.audienceEdge === 'top') { sideLabels.left = 'STAGE LEFT (SL)'; sideLabels.right = 'STAGE RIGHT (SR)'; }
  if (stageGeometry.audienceEdge === 'left') { sideLabels.top = 'STAGE RIGHT (SR)'; sideLabels.bottom = 'STAGE LEFT (SL)'; }
  if (stageGeometry.audienceEdge === 'right') { sideLabels.top = 'STAGE LEFT (SL)'; sideLabels.bottom = 'STAGE RIGHT (SR)'; }
  const visibleLayerIds = new Set(scene.layers.filter((l) => l.visible).map((l) => l.id));
  const editingAnnotation = editingAnnotationId ? scene.annotations.find((a) => a.id === editingAnnotationId) : null;
  const selectedElement = selectedElementId ? scene.elements.find((e) => e.id === selectedElementId) : null;
  // A linear icon (cable ramp/drape/truss) only ever gets longer or
  // shorter along its own local x-axis — corner/top/bottom handles would
  // just squash or fatten it out of proportion, so only the two
  // length-changing handles are offered for one of these.
  const selectedIsLinear = !!iconRegistry?.[selectedElement?.iconId]?.linearKind;

  return (
    <div
      ref={wrapperRef}
      className="relative shrink-0 border border-slate-200 rounded-lg overflow-hidden bg-white"
      style={{
        // The canvas owns finger gestures (pinch/pan); without this the browser scrolls or zooms the page instead.
        touchAction: 'none',
        width,
        height,
        cursor: mode === 'note' || mode === 'text' || mode === 'place-icon' ? 'copy'
          : mode === 'draw' || mode === 'arrow' || mode === 'calibrate' ? 'crosshair'
          : mode === 'select' ? (isPanning ? 'grabbing' : 'grab')
          : 'default',
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <Stage
        ref={assignStageRef}
        width={width}
        height={height}
        scaleX={zoom}
        scaleY={zoom}
        x={stagePos.x}
        y={stagePos.y}
        // Only draggable in select mode — Konva targets whatever node the
        // drag actually started on, so this only pans when the gesture
        // starts on empty canvas; starting on a placed icon still drags
        // that icon (its own Group is separately draggable). No onDragMove
        // here — see handleStageDragEnd's comment for why stagePos only
        // needs to sync once, at the end.
        draggable={mode === 'select'}
        onDragStart={(e) => { if (e.target === e.target.getStage()) setIsPanning(true); }}
        onDragEnd={handleStageDragEnd}
        // Zoom is button-only. Leave wheel/touchpad events unhandled so the
        // surrounding page scrolls normally even while the pointer is over
        // this large canvas.
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
      >
        <Layer listening={false}>
          {grid.vertical.map((x) => (
            <Line key={`v${x}`} points={[x, 0, x, height * 3]} stroke="#f1f5f9" strokeWidth={1} />
          ))}
          {grid.horizontal.map((y) => (
            <Line key={`h${y}`} points={[0, y, width * 3, y]} stroke="#f1f5f9" strokeWidth={1} />
          ))}
        </Layer>


        <Layer listening={false}>
          {outlinePoints ? (
            <Line points={outlinePoints} closed fill="#f8fafc" stroke="#334155" strokeWidth={2 / zoom} lineJoin="round" />
          ) : (
            <Rect
              x={stageGeometry.x}
              y={stageGeometry.y}
              width={stageGeometry.widthPx}
              height={stageGeometry.depthPx}
              fill="#f8fafc"
              stroke="#334155"
              strokeWidth={2 / zoom}
              cornerRadius={stageGeometry.shape === 'rounded' ? 22 : 0}
            />
          )}
          {stageGeometry.shape === 'thrust' && (
            <Rect
              x={thrust.x}
              y={thrust.y}
              width={thrust.width}
              height={thrust.height}
              fill="#f8fafc"
              stroke="#334155"
              strokeWidth={2 / zoom}
            />
          )}
          {backgroundImage && (
            <KonvaImage image={backgroundImage} x={stageGeometry.x} y={stageGeometry.y} width={stageGeometry.widthPx} height={stageGeometry.depthPx} opacity={scene.backgroundPlan?.opacity || 0.3} />
          )}
          {stageGrid.vertical.map((gridX) => <Line key={`sv${gridX}`} points={[stageGeometry.x + gridX, stageGeometry.y, stageGeometry.x + gridX, stageGeometry.y + stageGeometry.depthPx]} stroke="#cbd5e1" strokeWidth={0.75 / zoom} />)}
          {stageGrid.horizontal.map((gridY) => <Line key={`sh${gridY}`} points={[stageGeometry.x, stageGeometry.y + gridY, stageGeometry.x + stageGeometry.widthPx, stageGeometry.y + gridY]} stroke="#cbd5e1" strokeWidth={0.75 / zoom} />)}
          {(scene.seating || []).map((section) => {
            const layout = seatingLayout(section, scene, stageGeometry);
            return (
              <Group key={section.id} listening={false}>
                <Rect x={layout.box.x} y={layout.box.y} width={layout.box.width} height={layout.box.height} fill={section.kind === 'standing' ? '#fef3c7' : '#f1f5f9'} stroke="#94a3b8" strokeWidth={1 / zoom} dash={[4 / zoom, 3 / zoom]} />
                {layout.seats.length > 0 && (
                  <Shape
                    sceneFunc={(ctx, shape) => { ctx.beginPath(); layout.seats.forEach((seat) => { ctx.moveTo(seat.x + layout.seatRadius, seat.y); ctx.arc(seat.x, seat.y, layout.seatRadius, 0, Math.PI * 2); }); ctx.fillShape(shape); }}
                    fill="#64748b"
                  />
                )}
                {layout.tables.map((table, index) => (
                  <Group key={index}>
                    <Circle x={table.x} y={table.y} radius={layout.tableRadius} fill="#cbd5e1" stroke="#64748b" strokeWidth={1 / zoom} />
                    <Shape
                      sceneFunc={(ctx, shape) => { ctx.beginPath(); for (let i = 0; i < table.seats; i += 1) { const angle = (i / table.seats) * Math.PI * 2; const cx = table.x + Math.cos(angle) * layout.tableRadius * 1.45; const cy = table.y + Math.sin(angle) * layout.tableRadius * 1.45; ctx.moveTo(cx + layout.tableRadius * 0.28, cy); ctx.arc(cx, cy, layout.tableRadius * 0.28, 0, Math.PI * 2); } ctx.fillShape(shape); }}
                      fill="#64748b"
                    />
                  </Group>
                ))}
                <Text x={layout.box.x + 4 / zoom} y={layout.box.y + 3 / zoom} text={`${section.name || 'Seating'} · ${sectionCapacity(section)}${section.kind === 'standing' ? ' standing' : ' seats'}`} fontSize={10 / zoom} fontStyle="bold" fill="#334155" />
              </Group>
            );
          })}
          {stageGeometry.showCenterLine && <Line points={[stageGeometry.x + stageGeometry.widthPx / 2, stageGeometry.y, stageGeometry.x + stageGeometry.widthPx / 2, stageGeometry.y + stageGeometry.depthPx]} stroke="#64748b" strokeWidth={1 / zoom} dash={[8 / zoom, 5 / zoom]} />}
          {!cleanRender && stageGeometry.showSafeArea && safeInsetPx > 0 && <Rect x={stageGeometry.x + safeInsetPx} y={stageGeometry.y + safeInsetPx} width={stageGeometry.widthPx - safeInsetPx * 2} height={stageGeometry.depthPx - safeInsetPx * 2} stroke="#f59e0b" strokeWidth={1 / zoom} dash={[6 / zoom, 4 / zoom]} />}
          <Text x={stageGeometry.x} y={stageGeometry.y - 31 / zoom} width={stageGeometry.widthPx} text={`${stageGeometry.width} ${scene.unit} WIDE`} align="center" fontSize={11 / zoom} fontStyle="bold" fill="#475569" />
          <Text x={stageGeometry.x - 70 / zoom} y={stageGeometry.y + stageGeometry.depthPx / 2 - 6 / zoom} width={64 / zoom} text={`${stageGeometry.depth} ${scene.unit}\nDEEP`} align="right" fontSize={10 / zoom} fontStyle="bold" fill="#475569" />
          <Text x={stageGeometry.x} y={stageGeometry.y + 6 / zoom} width={stageGeometry.widthPx} text={sideLabels.top} align="center" fontSize={10 / zoom} fontStyle="bold" fill="#0f172a" />
          <Text x={stageGeometry.x} y={stageGeometry.y + stageGeometry.depthPx - 18 / zoom} width={stageGeometry.widthPx} text={sideLabels.bottom} align="center" fontSize={10 / zoom} fontStyle="bold" fill="#0f172a" />
          <Text x={stageGeometry.x + 5 / zoom} y={stageGeometry.y + stageGeometry.depthPx / 2 - 5 / zoom} text={sideLabels.left} fontSize={9 / zoom} fontStyle="bold" fill="#64748b" />
          <Text x={stageGeometry.x + stageGeometry.widthPx - 95 / zoom} y={stageGeometry.y + stageGeometry.depthPx / 2 - 5 / zoom} width={90 / zoom} align="right" text={sideLabels.right} fontSize={9 / zoom} fontStyle="bold" fill="#64748b" />
        </Layer>

        {/* Zones and levels sit on their own layer so they can be picked up and moved (in select mode). */}
        <Layer>
          {(scene.zones || []).map((zone) => {
            const scale = stageGeometry.scale;
            const centre = zoneCentre(zone);
            const w = zone.width * scale; const d = zone.depth * scale;
            const outline = zoneLocalOutline(zone);
            const raised = zone.height > 0;
            const look = raised
              ? { fill: zone.color || '#c7d2fe', opacity: 0.55, stroke: '#4338ca', strokeWidth: 2 / zoom, shadowColor: '#0f172a', shadowBlur: 8 / zoom, shadowOffset: { x: 3 / zoom, y: 3 / zoom }, shadowOpacity: 0.3 }
              : { fill: zone.color || '#c7d2fe', opacity: 0.28, stroke: '#6366f1', strokeWidth: 1 / zoom, dash: [5 / zoom, 4 / zoom] };
            return (
              <Group
                key={zone.id}
                x={stageGeometry.x + centre.x * scale}
                y={stageGeometry.y + centre.y * scale}
                rotation={zone.rotation || 0}
                draggable={mode === 'select' && !cleanRender}
                onDragEnd={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const nextX = Math.round(((e.target.x() - stageGeometry.x) / scale - zone.width / 2) * 100) / 100;
                  const nextY = Math.round(((e.target.y() - stageGeometry.y) / scale - zone.depth / 2) * 100) / 100;
                  onMutate((s) => ({ ...s, zones: (s.zones || []).map((item) => (item.id === zone.id ? { ...item, x: nextX, y: nextY } : item)) }));
                }}
              >
                {outline
                  ? <Line points={outline.flatMap(([x, y]) => [x * scale, y * scale])} closed {...look} />
                  : <Rect x={-w / 2} y={-d / 2} width={w} height={d} cornerRadius={zone.shape === 'rounded' ? Math.min(w, d) * 0.25 : 0} {...look} />}
                <Group rotation={-(zone.rotation || 0)} listening={false}>
                  <Text x={-w / 2} y={-6 / zoom} width={w} align="center" text={`${zone.name || 'Zone'}${raised ? ` · +${zone.height} ${scene.unit}` : ''}`} fontSize={11 / zoom} fill="#4338ca" />
                </Group>
              </Group>
            );
          })}
        </Layer>

        <Layer>
          {scene.strokes.filter((s) => visibleLayerIds.has(s.layerId)).map((s) => {
            const isSelectedStroke = !cleanRender && s.id === selectedStrokeId;
            const resolvedColor = isSelectedStroke ? '#4f46e5' : s.color;
            const resolvedWidth = isSelectedStroke ? s.strokeWidth + 1 : s.strokeWidth;
            const common = {
              points: s.points,
              stroke: resolvedColor,
              strokeWidth: resolvedWidth,
              lineCap: 'round',
              lineJoin: 'round',
              // Thin strokes are hard to click precisely — widens the
              // invisible hit-test area without changing how the line
              // actually looks, so selecting one to delete it is reliable.
              hitStrokeWidth: Math.max(s.strokeWidth, 16),
              onClick: () => { if (mode === 'select') { onSelectStroke?.(s.id); onSelectElement?.(null); onSelectAnnotation?.(null); } },
              onTap: () => { if (mode === 'select') { onSelectStroke?.(s.id); onSelectElement?.(null); onSelectAnnotation?.(null); } },
            };
            return s.kind === 'arrow' ? (
              <Arrow key={s.id} {...common} fill={resolvedColor} pointerLength={isSelectedStroke ? 12 : 10} pointerWidth={isSelectedStroke ? 12 : 10} />
            ) : (
              <Line key={s.id} {...common} tension={0.4} />
            );
          })}
          {drawingPoints && (mode === 'arrow' ? (
            <Arrow points={drawingPoints} stroke={strokeColor} fill={strokeColor} strokeWidth={2} lineCap="round" lineJoin="round" pointerLength={10} pointerWidth={10} />
          ) : mode === 'calibrate' ? (
            <Line points={drawingPoints} stroke="#4f46e5" strokeWidth={2} dash={[6, 4]} lineCap="round" />
          ) : (
            <Line points={drawingPoints} stroke={strokeColor} strokeWidth={2} lineCap="round" lineJoin="round" tension={0.4} />
          ))}
          {calibrationPoints && (
            <Line
              points={[calibrationPoints.a.x, calibrationPoints.a.y, calibrationPoints.b.x, calibrationPoints.b.y]}
              stroke="#4f46e5"
              strokeWidth={2}
              dash={[6, 4]}
              lineCap="round"
              listening={false}
            />
          )}

          {scene.elements.filter((el) => visibleLayerIds.has(el.layerId) && !(systemsView === 'band' && isSystemElement(el, iconRegistry?.[el.iconId]))).sort((a, b) => Number(isPlanStructure(b)) - Number(isPlanStructure(a))).map((el) => (
            <ElementShape
              key={el.id}
              element={el}
              icon={iconRegistry?.[el.iconId]}
              planSymbols={planSymbols}
              number={elementNumbers?.[el.id]}
              faded={systemsView === 'focus' && isSystemElement(el, iconRegistry?.[el.iconId])}
              isSelected={!cleanRender && el.id === selectedElementId}
              isMultiSelected={!cleanRender && !!multiSelectedIds?.has(el.id)}
              onSelect={(e) => {
                const shiftKey = !!e?.evt?.shiftKey;
                onSelectElement?.(el.id, shiftKey);
                if (!shiftKey) { onSelectAnnotation?.(null); onSelectStroke?.(null); }
              }}
              onEdit={() => startEditingElement(el.id)}
              dragBoundFunc={makeElementDragBoundFunc(el.id)}
              onDragStart={handleElementDragStart}
              onDragEnd={(id, pos) => {
                // A smart-guide snap already placed this exactly where it
                // belongs (see makeElementDragBoundFunc above) — the grid
                // snap below is only the fallback for a drop that didn't
                // land on a guide, same as it's always been.
                const guidedSnap = !!(lastGuidesRef.current.vertical != null || lastGuidesRef.current.horizontal != null);
                hideGuides();
                lastGuidesRef.current = { vertical: null, horizontal: null };
                const dropAt = snapEnabled && !guidedSnap ? snapPointToGrid(pos, scene.scalePxPerUnit, snapSpacing || scene.gridSpacing) : pos;
                // Stage plot: a PA, LED wall or truss dropped on another is moved to the closest clear space.
                const settled = onOverlapMoves ? resolveOverlaps({ ...scene, elements: scene.elements.map((e) => (e.id === id ? { ...e, ...dropAt } : e)) }, [id], iconRegistry) : null;
                if (settled) {
                  onMutate((s) => ({ ...s, elements: settled.elements }));
                  if (settled.moves.length) onOverlapMoves(settled.moves);
                  return;
                }
                onMutate((s) => ({
                  ...s,
                  elements: s.elements.map((e) => (e.id === id ? { ...e, ...dropAt } : e)),
                }));
              }}
              shapeRef={(node) => { if (node) shapeRefs.current[el.id] = node; else delete shapeRefs.current[el.id]; }}
              unitScale={scene.scalePxPerUnit}
              ppf={pxPerFoot(scene)}
            />
          ))}

          {scene.annotations.filter((a) => visibleLayerIds.has(a.layerId)).map((a) => (
            <AnnotationNote
              key={a.id}
              annotation={a}
              isSelected={!cleanRender && a.id === selectedAnnotationId}
              isEditing={a.id === editingAnnotationId}
              onSelect={() => { onSelectAnnotation?.(a.id); onSelectElement?.(null); onSelectStroke?.(null); }}
              onEdit={() => startEditingAnnotation(a)}
              onDragEnd={(id, pos) => onAdjust((s) => ({
                ...s,
                annotations: s.annotations.map((an) => (an.id === id ? { ...an, ...pos } : an)),
              }))}
            />
          ))}

          {!cleanRender && (liveRotation != null || liveSize) && selectedElement && (
            <Group x={selectedElement.x} y={selectedElement.y - (selectedIsLinear ? LINEAR_HEIGHT : Math.max(20, selectedElement.height || ICON_SIZE * (selectedElement.scaleY || 1))) / 2 - 26} listening={false}>
              <Rect width={liveSize ? 78 : 44} height={20} offsetX={liveSize ? 39 : 22} offsetY={10} fill="#1e293b" cornerRadius={4} />
              <Text
                text={liveSize || `${liveRotation}°`}
                fontSize={12}
                fill="#fff"
                width={liveSize ? 78 : 44}
                height={20}
                offsetX={liveSize ? 39 : 22}
                offsetY={10}
                align="center"
                verticalAlign="middle"
              />
            </Group>
          )}

          {/* Live smart-guide lines — always present, hidden until a drag's
              dragBoundFunc (makeElementDragBoundFunc above) shows/positions
              them directly through these refs. Never driven by React state:
              see that function's comment for why a re-render mid-drag is
              exactly what causes visible stutter/flicker. Stroke width and
              dash scaled by 1/zoom so they read as a constant on-screen
              thickness regardless of zoom level (kept in sync on ordinary
              re-renders, which is all this needs — zoom can't change mid-drag). */}
          <Line ref={verticalGuideRef} visible={false} points={[0, -GUIDE_LINE_EXTENT, 0, GUIDE_LINE_EXTENT]} stroke="#ec4899" strokeWidth={1 / zoom} dash={[4 / zoom, 4 / zoom]} listening={false} />
          <Line ref={horizontalGuideRef} visible={false} points={[-GUIDE_LINE_EXTENT, 0, GUIDE_LINE_EXTENT, 0]} stroke="#ec4899" strokeWidth={1 / zoom} dash={[4 / zoom, 4 / zoom]} listening={false} />

          <Transformer
            ref={trRef}
            visible={!cleanRender}
            rotateEnabled
            rotationSnaps={ROTATION_SNAPS}
            enabledAnchors={selectedIsLinear ? ['middle-left', 'middle-right'] : ['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            keepRatio={!selectedIsLinear}
            flipEnabled={false}
            boundBoxFunc={(oldBox, newBox) => (newBox.width < 20 || newBox.height < 10 ? oldBox : newBox)}
            onTransform={() => {
              // Only the rotate handle gets a live readout — resize-handle
              // drags fire onTransform too, and would otherwise flash a
              // stale/misleading angle label during a plain resize.
              const node = selectedElementId ? shapeRefs.current[selectedElementId] : null;
              if (!node) return;
              if (trRef.current?.getActiveAnchor() === 'rotater') {
                setLiveSize(null);
                setLiveRotation(Math.round(node.rotation()));
                return;
              }
              setLiveRotation(null);
              const baseWidth = selectedIsLinear
                ? Math.max(LINEAR_MIN_WIDTH, selectedElement?.width || LINEAR_DEFAULT_WIDTH)
                : Math.max(20, selectedElement?.width || ICON_SIZE * (selectedElement?.scaleX || 1));
              const baseHeight = selectedIsLinear
                ? LINEAR_HEIGHT
                : Math.max(20, selectedElement?.height || ICON_SIZE * (selectedElement?.scaleY || 1));
              setLiveSize(`${Math.round(baseWidth * node.scaleX())} × ${Math.round(baseHeight * node.scaleY())}`);
            }}
            onTransformEnd={() => {
              const node = selectedElementId ? shapeRefs.current[selectedElementId] : null;
              setLiveRotation(null);
              setLiveSize(null);
              if (!node) return;
              // A linear icon's length lives in its own `width` field, not
              // Konva's scaleX — bake the gesture's scale into a new width
              // and reset the node's scale to 1 so LinearIconGraphic
              // redraws a crisp, correctly-proportioned pattern at the new
              // length instead of a stretched one (see that component's
              // comment for why raster-style scaling doesn't work here).
              if (selectedIsLinear) {
                const baseWidth = Math.max(LINEAR_MIN_WIDTH, selectedElement?.width || LINEAR_DEFAULT_WIDTH);
                const newWidth = Math.max(LINEAR_MIN_WIDTH, baseWidth * node.scaleX());
                node.scaleX(1);
                node.scaleY(1);
                onMutate((s) => ({
                  ...s,
                  elements: s.elements.map((e) => (e.id === selectedElementId
                    ? { ...e, x: node.x(), y: node.y(), rotation: node.rotation(), scaleX: 1, scaleY: 1, width: newWidth }
                    : e)),
                }));
                return;
              }
              const minSize = selectedElement?.realWidth ? 8 : 20;
              const baseWidth = Math.max(minSize, selectedElement?.realWidth ? selectedElement.realWidth * scene.scalePxPerUnit : selectedElement?.width || ICON_SIZE * (selectedElement?.scaleX || 1));
              const baseHeight = Math.max(minSize, selectedElement?.realDepth ? selectedElement.realDepth * scene.scalePxPerUnit : selectedElement?.height || ICON_SIZE * (selectedElement?.scaleY || 1));
              const nextWidth = Math.max(minSize, baseWidth * node.scaleX());
              const nextHeight = Math.max(minSize, baseHeight * node.scaleY());
              node.scaleX(1);
              node.scaleY(1);
              onMutate((s) => ({
                ...s,
                elements: s.elements.map((e) => (e.id === selectedElementId
                  ? {
                    ...e, x: node.x(), y: node.y(), rotation: node.rotation(), width: nextWidth, height: nextHeight, scaleX: 1, scaleY: 1,
                    ...(e.iconId === 'riser' || e.realWidth ? { realWidth: nextWidth / scene.scalePxPerUnit, realDepth: nextHeight / scene.scalePxPerUnit } : {}),
                  }
                  : e)),
              }));
            }}
          />
        </Layer>
      </Stage>

      <div className="absolute bottom-2 right-2 flex items-center gap-0.5 bg-white/95 backdrop-blur rounded-lg border border-slate-200 shadow-sm px-1 py-1">
        <button
          type="button"
          onClick={() => handleZoomButton(1 / 1.25)}
          data-testid="canvas-zoom-out-button"
          title="Zoom out"
          className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 text-base leading-none"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleFitToContent}
          data-testid="canvas-zoom-reset-button"
          title="Fit everything in view"
          className="w-12 text-center text-xs text-slate-500 hover:text-indigo-600 tabular-nums"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => handleZoomButton(1.25)}
          data-testid="canvas-zoom-in-button"
          title="Zoom in"
          className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 text-base leading-none"
        >
          +
        </button>
      </div>

      {editingAnnotation && (
        <textarea
          ref={editTextareaRef}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onBlur={commitEditingAnnotation}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.currentTarget.blur(); }
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
          }}
          data-testid="canvas-annotation-textarea"
          className={editingAnnotation.style === 'text'
            ? 'absolute rounded border border-dashed border-indigo-400 bg-white/90 text-slate-800 text-sm px-1.5 py-1 resize-none outline-none whitespace-nowrap overflow-x-auto'
            : 'absolute rounded border-2 border-indigo-500 bg-yellow-50 text-amber-900 text-xs p-1.5 resize-none outline-none'}
          style={{
            left: editingAnnotation.x * zoom + stagePos.x,
            top: editingAnnotation.y * zoom + stagePos.y,
            width: (editingAnnotation.style === 'text' ? TEXT_LABEL_WIDTH : NOTE_WIDTH) * zoom,
            height: (editingAnnotation.style === 'text' ? TEXT_LABEL_HEIGHT : NOTE_HEIGHT) * zoom,
          }}
        />
      )}

      {calibrationPoints && (
        <div
          className="absolute z-10 bg-white rounded-lg border border-slate-300 shadow-lg p-3 w-64"
          style={{
            left: calibrationPoints.b.x * zoom + stagePos.x,
            top: calibrationPoints.b.y * zoom + stagePos.y + 10,
          }}
          onKeyDown={(e) => { if (e.key === 'Escape') cancelCalibration(); }}
        >
          <div className="text-xs font-semibold text-slate-500 mb-2">Real-world distance between these two points</div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              step="any"
              autoFocus
              value={calibrationDistance}
              onChange={(e) => setCalibrationDistance(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') confirmCalibration(); }}
              data-testid="canvas-calibration-distance-input"
              className="w-16 px-2 py-1 rounded border border-slate-300 text-sm outline-none focus:border-indigo-400"
            />
            <span className="text-sm text-slate-500">{scene.unit}</span>
            <button
              type="button"
              onClick={confirmCalibration}
              data-testid="canvas-calibration-confirm-button"
              className="ml-auto px-2 py-1 rounded bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              Set
            </button>
            <button type="button" onClick={cancelCalibration} className="px-2 py-1 rounded border border-slate-300 text-xs text-slate-500">
              Cancel
            </button>
          </div>
        </div>
      )}

      {editingElementId && editingElementRect && (
        <div
          className="absolute z-10 bg-white rounded-lg border border-slate-300 shadow-lg p-3 w-72"
          style={{
            left: editingElementRect.x * zoom + stagePos.x,
            top: (editingElementRect.y + editingElementRect.height) * zoom + stagePos.y + 6,
          }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) commitEditingElement(); }}
          onKeyDown={(e) => { if (e.key === 'Escape') commitEditingElement(); }}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">Icon Details</span>
            <button
              type="button"
              onClick={commitEditingElement}
              data-testid="canvas-element-popup-close-button"
              className="text-slate-400 hover:text-slate-600 text-sm leading-none"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <input
            ref={nameInputRef}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Name"
            data-testid="canvas-element-popup-name-input"
            className="w-full px-2 py-1.5 mb-2 rounded border border-slate-300 text-sm outline-none focus:border-indigo-400"
          />
          {addToListLabel && !elementContent?.[editingElementId] && (
            <button
              type="button"
              onClick={handleAddToProductionList}
              data-testid="canvas-element-popup-add-to-list-button"
              className="w-full mb-2 px-2 py-1.5 rounded border border-dashed border-indigo-300 text-indigo-600 text-xs font-semibold hover:bg-indigo-50"
            >
              {addToListLabel}
            </button>
          )}
          <textarea
            value={draftDescriptionHtml}
            onChange={(event) => setDraftDescriptionHtml(event.target.value)}
            rows={5}
            placeholder="Production notes, inputs, monitor mix, or power needs…"
            data-testid="canvas-element-popup-description-input"
            className="w-full resize-y px-2.5 py-2 rounded border border-slate-300 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
      )}
    </div>
  );
});

export default CanvasStage;
