// Which items on a stage plot are the band's own gear and which are production systems (PA, video, lighting, truss).
// The plot can show them together, fade the systems so the band reads clearly, or hide them.

const SYSTEM_CATEGORIES = new Set(['PA & AV', 'Lighting', 'Line Arrays', 'Subwoofers', 'Speaker Stacking']);
const SYSTEM_IDS = new Set(['truss', 'truss-structure', 'led-wall']);

export const SYSTEM_VIEWS = [
  { id: 'all', label: 'All', title: 'Show everything on the plot' },
  { id: 'focus', label: 'Band focus', title: 'Fade the PA, video, lighting and truss so the band stands out' },
  { id: 'band', label: 'Band only', title: 'Hide the PA, video, lighting and truss' },
];

export const isSystemElement = (element, icon) => SYSTEM_IDS.has(element?.iconId) || SYSTEM_CATEGORIES.has(icon?.category);

export const hasSystemElements = (elements, icons = {}) => (elements || []).some((element) => isSystemElement(element, icons[element.iconId]));
