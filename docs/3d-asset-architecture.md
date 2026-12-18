# Stage asset 3D architecture (instruments, backline, staging)

Based on the "3D Modeling Architecture & Asset Structure" blueprint. Written to fit the current app: plain three.js (no R3F), the model modal in `src/components/StagePlot3DModal.jsx`, procedural builders in `src/lib/stagePlot3dModels.js` (`kit(T, perFoot)` helper, `buildInstrumentModel`), icon ids in `stagePlotIcons.js`. Everything below works as a drop-in next to that; an R3F note is at the end of §2.

## 0. Rules every asset follows (from the blueprint's left column)

| Blueprint item | Rule in our code |
|---|---|
| Pivot at stage-floor contact 0,0,0 | Root `Group` origin is the centre of the footprint **on the floor**. +Y up, front of the instrument faces **+Z**. Units are **feet** inside the asset; the scene multiplies by `perFoot`. `buildInstrumentModel` already places the group at `item.base`. |
| Collider / footprint bounds | Root `userData.footprint = {w, d, h}` (feet). Used for hit-testing, overlap search and the plain-block fallback. |
| Structural rigging | Child group `RIG_*` (stands, legs, joints, risers frames). |
| Component meshes | One child group per customisable part (`BODY`, `SHELLS`, `HEAD_*`…) so colour/finish can be swapped per part. |
| PBR layering | Materials come from a shared library (§2.2), never per-mesh ad-hoc colours. |
| Cable & utility attachments | Empty `Object3D` anchors named `CBL_OUT_*` / `CBL_IN_*` / `PWR_IN` (§2.3). Cables are drawn by the app between anchors, not baked in. |
| LOD hierarchy | `THREE.LOD` with LOD0/1/2 children (§3). |

### Naming convention (also the glTF node names)

```
<ASSET_ID>                      root, origin on floor      e.g. drum-kit-5pc
  LOD0 | LOD1 | LOD2            only if the asset has LODs
    BODY / SHELLS / HW_*        component groups (HW = hardware, RIG = stands)
      <part>_<variant>          meshes, e.g. SHELL_kick, LUG_01, CYM_crash_L
  ANCHOR_*                      empties: CBL_OUT_xlr_1, PWR_IN, MIC_clip_snare
```

Prefix meaning: `BODY_` shells and cabinets, `HW_` hardware (lugs, hoops, rims), `RIG_` stands and frames, `CTRL_` knobs/keys/pedals, `ANCHOR_` empties, `COL_` invisible collider.

## 1. Schema per asset category

Each asset is described by a JSON manifest (`public/models/manifest.json` or a DB row), and optionally backed by a `.glb`. If no `.glb` exists, `builder` names the procedural builder to use, so we can migrate one asset at a time.

### 1.1 Common manifest

```jsonc
{
  "id": "drum-kit-5pc",              // must equal the stage plot iconId (saved plots reference it)
  "category": "drums",               // drums | keys | amps | strings | brass | staging | audio
  "builder": "drumKit",              // procedural fallback in stagePlot3dModels.js
  "glb": "models/drum-kit-5pc.glb",  // optional; preferred when present
  "footprintFt": { "w": 6, "d": 5, "h": 4.5 },
  "front": "+z",
  "lods": [ { "node": "LOD0", "maxDistFt": 25, "tris": 30000 },
            { "node": "LOD1", "maxDistFt": 80, "tris": 7000 },
            { "node": "LOD2", "maxDistFt": 9999, "tris": 1500 } ],
  "parts": {                         // swappable finishes
    "SHELLS": { "material": "wrap_sparkle", "options": ["wrap_black", "wrap_red", "wrap_natural"] },
    "HW":     { "material": "chrome" }
  },
  "anchors": [ { "name": "MIC_clip_kick", "type": "mic", "pos": [0, 1.0, 0.6] } ],
  "cables": [ { "from": "CBL_OUT_xlr_1", "kind": "xlr" } ]
}
```

### 1.2 Drums & percussion

```
drum-kit-5pc
 ├ RIG_rack              double-braced tubular legs, tom arms, memory locks
 ├ BODY_kick             shell cylinder (r 0.95 ft, d 1.5 ft), hoops, claw hooks ×16, tension rods, spurs, front head + logo
 ├ BODY_snare            shell, 8 lugs, snare wires, strainer, stand basket
 ├ BODY_tom_1/2          shell, 6–8 lugs each, mount bracket
 ├ BODY_floor_tom        shell, 3 legs with brackets
 ├ HW_hihat              2 cymbals, pull rod, clutch, tripod, pedal + footplate
 ├ HW_cymbals            crash_L, crash_R, ride, splash (aniso brass, lathed ring + bell), boom stands w/ wing nuts
 ├ HW_pedals             kick pedal (footplate, beater, chain drive)
 ├ RIG_throne            round seat, threaded post, tripod
 ├ ANCHOR_MIC_clip_*     kick, snare, toms, hat, OH_L/OH_R
 └ COL_bounds
```
Mics are separate assets (`mic-*`) positioned by anchors, so an input list can add/remove them.
Congas / bongos / cajon / djembe follow the same pattern with `BODY_shell`, `HW_rim`, `HW_tuning_lugs`, `RIG_stand`.

### 1.3 Keyboards & pianos

```
keyboard-double-stack
 ├ RIG_stand             Z- or X-frame (tube 0.06 ft), 2 tiers, locking knobs, rubber feet
 ├ BODY_upper / BODY_lower
 │    ├ CTRL_keys        instanced white keys ×61/76/88, instanced black keys (2 meshes, InstancedMesh)
 │    ├ CTRL_wheels      pitch + mod
 │    ├ CTRL_panel       knobs, sliders, buttons, display (emissive)
 │    └ ANCHOR_CBL_OUT_L / _R / MIDI / PWR_IN   rear jack field
 ├ CTRL_pedals           sustain, expression (own assets or children)
 ├ HW_cable_loom         splines between ANCHORs (generated at runtime)
 └ COL_bounds
grand-piano: BODY_case (satin black), RIG_lid (prop stick), CTRL_keybed, HW_pedal_lyre, RIG_legs ×3 with casters, RIG_bench.
```

### 1.4 Guitar & bass amps and rigs

```
amp-stack-4x12
 ├ BODY_cab             plywood box, tolex (normal+roughness), corner protectors, handle, feet/casters
 ├ BODY_grille          basketweave cloth (alpha-tested texture), piping
 ├ BODY_speakers        cone + dustcap behind the cloth (only LOD0)
 ├ BODY_head            chassis, tolex, front panel (aluminium), CTRL_knobs ×N (instanced), toggle switches, jewel lamp (emissive)
 ├ ANCHOR_PWR_IN, SPK_OUT, CBL_IN_instrument
 └ COL_bounds
guitar-electric-on-stand: BODY_guitar (body, neck, headstock, tuners, pickups, bridge, strings = line/tube), RIG_stand (folding tripod yoke).
bass-guitar: same with 4/5 strings, longer neck.
```

### 1.5 Stringed, orchestral, brass, winds

```
cello / upright-bass: BODY (curved top/back, f-holes, bridge, tailpiece, scroll, pegbox, endpin), RIG_floor_stand
acoustic-guitar: BODY (body + soundhole + bridge), RIG_stand
saxophone / trumpet / trombone: lathed tube profiles (LatheGeometry) for bore, bell, bows; keys/valves as instanced cylinders; RIG_stand (peg stand)
```
Brass uses `lacquer` (clearcoat) or `brass` (anisotropic metal); wood uses `wood_*` with clearcoat.

### 1.6 Staging infrastructure

```
riser-modular (parametric 4×4, 4×8, 8×8; height 8"–4')
 ├ BODY_deck             plywood with carpet/black-paint texture, edge trim
 ├ RIG_legs / RIG_bracing  adjustable legs, cross-braces (hidden by skirt)
 ├ BODY_skirt            velour pleated skirting (normal map), per-side toggle
 ├ RIG_stairs            stair unit (rise matched to riser height), handrail
 └ COL_bounds
music-stand: RIG_tripod, tube, BODY_desk (perforated), folding hinge
boom-stand-weighted: RIG_tripod, boom arm, counterweight (BODY_weight), mic clip anchor
di-box: BODY_case (powder-coat), CTRL_xlr (in/out), CTRL_switch, ANCHOR_CBL_IN/OUT
floor-wedge: BODY_cab (angled, plywood+paint), BODY_grille (perforated steel), handle, ANCHOR_SPK_IN
```
Risers/skirt/stairs stay **procedural** (size is user-defined) but use the same materials and naming.

## 2. Three.js implementation template

### 2.1 Shape of an asset module (matches `buildInstrumentModel` signature)

```js
// src/lib/models/drumKit.js
import { MATS } from './materials.js';
import { anchor, finishAsset, instancedRing } from './assetKit.js';

// s = { w, d, h (feet), iconId, options }   T = THREE   f = units per foot
export function drumKit(T, s, f = 1) {
  const root = new T.Group();
  root.name = s.iconId || 'drum-kit-5pc';
  const M = MATS(T);                     // shared, cached PBR materials
  const lod0 = new T.Group(); lod0.name = 'LOD0';

  // ── kick (shell lies on its side; origin sits ON the floor) ──
  const kick = new T.Group(); kick.name = 'BODY_kick';
  const shell = new T.Mesh(new T.CylinderGeometry(0.95 * f, 0.95 * f, 1.5 * f, 48, 1, true), M.wrapSparkle);
  shell.rotation.x = Math.PI / 2; shell.name = 'SHELL_kick';
  const head = new T.Mesh(new T.CircleGeometry(0.93 * f, 48), M.drumHead);
  head.position.z = 0.76 * f; head.name = 'HEAD_kick_front';
  const hoop = new T.Mesh(new T.TorusGeometry(0.95 * f, 0.03 * f, 8, 48), M.chrome);
  hoop.position.z = 0.75 * f;
  kick.add(shell, head, hoop);
  instancedRing(T, kick, { count: 16, radius: 0.98 * f, z: 0.7 * f, geometry: new T.CylinderGeometry(0.02 * f, 0.02 * f, 0.18 * f, 8), material: M.chrome, name: 'HW_tension_rods' });
  kick.position.set(0, 0.97 * f, 0);                    // radius + spur clearance → rests on floor
  lod0.add(kick);

  // ── rack tom on a RIG arm ──
  lod0.add(tom(T, M, f, { x: -0.7, z: -0.9, y: 2.4, r: 0.55, d: 0.5 }));
  lod0.add(tom(T, M, f, { x: 0.7, z: -0.9, y: 2.4, r: 0.6, d: 0.55 }));

  // ── hardware: stands built from lathe/tube, reused ──
  lod0.add(cymbalOnBoom(T, M, f, { x: -2.2, z: -0.6, h: 4.6, r: 0.8, name: 'HW_crash_L' }));
  lod0.add(hiHat(T, M, f, { x: -1.9, z: 0.9 }));

  // ── anchors (cable + mic endpoints) ──
  lod0.add(anchor(T, 'MIC_clip_kick', 0, 0.9 * f, 0.9 * f, { type: 'mic' }));
  lod0.add(anchor(T, 'MIC_clip_snare', -0.9 * f, 1.4 * f, 0.7 * f, { type: 'mic' }));

  root.add(lod0);
  // lower LODs are baked meshes in the .glb; procedurally we just reuse LOD0 with fewer segments (see finishAsset)
  return finishAsset(T, root, { footprint: { w: s.w, d: s.d, h: s.h }, castShadow: true });
}
```

### 2.2 Shared PBR material library

```js
// src/lib/models/materials.js
let cache;
export const MATS = (T) => cache ||= {
  chrome:       new T.MeshStandardMaterial({ color: '#d8dde3', metalness: 1.0, roughness: 0.18 }),
  steelBrushed: new T.MeshStandardMaterial({ color: '#9aa3ad', metalness: 1.0, roughness: 0.45 }),
  brass:        new T.MeshPhysicalMaterial({ color: '#d9a441', metalness: 1.0, roughness: 0.28, anisotropy: 0.8 }),   // cymbals
  lacquerBrass: new T.MeshPhysicalMaterial({ color: '#d4a63a', metalness: 0.9, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
  wrapSparkle:  new T.MeshPhysicalMaterial({ color: '#7a1f1f', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 }),
  drumHead:     new T.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.7, side: T.DoubleSide }),
  tolex:        new T.MeshStandardMaterial({ color: '#16181b', roughness: 0.85, metalness: 0 }),  // + normalMap tolex_n.jpg
  grille:       new T.MeshStandardMaterial({ color: '#2b2622', roughness: 0.95, transparent: false }), // + map basketweave.jpg
  woodGloss:    new T.MeshPhysicalMaterial({ color: '#8a4b22', roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
  pianoBlack:   new T.MeshPhysicalMaterial({ color: '#0b0b0d', roughness: 0.15, clearcoat: 1 }),
  keyWhite:     new T.MeshStandardMaterial({ color: '#f5f5f2', roughness: 0.5 }),
  keyBlack:     new T.MeshStandardMaterial({ color: '#17171a', roughness: 0.4 }),
  rubber:       new T.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.95 }),
  carpet:       new T.MeshStandardMaterial({ color: '#1f2430', roughness: 1.0 }),   // + carpet_n.jpg
  velour:       new T.MeshStandardMaterial({ color: '#0f1117', roughness: 1.0 }),
  screen:       new T.MeshBasicMaterial({ color: '#5fd0ff' }),                       // emissive-looking, no lighting
};
```
Texture maps are 1k–2k KTX2 (see §3). One material instance per type → the renderer batches state changes.

### 2.3 Helpers: anchors, instancing, finish

```js
// src/lib/models/assetKit.js
export function anchor(T, name, x, y, z, data = {}) {
  const o = new T.Object3D(); o.name = `ANCHOR_${name}`; o.position.set(x, y, z); o.userData.anchor = data; return o;
}
export function instancedRing(T, parent, { count, radius, z, geometry, material, name }) {
  const mesh = new T.InstancedMesh(geometry, material, count); mesh.name = name;
  const m = new T.Matrix4();
  for (let i = 0; i < count; i += 1) { const a = (i / count) * Math.PI * 2;
    m.compose(new T.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z), new T.Quaternion(), new T.Vector3(1, 1, 1)); mesh.setMatrixAt(i, m); }
  parent.add(mesh); return mesh;
}
export function finishAsset(T, root, { footprint, castShadow }) {
  root.userData.footprint = footprint;
  root.traverse((n) => { if (n.isMesh) { n.castShadow = castShadow; n.receiveShadow = true; } });
  // re-seat on the floor: lowest point of the model goes to y = 0
  const box = new T.Box3().setFromObject(root); root.position.y -= box.min.y;
  return root;
}
// Cable endpoints → CatmullRom tube between two anchors (run by the scene, not baked into the model)
export function cableBetween(T, a, b, { sag = 0.25, radius = 0.012, color = '#111' } = {}) {
  const p1 = a.getWorldPosition(new T.Vector3()), p2 = b.getWorldPosition(new T.Vector3());
  const mid = p1.clone().lerp(p2, 0.5); mid.y = Math.max(0.02, Math.min(p1.y, p2.y) - sag);
  return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([p1, mid, p2]), 24, radius, 6), new T.MeshStandardMaterial({ color, roughness: 0.9 }));
}
```

### 2.4 Double keyboard stack skeleton (same pattern)

```js
export function keyboardDoubleStack(T, s, f = 1) {
  const M = MATS(T), root = new T.Group(); root.name = s.iconId;
  const rig = new T.Group(); rig.name = 'RIG_stand';
  // Z/X frame: 4 tubes crossing, tier rails at y=2.2ft and 3.3ft, locking knobs at joints
  // ... tube(a, b, radius, M.steelBrushed) helper using CylinderGeometry aligned between 2 points
  const tier = (y, name) => {
    const g = new T.Group(); g.name = name; g.position.y = y * f;
    g.add(mesh(new T.BoxGeometry(3.4 * f, 0.22 * f, 1.0 * f), M.pianoBlack));            // chassis
    const whites = new T.InstancedMesh(new T.BoxGeometry(0.085 * f, 0.08 * f, 0.5 * f), M.keyWhite, 61); whites.name = 'CTRL_keys_white';
    const blacks = new T.InstancedMesh(new T.BoxGeometry(0.05 * f, 0.1 * f, 0.3 * f), M.keyBlack, 36);   blacks.name = 'CTRL_keys_black';
    // set matrices along X; skip black keys where E–F and B–C
    g.add(whites, blacks);
    g.add(anchor(T, 'CBL_OUT_L', -1.4 * f, 0.1 * f, -0.5 * f), anchor(T, 'CBL_OUT_R', -1.2 * f, 0.1 * f, -0.5 * f), anchor(T, 'PWR_IN', 1.5 * f, 0.1 * f, -0.5 * f));
    return g;
  };
  root.add(rig, tier(2.2, 'BODY_lower'), tier(3.3, 'BODY_upper'));
  return finishAsset(T, root, { footprint: { w: s.w, d: s.d, h: s.h }, castShadow: true });
}
```

### 2.5 Registering in the existing code

In `stagePlot3dModels.js` the `matchers` list maps `iconId` regex → builder. Add (keeping the procedural builders as fallback):

```js
[/^drum-kit/, (k, s) => k.group.add(drumKit(k.T, s, k.f))],
[/^keyboard-double/, (k, s) => k.group.add(keyboardDoubleStack(k.T, s, k.f))],
```
and in `buildInstrumentModel`, before the matcher lookup, try the glTF cache (§3.4). No scene code changes: the modal already positions the returned group at the item base and rotates by `item.rotation`.

**R3F version:** the same builders can be wrapped as `<primitive object={drumKit(THREE, s)} />`, or authored as JSX components (`<group name="BODY_kick">…</group>`) using `useGLTF` with `nodes`/`materials`. Keep node names identical so the manifest works either way. (The app doesn't use R3F today; adding it only for models isn't necessary.)

## 3. Pipeline: Blender → glTF → three.js

### 3.1 Authoring in Blender (per asset)
1. **Reference scale:** work in metres, 1 Blender unit = 1 m (a 22" kick ≈ 0.56 m). Set scene unit scale 1. Apply scale (Ctrl+A → All Transforms) on every object.
2. **Pivot:** place the asset root Empty at world origin; model sits on Z=0 (Blender) so it lands on Y=0 in glTF. Front faces −Y in Blender (exports as +Z).
3. **Hierarchy & names:** follow §0 naming. One mesh per material per component; keep stands under `RIG_`, mics/cables as `ANCHOR_` empties (plain axes, size 0.05).
4. **Colliders:** add `COL_bounds` as a box named so, hidden, `Display As: Wire`; the exporter skips nothing, the loader reads and removes it.
5. **High → low poly:** model detail in a `_HIGH` collection (subdivision, bevels, lug detail), retopo/decimate into `LOD0`; make LOD1/LOD2 by Decimate (collapse, ratio 0.25 / 0.06) or by removing small parts (lugs, tension rods, screws). Targets from the blueprint: **LOD0 ≤ 15–30k tris (hero), LOD1 ≈ 5–8k, LOD2 ≈ 1.5k.** Most backline assets can be much lighter (amp 3–6k, DI box 500).
6. **Bake:** bake normal maps (and AO into the ORM green/red channels) from `_HIGH` to `LOD0` with a cage; reuse tileable normal maps for tolex, carpet, basketweave instead of baking per asset.
7. **Materials:** Principled BSDF only, using these slots → glTF: Base Color, **ORM** packed texture (R = AO, G = Roughness, B = Metallic), Normal, Emission. Name materials exactly like the library keys (`chrome`, `tolex`, `grille`…). Extensions allowed: `KHR_materials_clearcoat` (lacquer/gloss), `KHR_materials_anisotropy` (cymbals/brass), `KHR_materials_emissive_strength`.
8. **UVs:** 0–1, no overlap for baked parts; tileable materials may overlap. Texel density about 512 px/m for hardware, 1k for hero bodies.

### 3.2 Export
- Blender glTF 2.0 exporter: **Format: glTF Binary (.glb)**; Include: Selected objects → only the asset collection; Transform: +Y up; Mesh: Apply Modifiers, Normals, Tangents on; Compression: **off** (we compress in the next step); Animation: off (drum pedals/lids can add small clips later).
- Name file `<iconId>.glb` so it maps 1:1 to the saved-plot icon id.

### 3.3 Optimise (CI step, `npm run models:build`)
```
npx gltf-transform optimize in/x.glb out/x.glb \
   --compress meshopt --texture-compress webp --texture-size 1024
npx gltf-transform dedup / prune / instance   # merge identical lugs, cymbals, knobs (EXT_mesh_gpu_instancing)
```
Budgets: ≤ 300 KB per instrument asset, ≤ 1 MB hero, textures 1k (2k only for pianos/hero). A shared `textures/` atlas for tolex, carpet, grille, wood keeps repeat assets cheap. Validate with `npx gltf-validator`.

Generate LODs as separate nodes in one file (`LOD0/LOD1/LOD2`) or run `gltf-transform simplify --ratio 0.25 --error 0.001` for LOD1/2.

### 3.4 Loading in the app
```js
// src/lib/models/assetLoader.js
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

const cache = new Map();
export async function loadAsset(T, renderer, manifest) {
  if (cache.has(manifest.id)) return cache.get(manifest.id).clone(true);   // share geometry/materials, clone graph
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .setKTX2Loader(new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer));
  const gltf = await loader.loadAsync(manifest.glb);
  const root = gltf.scene; root.name = manifest.id;
  const col = root.getObjectByName('COL_bounds'); if (col) col.removeFromParent();
  root.userData = { footprint: manifest.footprintFt, anchors: collectAnchors(root) };
  cache.set(manifest.id, root);
  return root.clone(true);
}
const collectAnchors = (root) => { const a = {}; root.traverse((n) => n.name.startsWith('ANCHOR_') && (a[n.name.slice(7)] = n)); return a; };
```
- **Wiring:** the modal builds models synchronously today. Do this in two steps: (1) place the procedural model immediately (current behaviour); (2) if `manifest.glb` exists, `loadAsset(...)` then swap the group's children and call `handle.render()`. This keeps the 3D view instant and never blocks on network.
- **Scaling to the item's size:** assets are authored at the manifest `footprintFt`. Scale uniformly to the item's width (never non-uniform for instruments), non-uniform only for parametric assets (risers).
- **LOD:** wrap in `THREE.LOD`, `lod.addLevel(node, distance)` using manifest distances × perFoot; call `lod.update(camera)` in the render loop (cheap). Plots with >40 items: force LOD1 beyond 25 ft, use `InstancedMesh` for repeated items (identical wedges, music stands, chairs).
- **Selection/labels:** unchanged — they use the group position and `userData.footprint.h`.
- **Cables:** after all items are loaded, connect anchors (`CBL_OUT_*` → nearest `CBL_IN_*` on the stage box / DI) with `cableBetween` (see §2.3); update on drag.
- **Fallback:** if the glb 404s or fails, keep the procedural model. The plain block remains the last resort.

### 3.5 Suggested order of work
1. Create `materials.js`, `assetKit.js`, manifest schema + loader (1–2 days).
2. Rebuild **drum kit** and **double keyboard stack** as hero assets (procedural first, validates the schema) — highest user visibility.
3. Amps (cab + head + grille/tolex textures), then wedges/DI/music stand/boom stand.
4. Strings/brass (lathe-based), then riser skirting and stairs.
5. glb export pipeline and LODs for assets that need more than procedural detail (cello, sax, grand piano).
6. Interactive rigging later: pedals/lids as small animation clips, cable drag handles on anchors.

### 3.6 Acceptance checklist per asset
- Root origin on floor; `footprint` matches the real bounding box ±2%.
- Front faces +Z; Y up; units feet after loading.
- Node names follow §0; materials only from the library.
- Triangle counts within LOD budget; file size within budget.
- Loads in the modal, rotates/scales with the item, label sits above `footprint.h`.
- Unit test: every `iconId` that has a manifest builds (extend `server/test/stagePlot3dModels.test.js`).
