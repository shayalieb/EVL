// The instrument / gear icons from the production icon sheet (sections 1-10), as registry entries. Where an icon
// already existed under the same id it is redrawn in place (saved plots keep working); the rest are new. Each
// row is [id, label, drawer, drawer options, size in feet?]. `SHEET_MODEL_ALIAS` says which existing 3D model an
// id uses (new ids reuse the nearest model, so every icon renders in 3D).
import { draw, wrap, COL } from './sheetDrawers.js';

const C = COL;
export const SHEET_CATEGORIES = [
  'Drums & Kits', 'Percussion & Mallets', 'Keyboards & Pianos', 'Guitar & Bass Amps', 'Electric & Bass Guitars',
  'Acoustic & Strings', 'Woodwinds', 'Brass', 'Audio & Stage Infrastructure', 'Accessories & Utilities',
];

const R = (cat, rows) => rows.map(([id, label, drawer, opts, size]) => ({ id, label, category: cat, drawer, opts: opts || {}, size }));

const SECTIONS = [
  ...R('Drums & Kits', [
    ['drum-kit', 'Drum Kit (5-Piece)', 'kit', { c: C.red }, [6, 6]], ['drum-kit-7pc', 'Drum Kit (7-Piece)', 'kit', { toms: 4, floor: 2, c: C.red }, [7, 6]],
    ['drum-kit-blue', 'Drum Kit (5-Piece, Blue)', 'kit', { c: C.blue }, [6, 6]], ['drum-kit-double-bass', 'Drum Kit (Double Bass)', 'kit', { c: C.blue, double: 1, toms: 3 }, [7, 6]],
    ['drum-kit-electronic', 'Electronic Drum Kit', 'kit', { electric: 1 }, [6, 5]], ['drum-riser', 'Drum Riser', 'riser', {}, [8, 8]],
    ['snare-drum', 'Snare Drum', 'snare', {}, [1.2, 1.2]], ['kick-drum', 'Bass Drum (Kick)', 'kickFront', {}, [2, 1.5]],
    ['tom-drum', 'Rack Tom', 'tom', { legs: 0 }, [1.1, 1.1]], ['floor-tom', 'Floor Tom', 'tom', { legs: 1, c: C.red }, [1.6, 1.6]],
    ['cymbal-stand', 'Cymbal on Stand', 'cymbalStand', {}, [1.5, 1.5]], ['cymbal-crash', 'Crash Cymbal', 'cymbal', { r: 26 }, [1.5, 1.5]],
    ['cymbal-ride', 'Ride Cymbal', 'cymbal', { r: 28, c: C.brass }, [1.8, 1.8]], ['cymbal-splash', 'Splash Cymbal', 'cymbal', { r: 18 }, [1, 1]],
    ['cymbal-china', 'China Cymbal', 'china', {}, [1.4, 1.4]], ['cowbell', 'Cowbell', 'cowbell', {}, [0.6, 0.6]],
    ['pandeiro', 'Pandeiro', 'tambourine', {}, [0.8, 0.8]], ['wood-block', 'Wood Block', 'woodBlock', {}, [0.8, 0.5]],
    ['bar-chimes', 'Bar Chimes', 'chimes', {}, [1.5, 0.6]], ['tom-pair', 'Rack Toms (Pair)', 'tomPair', {}, [2.4, 1.2]],
    ['gong', 'Gong', 'gong', {}, [3, 1]], ['cajon', 'Cajon', 'cajon', {}, [1, 1]], ['djembe', 'Djembe', 'djembe', {}, [1.2, 1.2]],
    ['congas', 'Congas', 'conga', {}, [2.2, 1.2]], ['bongos', 'Bongos', 'bongo', {}, [1.3, 0.8]], ['timbales', 'Timbales', 'timbale', {}, [2, 1.2]],
    ['handpan', 'Handpan', 'handpan', {}, [1.5, 1.5]], ['shaker', 'Shaker', 'maraca', {}, [0.5, 0.5]], ['shaker-tube', 'Tube Shaker', 'tube', {}, [0.4, 0.4]],
    ['triangle', 'Triangle', 'triangle', {}, [0.7, 0.7]], ['marching-bass-drum', 'Marching Bass Drum', 'bigDrum', {}, [1.8, 1.2]],
    ['drum-throne', 'Drum Throne', 'throne', {}, [1.3, 1.3]], ['drum-rug', 'Drum Rug', 'rug', {}, [6, 5]], ['bass-drum-pedal', 'Bass Drum Pedal', 'pedal', {}, [0.5, 1]],
    ['double-bass-pedal', 'Double Bass Pedal', 'pedalDouble', {}, [1.2, 1]], ['stick-bag', 'Stick Bag', 'stickBag', {}, [0.8, 0.8]],
    ['sample-pad', 'Sample Pad', 'samplePad', {}, [1.5, 1]], ['practice-pad', 'Practice Pad', 'practicePad', {}, [1, 1]],
    ['drum-machine', 'Drum Machine', 'drumMachine', {}, [1.2, 1]], ['drum-shield', 'Drum Shield', 'shield', {}, [6, 0.5]],
  ]),
  ...R('Percussion & Mallets', [
    ['vibraphone', 'Vibraphone', 'mallets', { bars: 14, c: C.steel, tubes: true }, [4.5, 2.5]], ['marimba', 'Marimba', 'mallets', { bars: 14, c: C.wood, tubes: true }, [5, 2.5]],
    ['marimba-bass', 'Bass Marimba', 'mallets', { bars: 10, c: C.woodD, tubes: true, narrow: 1 }, [4, 2.5]], ['xylophone', 'Xylophone', 'mallets', { bars: 14, c: C.woodL, arch: 0, narrow: 1 }, [4, 2]],
    ['tubular-bells', 'Tubular Bells', 'tubular', {}, [5, 2]], ['timpani', 'Timpani (Pair)', 'timpaniPair', {}, [4, 2.5]], ['steel-pan', 'Steel Pan', 'steelPan', {}, [2.5, 2.5]],
    ['tam-tam', 'Tam-Tam (Gong Frame)', 'gong', {}, [3, 1]], ['hand-cymbals', 'Hand Cymbals (Pair)', 'handCymbals', {}, [1.3, 0.3]], ['shekere', 'Shekere', 'shekere', {}, [0.8, 0.8]],
    ['agogo-bells', 'Agogo Bells', 'agogo', {}, [0.8, 0.4]], ['cabasa', 'Cabasa', 'ratchet', {}, [0.8, 0.4]], ['guiro', 'Guiro', 'guiro', {}, [1.2, 0.5]],
    ['barrel-drum', 'Barrel Drum', 'barrel', {}, [1.5, 1.5]], ['gourd-rattle', 'Gourd Rattle', 'gourd', {}, [0.8, 0.8]], ['maracas', 'Maraca', 'maraca', {}, [0.4, 0.4]],
    ['frame-drum', 'Frame Drum', 'frameDrum', { edge: 1 }, [1.5, 1.5]], ['bodhran', 'Bodhran', 'frameDrum', { edge: 0 }, [1.6, 1.6]],
    ['darbuka', 'Darbuka', 'goblet', {}, [1, 1]], ['doumbek', 'Doumbek', 'goblet', { c: C.black }, [1, 1]],
    ['tambourine', 'Tambourine', 'tambourine', {}, [0.8, 0.8]], ['finger-cymbals', 'Finger Cymbals on Stand', 'fingerCymbals', {}, [1, 1]], ['mark-tree', 'Mark Tree', 'markTree', {}, [1.5, 0.5]],
    ['cowbell-rack', 'Cowbell Rack', 'cowbellRack', {}, [2, 1]], ['triangle-beater', 'Triangle & Beater', 'triangle', {}, [0.7, 0.7]], ['temple-blocks', 'Temple Blocks', 'templeBlock', {}, [2, 0.8]],
    ['claves', 'Claves', 'claves', {}, [0.5, 0.5]], ['maracas-pair', 'Maracas (Pair)', 'maracasPair', {}, [0.8, 0.5]], ['castanets', 'Castanets', 'castanets', {}, [0.5, 0.5]],
    ['mallet-beater', 'Mallet & Beater', 'beater', {}, [0.5, 0.5]], ['slapstick', 'Slapstick', 'woodBlock', {}, [0.8, 0.4]], ['stick-rack', 'Percussion Stick Rack', 'stickRack', {}, [1.5, 1]],
    ['octapad', 'Octapad', 'octapad', {}, [1.8, 1.2]], ['glockenspiel', 'Glockenspiel (Stand)', 'glockenspiel', {}, [3, 1.5]], ['box-drum', 'Box Drum', 'boxDrum', {}, [1.3, 1.3]],
    ['shaker-pair', 'Shakers (Pair)', 'shakerPair', {}, [0.8, 0.5]], ['concert-snare', 'Concert Snare', 'concertSnare', {}, [1.2, 1.2]], ['field-snare', 'Field Snare', 'fieldSnare', {}, [1.2, 1.2]],
  ]),
  ...R('Keyboards & Pianos', [
    ['grand-piano', 'Grand Piano', 'grandPiano', {}, [5, 6]], ['grand-piano-lid', 'Baby Grand Piano', 'grandPiano', { c: C.woodD, lid: false }, [4.8, 5.2]],
    ['upright-piano', 'Upright Piano', 'upright', {}, [5, 2]], ['organ', 'Organ (Drawbar)', 'organDrawer', {}, [4, 2.5]], ['leslie-cabinet', 'Rotary Speaker Cabinet', 'cabinet', { c: C.wood }, [2, 2]],
    ['keyboard-amp-cabinet', 'Keyboard Amp Cabinet', 'cabinet', { c: C.steel, grille: true }, [2, 1.5]], ['stage-piano', 'Stage Piano', 'spinet', { c: C.black }, [4.5, 1.8]],
    ['spinet-piano', 'Spinet Piano', 'spinet', {}, [4.5, 2]], ['harpsichord', 'Harpsichord', 'organDrawer', { c: C.woodL }, [3, 2]], ['keyboard', 'Keyboard (61-Key)', 'keyboard', { keys: 14, tall: 0 }, [3.8, 1.5]],
    ['synthesizer', 'Synthesizer', 'keyboard', { keys: 14, c: C.ink, panel: 1, tall: 1 }, [3.4, 1.6]], ['synth-88', 'Keyboard (88-Key)', 'stage88', {}, [4.6, 1.5]],
    ['synth-module', 'Synth Module', 'synthMod', {}, [2, 1.5]], ['keyboard-double-stack', 'Keyboard Double Stack', 'doubleStack', {}, [4.2, 2]], ['keyboard-triple-stack', 'Keyboard Stack (Tall)', 'doubleStack', {}, [4.2, 2]],
    ['keytar', 'Keytar', 'keytar', {}, [3, 1]], ['melodica', 'Melodica', 'melodica', {}, [1.5, 0.6]], ['accordion', 'Accordion', 'accordion', {}, [1.3, 1]],
    ['harmonium', 'Harmonium', 'harmonium', {}, [3, 1.8]], ['concertina', 'Concertina', 'harmoniumBox', {}, [1, 1]], ['digital-piano', 'Digital Piano', 'digitalPiano', {}, [4.5, 1.6]],
    ['workstation', 'Workstation Keyboard', 'keyboard', { keys: 16, tall: 1 }, [4, 1.7]], ['laptop-keys', 'Laptop (Playback)', 'laptop', {}, [1.2, 1]], ['rack-synth', 'Rack Synth', 'rackUnit', {}, [1.6, 1.4]],
    ['bells-organ', 'Pipe Organ Console', 'bellsOrgan', {}, [4, 3]], ['stomp-pedals', 'Organ Bass Pedals', 'pedalBoard', {}, [3, 1.5]], ['sustain-pedal', 'Sustain Pedal', 'sustainPedal', {}, [0.4, 0.8]],
    ['piano-bench', 'Piano Bench', 'benchPiano', {}, [3, 1.2]], ['keyboard-stand-x', 'Keyboard Stand (X)', 'keyStand', {}, [4, 1.5]], ['keyboard-stand-double', 'Keyboard Stand (Double)', 'keyStandDouble', {}, [4, 1.5]],
    ['keyboard-stand-lift', 'Keyboard Riser Stand', 'keyStandLift', {}, [4, 1.5]], ['tone-wheel-organ', 'Tone-Wheel Organ', 'toneWheel', {}, [4, 2.2]], ['reed-organ', 'Reed Organ', 'harmonium', {}, [3.5, 1.8]],
    ['toy-piano', 'Toy Piano', 'toyPiano', {}, [1.8, 1.4]], ['petite-grand', 'Petite Grand Piano', 'petitPiano', {}, [4, 4]], ['midi-controller', 'MIDI Controller', 'controller', {}, [2.5, 1.2]],
    ['keyboard-monitor', 'Keyboard Monitor', 'ampCube', {}, [1.5, 1.2]], ['microphone-pad', 'Vocal Pad Controller', 'cableMic', {}, [1, 1]], ['keyboard-combo-amp', 'Keyboard Combo Amp', 'ampBox', {}, [1.8, 1.4]],
  ]),
  ...R('Guitar & Bass Amps', [
    ['amp-head-tube', 'Amp Head (Tube)', 'ampHead', {}, [2.3, 1]], ['amp-head-line', 'Amp Head (Line 6 style)', 'ampHead', { c: C.ink }, [2.3, 1]], ['combo-amp-1x12', 'Combo Amp (1x12)', 'smallCombo', {}, [2, 0.9]],
    ['combo-amp-2x12', 'Combo Amp (2x12)', 'combo', { size: 1.1 }, [2.3, 1]], ['cab-4x12', 'Cabinet (4x12)', 'cab', { n: 4 }, [2.5, 1.2]], ['stack-half', 'Half Stack (Head + 4x12)', 'stack', {}, [2.5, 1.2]],
    ['stack-half-slant', 'Half Stack (Slant)', 'stackTop', {}, [2.5, 1.2]], ['amp-head-bass', 'Bass Amp Head', 'ampHead', { panel: C.steel }, [2.3, 1]], ['bass-combo', 'Bass Combo', 'combo', { c: C.ink }, [2, 1.2]],
    ['cab-4x10', 'Cabinet (4x10)', 'cab', { n: 4, c: C.ink }, [2.3, 1.2]], ['bass-combo-1x15', 'Bass Combo (1x15)', 'cab', { n: 1 }, [1.8, 1.4]], ['combo-1x12-black', 'Combo Amp (Black)', 'combo', { knobsOn: 1 }, [2, 1]],
    ['combo-tweed', 'Combo Amp (Tweed)', 'tweed', {}, [2, 1]], ['combo-tweed-large', 'Combo Amp (Blonde)', 'combo', { c: C.wood, cloth: C.woodD }, [2, 1]], ['bass-stack-small', 'Bass Head + Cab', 'stack', {}, [2, 1.2]],
    ['amp-head-vintage', 'Amp Head (Vintage)', 'ampHead', { c: C.ink, panel: C.cream }, [2.3, 1]], ['amp-head-rack', 'Rack Preamp', 'rackAmp', {}, [1.6, 1.4]], ['preamp-unit', 'Preamp Unit', 'headSmall', {}, [1.4, 0.8]],
    ['multi-effects', 'Multi-Effects Pedalboard', 'pedalboard', {}, [2, 1]], ['cab-1x12-open', 'Cabinet (1x12)', 'cab', { n: 1 }, [1.6, 1]], ['amp-modeler-floor', 'Modeling Amp Floor Unit', 'floorModeler', {}, [1.6, 0.9]],
    ['combo-monitor-angled', 'Angled Combo Monitor', 'monitorWedgeAmp', {}, [2, 1.2]], ['combo-on-stand', 'Combo on Stand', 'cabStand', {}, [1.8, 1.4]], ['amp-controller', 'Amp Switcher Unit', 'headSmall', { }, [1.4, 0.8]],
    ['bass-stack-tall', 'Bass Cabinet (Tall)', 'bassCab', {}, [1.8, 1.4]], ['cab-2x12-pair', 'Cabinets (2x12 Pair)', 'ampPair', {}, [4, 1.2]], ['cab-stack-quad', 'Cabinet Stack (Quad)', 'twoCab', {}, [3.2, 1.2]],
    ['cab-4x10-slant', 'Cabinet (Slant)', 'slantCab', {}, [2.3, 1.2]], ['amp-power-rack', 'Power Amp (Rack)', 'powerAmp', {}, [1.6, 1.4]], ['acoustic-amp', 'Acoustic Amp', 'combo', { c: C.wood, cloth: C.cream }, [1.8, 1]],
    ['small-practice-amp', 'Practice Amp', 'smallCombo', { }, [1.2, 0.8]], ['amp-cable-coil', 'Amp Cable', 'cableCoil', {}, [0.8, 0.8]], ['twin-reverb', 'Combo Amp (Twin)', 'twin', {}, [2.2, 1]],
    ['amp-power-brick', 'Power Brick', 'powerBrick', {}, [0.8, 0.8]], ['mini-amp', 'Mini Amp', 'smallCombo', {}, [1, 0.6]], ['dual-combo', 'Dual Speaker Combo', 'dualCombo', {}, [2.4, 1]],
    ['amp-instrument', 'Instrument Amp', 'ampInstrument', {}, [1.6, 1.2]], ['mixer-small', 'Small Mixer', 'mixerSmall', {}, [1.2, 1]], ['guitar-amp', 'Guitar Amp (Combo)', 'combo', { }, [2, 1]],
    ['bass-amp', 'Bass Amp (Combo)', 'combo', { c: C.ink }, [2, 1.2]], ['combo-amp', 'Combo Amp', 'smallCombo', {}, [2, 0.9]], ['keyboard-amp', 'Keyboard Amp', 'ampBox', {}, [1.8, 1.2]], ['bass-cabinet', 'Bass Cabinet', 'bassCab', {}, [2, 1.4]],
  ]),
];

const guitarRows = (cat, rows) => R(cat, rows.map(([id, label, shape, opts, size]) => [id, label, 'guitar', { shape, ...opts }, size]));
SECTIONS.push(
  ...guitarRows('Electric & Bass Guitars', [
    ['electric-guitar', 'Electric Guitar (Strat Style, Red)', 'strat', { c: C.red, guard: 1, pick: 3 }, [1, 3.4]], ['guitar-strat-cream', 'Electric Guitar (Strat Style, Cream)', 'strat', { c: C.cream, guard: 1, pick: 3 }, [1, 3.4]],
    ['guitar-strat-coral', 'Electric Guitar (Strat Style, Coral)', 'strat', { c: '#e8644e', guard: 1, pick: 3 }, [1, 3.4]], ['guitar-strat-burgundy', 'Electric Guitar (Burgundy)', 'strat', { c: '#7f1d2d', guard: 1, pick: 3 }, [1, 3.4]],
    ['guitar-dread-sunburst', 'Electric Guitar (Hollow, Sunburst)', 'hollow', { c: C.sunburst, hole: 0, pick: 2 }, [1.2, 3.4]], ['guitar-strat-red2', 'Electric Guitar (Red, Rosewood)', 'strat', { c: C.red, guard: 1, pick: 3, neck: C.woodD }, [1, 3.4]],
    ['guitar-strat-blue', 'Electric Guitar (Blue)', 'strat', { c: C.blue, guard: 1, pick: 3 }, [1, 3.4]], ['guitar-strat-navy', 'Electric Guitar (Navy)', 'strat', { c: '#2b3a67', guard: 1, pick: 3 }, [1, 3.4]],
    ['guitar-strat-cherry', 'Electric Guitar (Cherry)', 'strat', { c: '#a11d2a', guard: 1, pick: 3 }, [1, 3.4]], ['guitar-double-neck', 'Double-Neck Guitar', 'lp', { c: '#8a3b2a', double: 1, pick: 2 }, [1.2, 3.4]],
    ['guitar-flying-v', 'Flying V', 'vee', { c: C.red, pick: 2 }, [1.2, 3.6]], ['guitar-telecaster', 'Telecaster Style', 'tele', { c: C.woodL, guard: 1, pick: 2 }, [1, 3.4]],
    ['guitar-pbass-white', 'Bass (Precision Style)', 'bassBody', { c: C.white, guard: 1, neck: C.woodD, long: 1, pick: 2 }, [1.1, 4]], ['guitar-gold-top', 'Guitar (Gold Top)', 'lp', { c: C.gold, pick: 2 }, [1.1, 3.4]],
    ['guitar-lp-brown', 'Les Paul Style (Brown)', 'lp', { c: '#8a4b2a', pick: 2 }, [1.1, 3.4]], ['guitar-lp-red', 'Les Paul Style (Cherry)', 'lp', { c: '#8f2d1d', pick: 2 }, [1.1, 3.4]],
    ['guitar-lp-dark', 'Les Paul Style (Dark)', 'lp', { c: '#5b2a1d', pick: 2 }, [1.1, 3.4]], ['guitar-sg', 'SG Style', 'sg', { c: '#7a2a1f', pick: 2 }, [1.1, 3.4]],
    ['guitar-semi-hollow', 'Semi-Hollow Guitar', 'hollow', { c: C.orange, pick: 2 }, [1.2, 3.4]], ['guitar-archtop', 'Archtop Guitar', 'hollow', { c: C.sunburst, hole: 0, pick: 1 }, [1.3, 3.6]],
    ['guitar-baritone', 'Baritone Guitar', 'offset', { c: C.cream, pick: 2, long: 1 }, [1.1, 3.8]], ['guitar-offset', 'Offset Guitar (Jazzmaster Style)', 'offset', { c: C.sunburst, guard: 1, pick: 2 }, [1.1, 3.4]],
    ['bass-guitar', 'Bass Guitar (4-String)', 'bassBody', { c: C.blue, neck: C.woodD, long: 1, pick: 2 }, [1.1, 4]], ['bass-guitar-5', 'Bass Guitar (5-String)', 'bassBody', { c: C.black, long: 1, pick: 2 }, [1.1, 4]],
    ['bass-double-neck', 'Double-Neck Bass/Guitar', 'bassBody', { c: '#8a3b2a', double: 1, long: 1, pick: 2 }, [1.3, 4]], ['bass-short-scale', 'Short-Scale Bass', 'bassBody', { c: C.red, pick: 2 }, [1, 3.4]],
    ['bass-hollow', 'Hollow-Body Bass', 'bassHollow', { c: C.sunburst, pick: 1, long: 1 }, [1.2, 4]], ['bass-fretless', 'Fretless Bass', 'bassBody', { c: C.woodD, long: 1, pick: 2 }, [1.1, 4]],
    ['lap-steel', 'Lap Steel', 'lap', { c: C.woodL, neck: C.woodD, pick: 0 }, [0.8, 3]], ['guitar-stand-tripod', 'Guitar Stand (A-Frame)', 'strat', { stand: 'guitarStandA' }, [1, 1]],
    ['guitar-stand-fold', 'Guitar Stand (Folding)', 'strat', { stand: 'multiStand' }, [1, 1]], ['guitar-stand-hanger', 'Guitar Hanger', 'strat', { stand: 'hangerStand' }, [1, 1]], ['guitar-stand-rack', 'Guitar Rack', 'strat', { stand: 'guitarRack' }, [3, 1]],
  ]),
);

const BODIES = new Set(['strat', 'tele', 'lp', 'sg', 'vee', 'explorer', 'offset', 'hollow', 'acoustic', 'dread', 'classical', 'parlor', 'uke', 'bassBody', 'bassHollow', 'mando', 'banjo', 'lute', 'balalaika', 'dobro', 'lap']);
const sg = (cat, rows) => R(cat, rows.map(([id, label, shape, opts, size]) => (BODIES.has(shape) ? [id, label, 'guitar', { shape, ...opts }, size] : [id, label, shape, opts, size])));
SECTIONS.push(
  ...sg('Acoustic & Strings', [
    ['acoustic-guitar', 'Acoustic Guitar (Dreadnought)', 'dread', { c: C.sunburst, hole: 1 }, [1.3, 3.5]], ['guitar-acoustic-natural', 'Acoustic Guitar (Natural)', 'acoustic', { c: C.woodL, hole: 1 }, [1.3, 3.5]],
    ['guitar-classical', 'Classical Guitar', 'classical', { c: C.wood, hole: 1 }, [1.3, 3.5]], ['guitar-parlor', 'Parlor Guitar', 'parlor', { c: C.woodD, hole: 1 }, [1.2, 3.2]],
    ['guitar-12-string', '12-String Guitar', 'dread', { c: C.woodL, hole: 1, head: 2 }, [1.3, 3.6]], ['guitar-acoustic-electric', 'Acoustic-Electric Guitar', 'acoustic', { c: C.sunburst, hole: 1, pick: 1 }, [1.3, 3.5]],
    ['ukulele', 'Ukulele', 'uke', { c: C.wood, hole: 1 }, [0.8, 2]], ['mandolin', 'Mandolin', 'mando', { c: C.sunburst, hole: 1 }, [0.9, 2.2]],
    ['banjo', 'Banjo', 'banjo', { c: C.cream }, [1.2, 3]], ['lute', 'Lute', 'lute', { c: C.woodL, hole: 1 }, [1.2, 3]], ['balalaika', 'Balalaika', 'balalaika', { c: C.woodL, hole: 1 }, [1, 3]],
    ['dobro', 'Dobro (Resonator)', 'dobro', { c: C.steel }, [1.3, 3.4]], ['pedal-steel', 'Pedal Steel Guitar', 'lap', { c: C.cream, double: 1 }, [4, 1.8]],
    ['upright-bass', 'Upright Bass', 'bassHollow', { c: C.wood, tilt: 0, long: 1 }, [2, 6]], ['violin', 'Violin', 'violinOnly', {}, [1, 2]], ['viola', 'Viola', 'violinOnly', { c: C.woodD }, [1.1, 2.1]],
    ['cello', 'Cello', 'violinOnly', { c: C.woodD, big: 1 }, [1.6, 4.2]], ['harp', 'Concert Harp', 'harp', {}, [3, 6]], ['harp-lever', 'Lever Harp', 'harpLever', {}, [2, 4]],
    ['violin-bow', 'Bow', 'bow', {}, [0.3, 2.4]], ['bass-bow', 'Bass Bow', 'bow', { c: C.woodD }, [0.3, 2.4]], ['instrument-stand', 'Instrument Stand', 'instrumentStand', {}, [1.5, 1.5]],
    ['guitar-case', 'Guitar Case', 'guitarCase', {}, [1.3, 4]], ['guitar-stand-a', 'Guitar Stand (A)', 'guitarStandA', {}, [1.5, 1.5]], ['guitar-rack-multi', 'Guitar Rack (Multi)', 'guitarRack', {}, [4, 1.5]],
    ['guitar-hanger', 'Guitar Hanger', 'hangerStand', {}, [0.6, 0.6]], ['multi-stand', 'Multi-Instrument Stand', 'multiStand', {}, [3, 1.5]], 
  ]),
  ...R('Woodwinds', [
    ['flute', 'Flute', 'woodwind', { len: 1, keys: 7, d: 2.4 }, [0.4, 2]], ['piccolo', 'Piccolo', 'woodwind', { len: 0.62, keys: 4, d: 2.4 }, [0.3, 1.2]], ['clarinet', 'Clarinet', 'woodwind', { len: 0.85, c: C.black, keys: 6, bell: 1, reed: 1, d: 3.4 }, [0.4, 2]],
    ['bass-clarinet', 'Bass Clarinet', 'woodwind', { len: 0.9, c: C.black, keys: 6, bell: 1, reed: 1, d: 5 }, [0.6, 3]], ['oboe', 'Oboe', 'woodwind', { len: 0.8, c: C.woodD, keys: 7, bell: 1, reed: 1, d: 3 }, [0.4, 2]], ['english-horn', 'English Horn', 'woodwind', { len: 0.9, c: C.woodD, keys: 6, bell: 1, reed: 1, d: 3.6 }, [0.5, 2.6]],
    ['bassoon', 'Bassoon', 'bassoon', {}, [0.8, 4]], ['saxophone', 'Alto Saxophone', 'sax', {}, [1, 2.5]], ['sax-soprano', 'Soprano Saxophone', 'sax', { size: 0.55 }, [0.5, 2.2]],
    ['sax-tenor', 'Tenor Saxophone', 'sax', { size: 1.1 }, [1.2, 3]], ['sax-baritone', 'Baritone Saxophone', 'sax', { size: 1.2 }, [1.6, 3.4]], ['bagpipes', 'Bagpipes', 'bagpipe', {}, [1.5, 2.4]],
    ['panpipes', 'Pan Pipes', 'panpipes', {}, [1, 0.8]], ['harmonica', 'Harmonica', 'harmonica', {}, [0.6, 0.3]], ['tin-whistle', 'Tin Whistle', 'tinWhistle', {}, [0.3, 1]],
    ['recorder', 'Recorder', 'recorder', {}, [0.3, 1.2]], ['ocarina', 'Ocarina', 'ocarina', {}, [0.5, 0.4]], ['wind-case-open', 'Wind Instrument Case', 'caseOpen', {}, [1.2, 3]],
    ['reed-case', 'Reed Case', 'reedCase', {}, [0.5, 0.3]], ['mouthpiece', 'Mouthpiece', 'mouthpiece', {}, [0.3, 0.3]], ['neck-strap', 'Neck Strap', 'neckStrap', {}, [0.5, 0.5]],
    ['swab', 'Cleaning Swab', 'swabs', {}, [0.3, 1]], ['clarinet-stand', 'Clarinet Stand', 'clarinetStand', {}, [0.8, 0.8]], ['flute-peg', 'Flute Peg Stand', 'flutePeg', {}, [0.8, 0.8]],
    ['wind-peg-multi', 'Multi-Peg Stand', 'multiPeg', {}, [1.5, 0.8]], ['wind-mic-clip', 'Clip-On Wind Mic', 'micClip', {}, [0.3, 0.3]], ['reed-pad', 'Reed Pad', 'reedPad', {}, [0.3, 0.3]],
  ]),
  ...R('Brass', [
    ['trumpet', 'Trumpet', 'trumpet', {}, [0.6, 1.8]], ['cornet', 'Cornet', 'trumpet', { short: 1 }, [0.6, 1.5]], ['flugelhorn', 'Flugelhorn', 'trumpet', { wide: 1 }, [0.7, 1.7]],
    ['french-horn', 'French Horn', 'hornCoil', {}, [1.2, 1.2]], ['mellophone', 'Mellophone', 'hornCoil', { small: 1 }, [1, 1]], ['tuba', 'Tuba', 'tuba', {}, [1.8, 2.6]],
    ['euphonium', 'Euphonium', 'tuba', { small: 1 }, [1.5, 2.2]], ['sousaphone', 'Sousaphone', 'sousaphone', {}, [2.5, 3]], ['trombone', 'Trombone', 'trombone', {}, [0.6, 3]],
    ['bass-trombone', 'Bass Trombone', 'trombone', { big: 1 }, [0.7, 3.2]], ['trombone-mute', 'Trombone Mute', 'mute', {}, [0.4, 0.4]], ['mute-straight', 'Straight Mute', 'muteStraight', {}, [0.4, 0.4]],
    ['mute-cup', 'Cup Mute', 'muteBullet', {}, [0.4, 0.4]], ['mute-bell', 'Harmon Mute', 'muteBell', {}, [0.4, 0.4]], ['mute-plunger', 'Plunger Mute', 'mutePlunger', {}, [0.4, 0.4]],
    ['horn-stand', 'Horn Stand', 'hornStand', {}, [1, 1]], ['brass-tripod', 'Brass Tripod Stand', 'tripodStand', {}, [1.2, 1.2]], ['horn-stand-bell', 'Horn Stand (Bell)', 'hornStandBell', {}, [1, 1]],
    ['brass-gig-bag', 'Brass Gig Bag', 'gigBag', {}, [1.2, 2]], ['brass-bell-mic', 'Mic on Bell', 'micOnBell', {}, [0.5, 0.5]], ['brass-clip-mic', 'Clip Mic for Brass', 'clipMic', {}, [0.4, 0.4]],
    ['brass-bell-mic-2', 'Bell Mic (Boom)', 'bellMic2', {}, [0.5, 1]], ['mute-pair', 'Mutes (Pair)', 'mutePair', {}, [0.8, 0.4]], ['brass-music-stand', 'Small Music Stand', 'musicStandSmall', {}, [1, 1]],
    ['horn-pair', 'Horns (Pair)', 'hornPair', {}, [1.5, 1]], ['brass-case', 'Padded Brass Case', 'paddedCase', {}, [1.5, 1]], ['brass-cleaner', 'Brass Cleaner Kit', 'brassCleaner', {}, [0.5, 0.5]],
  ]),
  ...R('Audio & Stage Infrastructure', [
    ['mic-handheld', 'Handheld Mic', 'handheldMic', {}, [0.4, 0.4]], ['mic-stand-straight', 'Mic Stand (Straight)', 'micStandStraight', {}, [1.5, 1.5]], ['mic-stand-boom', 'Mic Stand (Boom)', 'micStandBoom', {}, [1.5, 1.5]],
    ['mic-headset', 'Headset Mic', 'headset', {}, [0.4, 0.4]], ['mic-lavalier', 'Lavalier Mic', 'lavalier', {}, [0.3, 0.3]], ['mic-clip-on', 'Clip-On Mic', 'clipOn', {}, [0.3, 0.3]],
    ['mic-shotgun', 'Shotgun Mic', 'shotgun', {}, [0.4, 1.4]], ['mic-large-diaphragm', 'Large-Diaphragm Condenser', 'largeDiaphragm', {}, [0.5, 0.5]], ['mic-small-condenser', 'Small Condenser Mic', 'smallCondenser', {}, [0.3, 0.8]],
    ['mic-stereo-bar', 'Stereo Mic Bar', 'stereoBar', {}, [1.5, 0.5]], ['mic-acoustic-pickup', 'Acoustic Pickup', 'acousticPickup', {}, [0.4, 0.4]], ['mic-hanging', 'Hanging Mic', 'hangingMic', {}, [0.4, 0.4]],
    ['mic-ribbon', 'Ribbon Mic', 'ribbonMic', {}, [0.4, 0.8]], ['di-box', 'DI Box', 'diBox', {}, [0.6, 0.5]], ['stage-box', 'Stage Box', 'stageBox', {}, [1.5, 1]],
    ['audio-splitter', 'Mic Splitter', 'splitter', {}, [1.5, 1]], ['iem-bodypack', 'IEM Bodypack', 'iemBodypack', {}, [0.4, 0.5]], ['wireless-rx-rack', 'Wireless Receiver Rack', 'rxRack', {}, [1.6, 1.4]],
    ['monitor-wedge', 'Monitor Wedge', 'wedge', {}, [1.8, 1.2]], ['side-fill', 'Side Fill', 'sideFill', {}, [2, 1.5]], ['sub-box', 'Subwoofer', 'subBox', {}, [2.5, 2.5]],
    ['nearfield-monitor', 'Nearfield Monitor', 'nearfield', {}, [1, 1]], ['speaker-on-stand', 'Speaker on Stand', 'speakerOnStand', {}, [1.5, 1.5]], ['amp-rack', 'Amp Rack', 'ampRack', {}, [2, 2]],
    ['power-case', 'Power Case', 'powerCase', {}, [1.5, 1.2]], ['cable-xlr', 'XLR Cable', 'cableXlr', {}, [0.6, 0.6]], ['cable-coil-xlr', 'Cable Coil', 'cableCoil2', {}, [0.8, 0.8]],
    ['tv-screen', 'Video Screen', 'tvScreen', {}, [3, 0.5]],
  ]),
  ...R('Accessories & Utilities', [
    ['stool', 'Stool (Wood)', 'stoolWood', {}, [1.3, 1.3]], ['stool-bar', 'Bar Stool', 'stoolBar', {}, [1.3, 1.3]], ['stool-swivel', 'Swivel Stool', 'stoolSwivel', {}, [1.3, 1.3]],
    ['stool-drum', 'Drum Stool', 'stoolDrum', {}, [1.3, 1.3]], ['bench-black', 'Bench (Black)', 'benchBlack', {}, [3, 1.2]], ['music-stand', 'Music Stand', 'musicStandA', {}, [1.5, 1.5]],
    ['music-stand-wide', 'Wide Music Stand', 'musicStandWide', {}, [2, 1.5]], ['conductor-stand', 'Conductor Stand', 'conductorStand', {}, [2, 1.8]], ['tablet-stand', 'Tablet Stand', 'tabletStand', {}, [1, 1]],
    ['tablet', 'Tablet', 'tablet', {}, [0.8, 0.6]], ['light-stand', 'Light Stand', 'lightStand', {}, [1.5, 1.5]], ['score-cabinet', 'Score Cabinet', 'scoreCabinet', {}, [2, 1.5]],
    ['riser-step', 'Riser Step', 'riserStep', {}, [2, 1]], ['floor-fan', 'Floor Fan', 'floorFan', {}, [1.2, 1.2]], ['wall-clock', 'Clock', 'clock', {}, [0.8, 0.8]],
    ['tablet-mount', 'Tablet Mount', 'tabletMount', {}, [0.8, 0.8]], ['tripod', 'Camera Tripod', 'tripod', {}, [1.5, 1.5]], ['video-camera', 'Video Camera', 'videoCam', {}, [1.2, 1.2]],
    ['gaffer-tape', 'Gaffer Tape', 'gaffer', {}, [0.5, 0.5]], ['cable-ramp', 'Cable Ramp', 'cableRamp', {}, [3, 1]], ['tape-roll', 'Tape Roll', 'tapeRoll', {}, [0.5, 0.5]],
    ['hazard-tape', 'Hazard Tape', 'hazardTape', {}, [0.5, 0.5]], ['road-case', 'Road Case', 'roadCase', {}, [2, 1.5]], ['rack-case', 'Rack Case', 'rackCase', {}, [2, 1.5]],
    ['flight-case', 'Flight Case', 'flightCase', {}, [3, 2]], ['power-distro', 'Power Distro', 'powerDistro', {}, [1.5, 1]], ['cooler-box', 'Cooler', 'coolerBox', {}, [1.5, 1]],
    ['air-horn', 'Horn', 'horn', {}, [0.5, 0.5]], ['stage-rug', 'Stage Rug', 'stageRug', {}, [6, 5]], ['chair', 'Chair', 'stoolWood', { back: 1 }, [1.5, 1.5]],
  ]),
);

export const SHEET_ICON_ROWS = SECTIONS;
const seen = new Set();
// Drawers take either an options object or positional arguments (colour first); read which from the function.
const callDrawer = (name, opts) => {
  const fn = draw[name];
  if (!fn) return '';
  if (opts.stand) return draw[opts.stand]();
  if (name === 'guitar') return fn(opts.shape, opts);
  const params = fn.toString().replace(/^[^(]*\(/, '').split(')')[0];
  if (!params || params.trimStart().startsWith('{')) return fn(opts);
  const names = params.split(',').map((part) => part.split('=')[0].trim());
  return fn(...names.map((key) => (key === 'size' ? (opts.big ? 1.3 : opts.size) : opts[key])));
};
const toIcon = (row) => {
  let inner = '';
  try { inner = callDrawer(row.drawer, row.opts) || ''; } catch { inner = ''; }
  if (!inner || inner.includes('[object')) inner = draw.roadCase();
  const icon = { id: row.id, label: row.label, category: row.category, svg: wrap(inner) };
  if (row.size) { icon.defaultSizeFt = { w: row.size[0], d: row.size[1] }; }
  return icon;
};
export const SHEET_ICONS = SECTIONS.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).map(toIcon);
