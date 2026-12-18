// Writes server/src/data/stagePlotIcons.json from the frontend icon registry (the code source of truth).
// Run after changing any icon: npm run icons:export. A unit test fails if the committed file is out of date.
import { writeFileSync } from 'node:fs';
import { STAGE_PLOT_ICON_LIST } from '../../src/lib/canvasEngine/stagePlotIcons.js';

export function catalogFromRegistry(list = STAGE_PLOT_ICON_LIST) {
  return list.map((icon, index) => ({
    id: icon.id,
    label: icon.label,
    category: icon.category,
    svg: icon.svg,
    defaultWidthFt: icon.defaultSizeFt?.w ?? null,
    defaultDepthFt: icon.defaultSizeFt?.d ?? null,
    linearKind: icon.linearKind ?? null,
    sortOrder: index,
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = new URL('../src/data/stagePlotIcons.json', import.meta.url);
  writeFileSync(target, `${JSON.stringify(catalogFromRegistry(), null, 1)}\n`);
  console.log(`Wrote ${catalogFromRegistry().length} icons`);
}
