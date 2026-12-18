import { useEffect, useRef, useState } from 'react';
import { STAGE_PLOT_ICONS } from '../lib/canvasEngine/stagePlotIcons';
import { build3dModel } from '../lib/stagePlot3d';
import { buildInstrumentModel } from '../lib/stagePlot3dModels';
import { fitStageCamera, fitAudienceCamera } from '../lib/stagePlotArtwork';

const VIEWS = [
  { id: 'audience', label: 'Audience view' },
  { id: 'angle', label: '3/4 view' },
  { id: 'top', label: 'Top down' },
  { id: 'side', label: 'Side' },
];

// Neutral dark stage: the deck and risers stay quiet so the gear, not the floor, carries the colour.
const STAGE_DECK = '#565d68';
const STAGE_RISER = '#737b87';

function labelSprite(THREE, text, { size = 1, color = '#e2e8f0' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const label = text.slice(0, 28);
  let fontSize = 26;
  ctx.font = `bold ${fontSize}px sans-serif`;
  while (fontSize > 12 && ctx.measureText(label).width > 240) { fontSize -= 1; ctx.font = `bold ${fontSize}px sans-serif`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15,18,23,0.82)'; ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = color; ctx.fillText(label, 128, 33);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.scale.set(6.4 * size, 1.6 * size, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// A stand-in picture for an LED wall's screens: a gradient show visual, colour bars, or a title card.
function fauxScreenTexture(THREE, { content, text, aspect }) {
  const width = 1024; const height = Math.max(128, Math.min(1024, Math.round(width / Math.max(aspect, 0.2))));
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (content === 'bars') {
    const colours = ['#ffffff', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff', '#000000'];
    colours.forEach((colour, i) => { ctx.fillStyle = colour; ctx.fillRect((i * width) / colours.length, 0, width / colours.length + 1, height); });
  } else if (content === 'logo') {
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#e2e8f0'; ctx.font = `bold ${Math.round(height * 0.22)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text || 'LOGO', width / 2, height / 2);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#4f46e5'); gradient.addColorStop(0.5, '#db2777'); gradient.addColorStop(1, '#f59e0b');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 0.25; ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i += 1) { ctx.beginPath(); ctx.arc(width * (0.1 + i * 0.17), height * (0.3 + 0.4 * ((i * 37) % 10) / 10), height * (0.12 + 0.05 * (i % 3)), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.round(height * 0.14)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text || 'SHOW', width / 2, height / 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// An orbitable 3D view of one page: the stage deck and its shape, raised levels, every placed item as a small 3D model of the
// instrument or gear, and the audience seating. It reads the saved scene, so it is always the plot as drawn.
export async function mountScene(container, scene, handle, isCancelled) {
  const [THREE, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/environments/RoomEnvironment.js'),
  ]);
  if (isCancelled() || !container.isConnected) return;

  const model = build3dModel(scene, STAGE_PLOT_ICONS);
  const width = container.clientWidth || 800; const height = container.clientHeight || 520;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.setAttribute('data-testid', 'stageplot-3d-canvas');

  const world = new THREE.Scene();
  world.background = new THREE.Color('#30353c');
  // A neutral studio environment gives metal, lacquer, cymbals and chrome realistic reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  world.environment = environment.texture;
  world.environmentIntensity = 0.8;
  room.dispose();
  pmrem.dispose();
  world.add(new THREE.HemisphereLight('#ffffff', '#a0a5b0', 1.2));
  const sun = new THREE.DirectionalLight('#ffffff', 1.4);
  sun.position.set(-model.width * 0.5, model.width * 1.3, model.depth * 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.035 * model.perFoot;
  sun.shadow.bias = -0.00005;
  world.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#dce9ff', .5);
  fill.position.set(model.width, model.width*.6, -model.depth);
  world.add(fill);

  const stageBox = (w, d, h, x, z, base, color, opacity = 1) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.8 }));
    mesh.position.set(x + w / 2, base + h / 2, z + d / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    world.add(mesh);
    return mesh;
  };
  const edges = (mesh) => { const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: '#6b7280' })); mesh.add(line); };

  const span = Math.max(model.width, model.depth);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span * 6, span * 6), new THREE.MeshStandardMaterial({ color: '#3f444c', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(model.width / 2, -0.02, model.depth / 2);
  ground.receiveShadow = true;
  world.add(ground);

  if (model.outline) {
    const shape = new THREE.Shape(model.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: model.deck, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: STAGE_DECK, roughness: 0.9 }));
    deck.rotation.x = -Math.PI / 2;
    deck.castShadow = true;
    deck.receiveShadow = true;
    world.add(deck); edges(deck);
  } else {
    edges(stageBox(model.width, model.depth, model.deck, 0, 0, 0, STAGE_DECK));
    if (model.thrust) edges(stageBox(model.thrust.width, model.thrust.depth, model.deck, model.thrust.x, model.thrust.z, 0, STAGE_DECK));
  }
  const sceneBounds = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(model.width, model.deck, model.depth));
  if (model.thrust) {
    const t = model.thrust;
    sceneBounds.expandByPoint(new THREE.Vector3(t.x, 0, t.z));
    sceneBounds.expandByPoint(new THREE.Vector3(t.x + t.width, model.deck, t.z + t.depth));
  }
  // Name tags (items, risers, seating, the audience) can be shown or hidden together.
  const labels = [];
  const addLabel = (tag) => { labels.push(tag); tag.visible = handle.showNames !== false; world.add(tag); };
  handle.setNames = (visible) => { handle.showNames = visible; labels.forEach((tag) => { tag.visible = visible; }); handle.render?.(); };

  for (const level of model.levels) {
    const points = level.outline || [[-level.width / 2, -level.depth / 2], [level.width / 2, -level.depth / 2], [level.width / 2, level.depth / 2], [-level.width / 2, level.depth / 2]];
    const levelShape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(levelShape, { depth: level.height, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: STAGE_RISER, roughness: 0.8 }));
    slab.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set(level.cx, model.deck + level.base, level.cz);
    holder.rotation.y = -((level.rotation || 0) * Math.PI) / 180;
    holder.add(slab); edges(slab);
    world.add(holder);
    const tag = labelSprite(THREE, `${level.name} +${level.height} ${model.unit}`, { size: 0.9 * model.perFoot, color: '#cbd5e1' });
    tag.position.set(level.cx, model.deck + level.top + 1.2 * model.perFoot, level.cz);
    addLabel(tag);
  }

  const textures = [];
  let currentView = 'audience';
  let camera;
  for (const item of model.items) {
    const group = new THREE.Group();
    let gear = buildInstrumentModel(THREE, item, model.perFoot);
    if (gear) {
      group.add(gear);
      const faces = [];
      gear.traverse((node) => { if (node.userData?.ledColumn) faces.push(node); });
      if (faces.length) {
        const whole = fauxScreenTexture(THREE, faces[0].userData.ledColumn);
        textures.push(whole);
        for (const face of faces) {
          const { index, cols } = face.userData.ledColumn;
          const part = whole.clone();
          part.repeat.set(1 / cols, 1); part.offset.set(index / cols, 0); part.needsUpdate = true;
          textures.push(part);
          face.material = new THREE.MeshBasicMaterial({ map: part });
        }
      }
    } else {
      const block = new THREE.Mesh(new THREE.BoxGeometry(item.width, item.height, item.depth), new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.7 }));
      block.position.y = item.height / 2;
      group.add(block); edges(block);
      gear = block;
    }
    // Measure the physical equipment before applying its saved position and yaw.
    const bounds = new THREE.Box3().setFromObject(gear);
    gear.traverse((node) => {
      if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    group.position.set(item.x, item.base, item.z);
    group.rotation.y = -(item.rotation * Math.PI) / 180;
    world.add(group);
    group.updateMatrixWorld(true);
    sceneBounds.expandByObject(gear);
    if (item.name) {
      const tag = labelSprite(THREE, item.name, { size: 0.7 * model.perFoot });
      tag.position.set(item.x, item.base + bounds.max.y + 0.9 * model.perFoot, item.z);
      addLabel(tag);
    }
  }

  const seatMaterial = new THREE.MeshStandardMaterial({ color: '#7b8494' });
  for (const section of model.seating) {
    sceneBounds.expandByPoint(new THREE.Vector3(section.box.x, 0, section.box.z));
    sceneBounds.expandByPoint(new THREE.Vector3(section.box.x + section.box.width, 3 * model.perFoot, section.box.z + section.box.depth));
    if (section.seats.length) {
      const size = section.seatSize; const seatHeight = 1.6 * model.perFoot;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, seatHeight, size), seatMaterial, section.seats.length);
      const matrix = new THREE.Matrix4();
      section.seats.forEach((seat, index) => { matrix.setPosition(seat.x, seatHeight / 2, seat.z); mesh.setMatrixAt(index, matrix); });
      mesh.castShadow = true; mesh.receiveShadow = true;
      world.add(mesh);
    }
    for (const table of section.tables) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(table.radius, table.radius, 0.2 * model.perFoot, 24), new THREE.MeshStandardMaterial({ color: '#cbd5e1' }));
      top.position.set(table.x, 2.5 * model.perFoot, table.z);
      world.add(top);
    }
    if (section.kind === 'standing') {
      const area = new THREE.Mesh(new THREE.PlaneGeometry(section.box.width, section.box.depth), new THREE.MeshBasicMaterial({ color: '#fde68a' }));
      area.rotation.x = -Math.PI / 2; area.position.set(section.box.x + section.box.width / 2, 0.02, section.box.z + section.box.depth / 2);
      world.add(area);
    }
    const tag = labelSprite(THREE, section.name, { size: 0.9 * model.perFoot });
    tag.position.set(section.box.x + section.box.width / 2, 4 * model.perFoot, section.box.z + section.box.depth / 2);
    addLabel(tag);
  }
  const audienceTag = labelSprite(THREE, 'AUDIENCE', { size: 1.2 * model.perFoot, color: '#a5b4fc' });
  audienceTag.position.set(model.width / 2 + model.audience.x * (model.width / 2 + 3), 0.5, model.depth / 2 + model.audience.z * (model.depth / 2 + 3));
  addLabel(audienceTag);

  camera = new THREE.PerspectiveCamera(42, width / height, 0.1, span * 40 + 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(model.width / 2, 1, model.depth / 2);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI - 0.05;

  // Frame the actual geometry, including elevated equipment and PA beyond the deck.
  const sceneCentre = sceneBounds.getCenter(new THREE.Vector3());
  const sceneSize = sceneBounds.getSize(new THREE.Vector3());
  const shadowSpan = Math.max(sceneSize.x, sceneSize.y, sceneSize.z) * 0.9;
  sun.target.position.copy(sceneCentre);
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.camera.far = shadowSpan * 5;
  sun.shadow.camera.updateProjectionMatrix();
  const place = (elevation, rotateBy = 0) => {
    const a = model.audience;
    const angle = Math.atan2(a.x, a.z) + rotateBy;
    const direction = new THREE.Vector3(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
    const framed = currentView === 'audience'
      ? fitAudienceCamera(THREE, sceneBounds, angle, camera.fov, camera.aspect, 5.5 * model.perFoot)
      : fitStageCamera(THREE, sceneBounds, direction, camera.fov, camera.aspect);
    camera.position.copy(framed.position);
    controls.target.copy(framed.target);
    camera.lookAt(controls.target);
    controls.update();
  };
  handle.setView = (view) => {
    currentView = view;
    if (view === 'top') place(Math.PI / 2 - 0.05);
    else if (view === 'side') place(0, Math.PI / 2);
    else if (view === 'angle') place(0.32, Math.PI / 5);
    else place(0.12);
    handle.render();
  };
  handle.render = () => {
    if (camera.position.y < 0.35 * model.perFoot) {
      camera.position.y = 0.35 * model.perFoot;
      camera.lookAt(controls.target);
    }
    renderer.render(world, camera);
  };
  controls.addEventListener('change', handle.render);
  const onResize = () => {
    const w = container.clientWidth; const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); handle.setView(currentView);
  };
  window.addEventListener('resize', onResize);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
  observer?.observe(container);
  handle.setView('audience');
  handle.dispose = () => {
    window.removeEventListener('resize', onResize);
    observer?.disconnect();
    controls.dispose();
    environment.dispose();
    textures.forEach((texture) => texture.dispose());
    world.traverse((object) => { object.geometry?.dispose?.(); const material = object.material; if (Array.isArray(material)) material.forEach((m) => m.dispose?.()); else material?.dispose?.(); });
    renderer.dispose();
    renderer.domElement.remove();
  };
}

// Full screen: the 3D view takes the whole window, with the view buttons and a names switch in a bar along the top.
export default function StagePlot3DModal({ open, onClose, scene, pageName }) {
  const containerRef = useRef(null);
  const handleRef = useRef({});
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [view, setView] = useState('audience');
  const [showNames, setShowNames] = useState(true);
  const [showEquipment, setShowEquipment] = useState(false);
  const [referenceSvgs, setReferenceSvgs] = useState({});

  useEffect(() => {
    if (!showEquipment || !open) return undefined;
    let cancelled = false;
    import('../lib/canvasEngine/productionModelReferences.js').then(({ MODEL_REFERENCE_SVGS }) => {
      if (!cancelled) setReferenceSvgs(MODEL_REFERENCE_SVGS);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [showEquipment, open]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !scene) return undefined;
    const handle = handleRef.current;
    let cancelled = false;
    setError(''); setView('audience');
    handle.showNames = showNamesRef.current;
    // The layout has to exist before the renderer measures it.
    const timer = setTimeout(() => {
      if (cancelled || !containerRef.current) return;
      mountScene(containerRef.current, scene, handle, () => cancelled).catch((err) => { if (!cancelled) setError(err?.message?.includes('WebGL') ? 'This browser could not start 3D graphics.' : 'The 3D view could not be drawn.'); });
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); handle.dispose?.(); handle.dispose = null; handle.render = null; };
  }, [open, scene]);

  // Escape closes; the page behind does not scroll while the view is open.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [open]);

  const showNamesRef = useRef(true);
  showNamesRef.current = showNames;

  if (!open) return null;
  const equipment = [...new Set((scene?.elements || []).map((element) => element.iconId))]
    .map((id) => STAGE_PLOT_ICONS[id]).filter(Boolean);
  return (
    <div role="dialog" aria-modal="true" aria-label={`3D view${pageName ? ` — ${pageName}` : ''}`} data-testid="stageplot-3d" className="fixed inset-0 z-50 flex flex-col bg-slate-50">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <h3 className="mr-2 min-w-0 truncate text-base font-bold text-slate-800">3D view{pageName ? ` — ${pageName}` : ''}</h3>
        {VIEWS.map((item) => (
          <button key={item.id} type="button" onClick={() => { setView(item.id); handleRef.current.setView?.(item.id); }} data-testid={`stageplot-3d-view-${item.id}`} className={`rounded-full border px-3 py-1 text-xs font-semibold ${view === item.id ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{item.label}</button>
        ))}
        <label className="ml-2 flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
          <input type="checkbox" checked={showNames} onChange={(e) => { setShowNames(e.target.checked); handleRef.current.setNames?.(e.target.checked); }} data-testid="stageplot-3d-names-toggle" />
          Show names
        </label>
        <button type="button" aria-expanded={showEquipment} onClick={() => setShowEquipment((visible) => !visible)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${showEquipment ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>Equipment</button>
        <span className="hidden text-xs text-slate-400 lg:inline">Drag to orbit, scroll or pinch to zoom.</span>
        <button type="button" onClick={onClose} data-testid="modal-close-button" aria-label="Close 3D view" className="ml-auto min-h-9 rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-50">Close ✕</button>
      </div>
      {showEquipment && (
        <div className="flex shrink-0 gap-3 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2" data-testid="stageplot-3d-equipment">
          {equipment.map((icon) => {
            const artwork = referenceSvgs[icon.reference] || icon.svg;
            return (
              <div key={icon.id} className="flex w-24 shrink-0 flex-col items-center gap-1 text-center text-[10px] font-medium text-slate-600">
                <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(artwork)}`} alt="" className="h-14 w-20 object-contain" />
                <span>{icon.label}</span>
              </div>
            );
          })}
          {!equipment.length && <span className="text-xs text-slate-500">No equipment placed on this plot.</span>}
        </div>
      )}
      {error ? <p className="m-8 rounded-lg bg-white p-8 text-center text-sm text-slate-500" data-testid="stageplot-3d-error">{error}</p> : <div ref={containerRef} className="min-h-0 w-full flex-1 overflow-hidden" data-testid="stageplot-3d-container" />}
    </div>
  );
}
