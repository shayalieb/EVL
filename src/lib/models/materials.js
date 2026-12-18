// Shared PBR materials for the detailed stage assets. One instance per type (per three.js namespace) so the renderer
// batches state changes; assets pick materials by key and never make ad-hoc colours.
const cache = new WeakMap();
const tex = new WeakMap();

// Small procedural textures (only where a canvas exists, i.e. in the browser): tolex grain and basketweave cloth.
function canvasTexture(T, key, size, paint, repeat) {
  if (typeof document === 'undefined') return null;
  let map = tex.get(T);
  if (!map) { map = {}; tex.set(T, map); }
  if (map[key]) return map[key];
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  paint(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c); t.wrapS = T.RepeatWrapping; t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat);
  map[key] = t; return t;
}
function bump(T) {
  return canvasTexture(T, 'tolex', 64, (g, n) => { g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); for (let i = 0; i < 700; i += 1) { const v = 90 + Math.floor(Math.random() * 110); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * n, Math.random() * n, 2, 2); } }, 6);
}
function metalMesh(T) {
  return canvasTexture(T, 'micmesh', 32, (g, n) => {
    g.fillStyle = '#555'; g.fillRect(0,0,n,n);
    g.strokeStyle = '#c5c5c5'; g.lineWidth = 1.5;
    for(let i=-n;i<n*2;i+=4) {g.beginPath();g.moveTo(i,0);g.lineTo(i+n,n);g.stroke();g.beginPath();g.moveTo(i,0);g.lineTo(i-n,n);g.stroke();}
  }, 4);
}
function weave(T) {
  return canvasTexture(T, 'weave', 32, (g, n) => { g.fillStyle = '#777'; g.fillRect(0, 0, n, n); for (let y = 0; y < n; y += 4) for (let x = 0; x < n; x += 4) { g.fillStyle = ((x + y) / 4) % 2 ? '#aaa' : '#555'; g.fillRect(x, y, 4, 4); } }, 10);
}

export function MATS(T) {
  if (cache.has(T)) return cache.get(T);
  const std = (color, roughness, metalness = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const phys = (color, roughness, metalness, extra) => new T.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });
  const m = {
    micGrille: std('#b6b7b8', 0.65, 0.55, { map: metalMesh(T), bumpMap: metalMesh(T), bumpScale: 0.008 }),
    chrome: std('#e4e8ee', 0.32, 0.55),
    steelBrushed: std('#a3acb6', 0.45, 0.55),
    blackHardware: std('#24272c', 0.5, 0.4),
    // cymbals: brass with a satin, directional sheen (anisotropy is ignored where unsupported)
    cymbal: phys('#d9a93f', 0.38, 0.55, { emissive: '#3a2a08', side: T.DoubleSide }),
    cymbalBell: phys('#e8bb55', 0.3, 0.55, { emissive: '#3a2a08', side: T.DoubleSide }),
    wrapSparkle: phys('#7b1d1d', 0.32, 0.1, { clearcoat: 1, clearcoatRoughness: 0.12 }),
    wrapBlack: phys('#15161a', 0.3, 0.1, { clearcoat: 1, clearcoatRoughness: 0.12 }),
    drumHead: std('#f3efe6', 0.65, 0, { side: T.DoubleSide }),
    drumHeadCoated: std('#e8e3d6', 0.85, 0, { side: T.DoubleSide }),
    rubber: std('#17181a', 0.95),
    seatVinyl: std('#1c1c1f', 0.6, 0, { side: T.DoubleSide }),
    pianoBlack: phys('#0d0e11', 0.2, 0.05, { clearcoat: 1, clearcoatRoughness: 0.08 }),
    plasticBody: std('#202328', 0.55),
    panelBlack: std('#101216', 0.5),
    keyWhite: std('#f6f5f0', 0.45),
    keyBlack: std('#141518', 0.35),
    knob: std('#2a2d33', 0.5, 0.2),
    knobCap: std('#b9bec6', 0.4, 0.5),
    screen: new T.MeshBasicMaterial({ color: '#5fd0ff' }),
    ledRed: new T.MeshBasicMaterial({ color: '#ff3b30' }),
    cable: std('#0c0c0d', 0.9),
    tolex: std('#16171a', 0.88, 0, { bumpMap: bump(T, 'tolex'), bumpScale: 0.007 }),
    tolexTweed: std('#b89a5a', 0.9, 0, { bumpMap: bump(T, 'tolex'), bumpScale: 0.007 }),
    grille: std('#2a2521', 0.95, 0, { map: weave(T), bumpMap: weave(T), bumpScale: 0.004 }),
    grilleSilver: std('#b9b9b2', 0.9, 0, { map: weave(T) }),
    aluminium: std('#c5c9cf', 0.35, 0.6),
    jewel: new T.MeshBasicMaterial({ color: '#ff5a36' }),
    xlrBlack: std('#0c0d0f', 0.4, 0.6),
    woodSpruce: phys('#d8b878', 0.45, 0, { clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    woodMaple: phys('#c88a3f', 0.4, 0, { clearcoat: 0.9, clearcoatRoughness: 0.12 }),
    woodDark: phys('#4a2a16', 0.45, 0, { clearcoat: 0.7, clearcoatRoughness: 0.15 }),
    woodRose: phys('#3b1f14', 0.5, 0),
    woodPlain: std('#b98a4e', 0.7),
    sunburst: phys('#b4531d', 0.35, 0.05, { clearcoat: 1, clearcoatRoughness: 0.1 }),
    guitarRed: phys('#a3171c', 0.3, 0.1, { clearcoat: 1, clearcoatRoughness: 0.08 }),
    guitarBlue: phys('#1f4f9c', 0.3, 0.1, { clearcoat: 1, clearcoatRoughness: 0.08 }),
    guitarCream: phys('#efe4c4', 0.35, 0.05, { clearcoat: 1, clearcoatRoughness: 0.1 }),
    guitarBlack: phys('#101114', 0.3, 0.1, { clearcoat: 1, clearcoatRoughness: 0.08 }),
    pickguard: std('#f4f2ec', 0.4),
    string: std('#d8d8d4', 0.3, 0.8),
    fretboard: std('#2b1a10', 0.55),
    brassLacquer: phys('#d8a838', 0.25, 0.6, { clearcoat: 1, clearcoatRoughness: 0.06, emissive: '#3a2a08' }),
    silverPlate: phys('#d5d9de', 0.25, 0.6, { clearcoat: 0.6 }),
    copper: phys('#b8693f', 0.3, 0.6, { clearcoat: 0.7 }),
    gold: phys('#e0b13f', 0.3, 0.6),
    keyPearl: std('#eeeae0', 0.3, 0.2),
    carpet: std('#1f232c', 1.0),
    skirt: std('#0e1015', 1.0),
    deckPaint: std('#2a2d34', 0.85),
    trim: std('#7d858f', 0.4, 0.6),
    gripTape: std('#15161a', 1.0),
    hazard: std('#e8c518', 0.7),
    footplate: std('#8a929b', 0.4, 0.5),
  };
  cache.set(T, m);
  return m;
}
