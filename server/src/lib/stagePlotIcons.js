import { readFileSync } from 'node:fs';

// The committed snapshot of the icon registry (npm run icons:export regenerates it).
export function loadIconCatalog() {
  return JSON.parse(readFileSync(new URL('../data/stagePlotIcons.json', import.meta.url), 'utf8'));
}

// Brings the stage_plot icon table in line with the catalog: inserts new icons and updates changed system
// icons. Custom rows (source "custom") and icons someone deactivated are left alone.
export async function syncStagePlotIcons(prisma, catalog = loadIconCatalog()) {
  const existing = new Map((await prisma.stagePlotIcon.findMany()).map((row) => [row.id, row]));
  const result = { created: 0, updated: 0 };
  for (const icon of catalog) {
    const row = existing.get(icon.id);
    if (!row) {
      await prisma.stagePlotIcon.create({ data: { ...icon, source: 'system' } });
      result.created += 1;
    } else if (row.source === 'system') {
      const changed = ['label', 'category', 'svg', 'defaultWidthFt', 'defaultDepthFt', 'linearKind', 'sortOrder'].some((key) => row[key] !== icon[key]);
      if (changed) { await prisma.stagePlotIcon.update({ where: { id: icon.id }, data: icon }); result.updated += 1; }
    }
  }
  return result;
}

export function serializeIcon(row) {
  return {
    id: row.id,
    source: row.source || null,
    label: row.label,
    category: row.category,
    svg: row.svg,
    defaultSizeFt: row.defaultWidthFt && row.defaultDepthFt ? { w: row.defaultWidthFt, d: row.defaultDepthFt } : null,
    linearKind: row.linearKind || null,
  };
}
