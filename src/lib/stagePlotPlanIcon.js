// Neutral orthographic drafting symbols. The catalog artwork remains the equipment-picker preview.
// Drawn straight from above, edge-on to the grid, with no perspective and no direction arrow, so the footprint is what you place.
const rect = (x,y,w,h,extra='') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" ${extra}/>`;
const circle = (x,y,r,extra='') => `<circle cx="${x}" cy="${y}" r="${r}" ${extra}/>`;
const path = (d,extra='') => `<path d="${d}" ${extra}/>`;
const line = (x1,y1,x2,y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const noFill = 'fill="none"';
const dark = 'fill="#475569"';

function keyboard(multiple) {
  let graphic = rect(5,10,54,42);
  if (multiple) graphic += rect(8,6,48,17) + line(8,23,56,23);
  graphic += rect(8,25,48,23,'fill="#fff"');
  for(let x=12;x<56;x+=4) graphic += line(x,25,x,48);
  for(const x of [10,14,22,26,30,38,42,50,54]) graphic += rect(x,25,2.4,12,dark);
  return graphic;
}

function kit(id) {
  let graphic = rect(21,31,22,22) + circle(32,20,6) + circle(16,26,8) + circle(48,27,8);
  graphic += circle(15,44,9) + circle(49,44,9) + circle(10,14,6) + circle(54,15,7) + circle(32,9,5,dark);
  if (/7pc|double-bass/.test(id)) graphic += circle(40,19,5) + circle(25,20,5);
  return graphic;
}

function speakerCones(id, count) {
  const cols = count >= 4 ? 2 : count;
  const rows = count >= 4 ? 2 : 1;
  let graphic = '';
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
    const cx = 32 + (c - (cols - 1) / 2) * (cols > 1 ? 22 : 0); const cy = 31 + (r - (rows - 1) / 2) * 22;
    graphic += circle(cx, cy, count >= 4 ? 8.5 : count === 2 ? 9 : 14) + circle(cx, cy, 2.5, dark);
  }
  return graphic;
}

// Top-down cabinet: the body, with its speaker cones (heads and rack gear show knobs instead).
function cabinet(id) {
  const wedge = /wedge|drum-fill|monitor-angled/.test(id);
  if (/head|preamp|multi-effects|rack|brick|modeler|controller|iem|power/.test(id) && !/cab|array|stack-sub/.test(id)) {
    let g = rect(5,16,54,32);
    for (let x = 12; x <= 52; x += 8) g += circle(x, 32, 2.6, dark);
    return g;
  }
  if (wedge) return path('M8 13H56L60 47H4Z') + circle(32,30,9) + circle(32,30,2.5,dark);
  if (/array|line-array|column/.test(id)) { let g = rect(4,18,56,28); for (let x = 12; x <= 52; x += 8) g += line(x,18,x,46); return g; }
  if (/sub|bass-cab|bass-stack|stack|4x12|4x10|quad/.test(id)) return rect(6,8,52,48) + speakerCones(id, 4);
  if (/2x12|2x10|pair|dual|twin|double/.test(id)) return rect(5,12,54,40) + speakerCones(id, 2);
  return rect(8,8,48,48) + speakerCones(id, 1);
}

function guitar(id) {
  const bass = /bass/.test(id);
  const body = /flying-v/.test(id) ? path('M28 27L36 27L52 53L32 43L12 53Z') : path('M32 27C23 21 16 28 20 34C13 42 18 53 32 54C46 53 51 42 44 34C48 28 41 21 32 27Z');
  return body + rect(29,6,6,34) + rect(27,3,10,10) + (/acoustic|classical|ukulele|banjo|mandolin/.test(id) ? circle(32,37,5,dark) : rect(24,38,16,4)) + line(30,11,30,46) + line(34,11,34,46) + (bass ? line(32,11,32,46) : '');
}

function instrument(id, category) {
  if (/drum-kit/.test(id)) return kit(id);
  if (/stand|tripod|hanger/.test(id) && !/^(keyboard|double-keyboard|mic|boom|straight|speaker-on)/.test(id)) return circle(32,31,5,dark) + path('M32 31L9 45M32 31L55 45M32 31L32 8',noFill);
  if (/^mic-|mic$|^mic-|microphone/.test(id) || category === 'Mics') return circle(32,32,5) + path('M32 32L8 47M32 32L56 47M32 32L32 8',noFill) + path('M32 32L32 18',noFill) + rect(27,11,10,15,dark);
  if (/^(grand-piano|petite-grand)/.test(id)) return path('M6 43V12H28C51 12 59 25 59 41V52H6Z') + rect(8,43,49,10,'fill="#fff"') + [12,17,22,27,32,37,42,47,52].map(x=>line(x,43,x,53)).join('');
  if (/keyboard|piano|synth|organ|harpsichord|workstation|midi-controller/.test(id)) return keyboard(/double|triple|organ/.test(id));
  if (/guitar|bass-guitar|ukulele|banjo|mandolin|violin|viola|cello|upright-bass|lute|dobro/.test(id) && !/amp|cabinet|case|pedal|stack|rack/.test(id)) return guitar(id);
  if (/^pa-|speaker|subwoofer|sub-box|monitor|amp|combo|twin-reverb|cabinet|cab-|line-array|stack|side-fill/.test(id) && !/stand|cable|controller|pedal/.test(id)) return cabinet(id);
  if (/cymbal|hi-hat|head|snare|tom|timpani|conga|bongo|timbale|drum|handpan|tambourine/.test(id) && !/rug|pedal|shield|riser|machine/.test(id)) return /pair|conga|bongo|timbale|timpani/.test(id) ? circle(18,31,14)+circle(46,31,14) : circle(32,31,25)+circle(32,31,19,noFill);
  if (/chair|stool|throne|bench/.test(id)) return /stool|throne/.test(id)?circle(32,31,21):rect(10,13,44,37)+line(10,15,54,15);
  if (/sax|trumpet|cornet|horn|tuba|trombone|euphonium|flugel/.test(id)) return circle(32,31,16)+circle(32,31,9,noFill)+path('M32 15V5H47V17',noFill);
  if (/flute|piccolo|clarinet|oboe|bassoon|recorder|whistle/.test(id)) return rect(27,5,10,48)+[13,19,25,31,37,43].map(y=>circle(32,y,1.5,dark)).join('');
  if (/mallet|marimba|xylophone|vibraphone|glockenspiel|chimes/.test(id)) return rect(5,12,54,38)+Array.from({length:10},(_,i)=>rect(8+i*5,17,3.5,27-i*1.3)).join('');
  if (/riser|rug|platform|deck|ramp|steps|shield|barricade/.test(id)) return rect(4,6,56,49)+path('M7 52L57 9M7 9L57 52',noFill);
  if (/light|par-|spot|moving-head|camera|projector/.test(id)) return circle(32,31,21)+path('M17 22L9 12H55L47 22',noFill)+circle(32,31,9,dark);
  if (/mix|console|controller|dj-|turntable|cdj|sample-pad|octapad|drum-machine/.test(id)) return rect(5,8,54,45)+Array.from({length:6},(_,i)=>line(12+i*8,16,12+i*8,45)).join('')+Array.from({length:6},(_,i)=>rect(10+i*8,23+(i%3)*5,4,6,dark)).join('');
  if (/cable|coil/.test(id)) return circle(32,31,22,noFill)+circle(32,31,17,noFill)+circle(32,31,12,noFill)+path('M54 31V48H60',noFill);
  return rect(8,10,48,44) + rect(15,17,34,30,'fill="none" stroke-dasharray="3 3"');
}

// Gear with a front (monitors, keyboards, pianos, drum kits, amps) gets a small chevron on its front edge, so the
// heading set on the plot is visible and matches the way the 3D model faces. Stands, mics and flat items have none.
const HAS_FRONT = /wedge|monitor|drum-fill|side-fill|keyboard|piano|synth|organ|workstation|harpsichord|drum-kit|amp|combo|cab-|cabinet|stack|speaker|subwoofer|sub-|pa-|line-array|dj-|mixer|console|turntable|cdj|controller/;
const NO_FRONT = /stand|mic|cable|case|pedal|rug|riser|deck|rack-mount|head-|brick|preamp|multi/;

export function stagePlotPlanIcon(icon, iconId) {
  if (!icon || icon.source === 'custom' || icon.linearKind || (!icon.modelId && !icon.category)) return icon?.svg;
  const id = icon.modelId || iconId || icon.id || '';
  const body = instrument(id, icon.category);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" preserveAspectRatio="none" fill="#f1f5f9" stroke="#334155" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}${HAS_FRONT.test(id) && !NO_FRONT.test(id) ? '<path d="M25 59L32 53L39 59" fill="none" stroke="#334155" stroke-width="2.2"/>' : ''}</svg>`;
}
