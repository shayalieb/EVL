// Shared PBR materials for the detailed stage assets. One instance per type (per three.js namespace) so the renderer
// batches state changes; assets pick materials by key and never make ad-hoc colours.
const cache = new WeakMap();

export function MATS(T) {
  if (cache.has(T)) return cache.get(T);
  const std = (color, roughness, metalness = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const phys = (color, roughness, metalness, extra) => new T.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });
  const m = {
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
    footplate: std('#8a929b', 0.4, 0.5),
  };
  cache.set(T, m);
  return m;
}
