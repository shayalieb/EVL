// Starter layouts: a starting arrangement dropped onto the plot, then adjusted. Positions are fractions of the stage
// drawn with the audience at the bottom — u runs left to right as the audience sees it, v runs from upstage (0) to
// downstage (1). `layoutForStage` turns them into placed icons for whichever side the audience is on.
//
// An item with a `channel` also makes an input-list row linked to its icon. Drum kits and other multi-mic sources
// list their extra channels in `extraChannels` (no icon of their own), since one icon can only link to one channel.

export const STAGE_LAYOUTS = [
  {
    id: 'rock-band',
    name: 'Rock band (4-piece)',
    blurb: 'Drums, bass, guitar and lead vocal with wedges.',
    items: [
      { key: 'drums', iconId: 'drum-kit', u: 0.5, v: 0.2, label: 'Drums', channel: { source: 'Kick', inputType: 'mic' } },
      { key: 'bassamp', iconId: 'bass-amp', u: 0.14, v: 0.2, label: 'Bass amp' },
      { key: 'bass', iconId: 'di-box', u: 0.14, v: 0.42, label: 'Bass DI', channel: { source: 'Bass', inputType: 'di' } },
      { key: 'gtramp', iconId: 'guitar-amp', u: 0.86, v: 0.2, label: 'Guitar amp', channel: { source: 'Guitar amp', inputType: 'mic' } },
      { key: 'lead', iconId: 'vocal-mic', u: 0.5, v: 0.72, label: 'Lead vocal', channel: { source: 'Lead vocal', inputType: 'mic' } },
      { key: 'bv1', iconId: 'vocal-mic', u: 0.22, v: 0.66, label: 'Backing vocal', channel: { source: 'Backing vocal', inputType: 'mic' } },
      { key: 'bv2', iconId: 'vocal-mic', u: 0.78, v: 0.66, label: 'Backing vocal', channel: { source: 'Backing vocal', inputType: 'mic' } },
      { key: 'w1', iconId: 'monitor-wedge', u: 0.5, v: 0.92, label: 'M1' },
      { key: 'w2', iconId: 'monitor-wedge', u: 0.22, v: 0.88, label: 'M2' },
      { key: 'w3', iconId: 'monitor-wedge', u: 0.78, v: 0.88, label: 'M3' },
    ],
    extraChannels: [
      { source: 'Snare', inputType: 'mic' },
      { source: 'Hi-hat', inputType: 'mic' },
      { source: 'Rack tom', inputType: 'mic' },
      { source: 'Floor tom', inputType: 'mic' },
      { source: 'Overhead L', inputType: 'mic', phantomPower: true },
      { source: 'Overhead R', inputType: 'mic', phantomPower: true },
    ],
  },
  {
    id: 'duo',
    name: 'Singer-songwriter / duo',
    blurb: 'Two vocals, an acoustic guitar and a keyboard.',
    items: [
      { key: 'v1', iconId: 'vocal-mic', u: 0.35, v: 0.62, label: 'Vocal 1', channel: { source: 'Vocal 1', inputType: 'mic' } },
      { key: 'v2', iconId: 'vocal-mic', u: 0.65, v: 0.62, label: 'Vocal 2', channel: { source: 'Vocal 2', inputType: 'mic' } },
      { key: 'gtr', iconId: 'di-box', u: 0.2, v: 0.5, label: 'Acoustic guitar DI', channel: { source: 'Acoustic guitar', inputType: 'di' } },
      { key: 'keys', iconId: 'keyboard', u: 0.8, v: 0.3, label: 'Keys', channel: { source: 'Keys (stereo)', inputType: 'di', channelFormat: 'stereo' } },
      { key: 'w1', iconId: 'monitor-wedge', u: 0.35, v: 0.9, label: 'M1' },
      { key: 'w2', iconId: 'monitor-wedge', u: 0.65, v: 0.9, label: 'M2' },
    ],
  },
  {
    id: 'jazz-trio',
    name: 'Jazz trio',
    blurb: 'Piano, upright bass and drums.',
    items: [
      { key: 'piano', iconId: 'grand-piano', u: 0.25, v: 0.45, label: 'Piano', channel: { source: 'Piano', inputType: 'mic', phantomPower: true } },
      { key: 'bench', iconId: 'piano-bench', u: 0.25, v: 0.72, label: '' },
      { key: 'bass', iconId: 'upright-bass', u: 0.62, v: 0.45, label: 'Upright bass', channel: { source: 'Upright bass', inputType: 'di' } },
      { key: 'drums', iconId: 'drum-kit', u: 0.5, v: 0.15, label: 'Drums', channel: { source: 'Kick', inputType: 'mic' } },
      { key: 'throne', iconId: 'drum-throne', u: 0.5, v: 0.32, label: '' },
      { key: 'w1', iconId: 'monitor-wedge', u: 0.4, v: 0.92, label: 'M1' },
      { key: 'w2', iconId: 'monitor-wedge', u: 0.7, v: 0.88, label: 'M2' },
    ],
    extraChannels: [
      { source: 'Snare', inputType: 'mic' },
      { source: 'Overhead L', inputType: 'mic', phantomPower: true },
      { source: 'Overhead R', inputType: 'mic', phantomPower: true },
    ],
  },
  {
    id: 'dj-booth',
    name: 'DJ booth',
    blurb: 'Decks, mixer, laptop and booth monitors.',
    items: [
      { key: 'cdj1', iconId: 'cdj', u: 0.38, v: 0.45, label: 'CDJ 1' },
      { key: 'mixer', iconId: 'mixer', u: 0.5, v: 0.45, label: 'Mixer', channel: { source: 'DJ (stereo)', inputType: 'line', channelFormat: 'stereo' } },
      { key: 'cdj2', iconId: 'cdj', u: 0.62, v: 0.45, label: 'CDJ 2' },
      { key: 'laptop', iconId: 'laptop', u: 0.5, v: 0.22, label: 'Laptop' },
      { key: 'w1', iconId: 'monitor-wedge', u: 0.28, v: 0.72, label: 'M1' },
      { key: 'w2', iconId: 'monitor-wedge', u: 0.72, v: 0.72, label: 'M2' },
      { key: 'mic', iconId: 'vocal-mic', u: 0.5, v: 0.78, label: 'MC mic', channel: { source: 'MC mic', inputType: 'mic' } },
    ],
  },
  {
    id: 'horn-section',
    name: 'Horn section',
    blurb: 'Trumpet, trombone and sax with chairs and stands.',
    items: [
      { key: 'tpt', iconId: 'trumpet', u: 0.3, v: 0.4, label: 'Trumpet', channel: { source: 'Trumpet', inputType: 'mic' } },
      { key: 'tbn', iconId: 'trombone', u: 0.5, v: 0.4, label: 'Trombone', channel: { source: 'Trombone', inputType: 'mic' } },
      { key: 'sax', iconId: 'saxophone', u: 0.7, v: 0.4, label: 'Sax', channel: { source: 'Sax', inputType: 'mic' } },
      { key: 'c1', iconId: 'chair-music-stand', u: 0.3, v: 0.62, label: '' },
      { key: 'c2', iconId: 'chair-music-stand', u: 0.5, v: 0.62, label: '' },
      { key: 'c3', iconId: 'chair-music-stand', u: 0.7, v: 0.62, label: '' },
    ],
  },
  {
    id: 'string-section',
    name: 'String section (seated)',
    blurb: 'Violins, viola and cello in seated rows with stands.',
    items: [
      { key: 'v1', iconId: 'violin', u: 0.22, v: 0.5, label: 'Violin I', channel: { source: 'Violin I', inputType: 'mic', phantomPower: true } },
      { key: 'v2', iconId: 'violin', u: 0.4, v: 0.5, label: 'Violin II', channel: { source: 'Violin II', inputType: 'mic', phantomPower: true } },
      { key: 'va', iconId: 'viola', u: 0.6, v: 0.5, label: 'Viola', channel: { source: 'Viola', inputType: 'mic', phantomPower: true } },
      { key: 'vc', iconId: 'cello', u: 0.8, v: 0.5, label: 'Cello', channel: { source: 'Cello', inputType: 'mic', phantomPower: true } },
      { key: 's1', iconId: 'chair-music-stand', u: 0.22, v: 0.72, label: '' },
      { key: 's2', iconId: 'chair-music-stand', u: 0.4, v: 0.72, label: '' },
      { key: 's3', iconId: 'chair-music-stand', u: 0.6, v: 0.72, label: '' },
      { key: 's4', iconId: 'chair-music-stand', u: 0.8, v: 0.72, label: '' },
      { key: 'cond', iconId: 'conductor-podium', u: 0.5, v: 0.92, label: 'Conductor' },
    ],
  },
  {
    id: 'choir',
    name: 'Choir on risers',
    blurb: 'Tiered risers with overhead mics and a conductor.',
    items: [
      { key: 'riser', iconId: 'choir-riser', u: 0.5, v: 0.3, label: 'Choir risers' },
      { key: 'oh1', iconId: 'condenser-mic', u: 0.3, v: 0.58, label: 'Choir L', channel: { source: 'Choir L', inputType: 'mic', phantomPower: true } },
      { key: 'oh2', iconId: 'condenser-mic', u: 0.7, v: 0.58, label: 'Choir R', channel: { source: 'Choir R', inputType: 'mic', phantomPower: true } },
      { key: 'sol', iconId: 'vocal-mic', u: 0.5, v: 0.75, label: 'Soloist', channel: { source: 'Soloist', inputType: 'mic' } },
      { key: 'cond', iconId: 'conductor-podium', u: 0.5, v: 0.92, label: 'Conductor' },
    ],
  },
];

// (u, v) in the audience-at-bottom frame -> (x, y) fractions of the stage for the chosen audience side.
function orient(u, v, audienceEdge) {
  if (audienceEdge === 'top') return [1 - u, 1 - v];
  if (audienceEdge === 'left') return [1 - v, u];
  if (audienceEdge === 'right') return [v, 1 - u];
  return [u, v];
}

let layoutCounter = 0;

// Returns the icons to add to the scene and the input-list rows to create, with each row pointing at its icon.
export function layoutForStage(layout, { stage, scale }, { layerId } = {}) {
  const widthPx = stage.width * scale;
  const depthPx = stage.depth * scale;
  const stamp = Date.now().toString(36);
  layoutCounter += 1;
  const elements = [];
  const channels = [];
  layout.items.forEach((item, index) => {
    const [fx, fy] = orient(item.u, item.v, stage.audienceEdge);
    const element = {
      id: `el_${stamp}_${layoutCounter}_${index}`,
      layerId,
      iconId: item.iconId,
      x: stage.x + fx * widthPx,
      y: stage.y + fy * depthPx,
      rotation: { bottom: 0, top: 180, left: 90, right: -90 }[stage.audienceEdge] ?? 0,
      scaleX: 1,
      scaleY: 1,
      label: item.label || '',
    };
    elements.push(element);
    if (item.channel) channels.push({ ...item.channel, elementId: element.id });
  });
  (layout.extraChannels || []).forEach((channel) => channels.push({ ...channel }));
  return { elements, channels };
}
