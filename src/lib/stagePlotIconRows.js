// Folds icon rows from the icon table into the in-memory registry: stored drawings and labels replace the
// built-in ones, new icons are added, nothing is removed (saved plots keep every icon they use). Rows that
// are not a plain SVG are ignored, so a bad row can never break the editor.
const UNSAFE_SVG = /<script|foreignObject|\son\w+\s*=|javascript:/i;

export function isUsableSvg(svg) {
  return typeof svg === 'string' && svg.trimStart().startsWith('<svg') && svg.length < 200000 && !UNSAFE_SVG.test(svg);
}

// Returns true when anything in the registry changed.
export function applyIconRows(list, map, rows) {
  let changed = false;
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !isUsableSvg(row.svg) || !row.label || !row.category) continue;
    const entry = { id: row.id, label: row.label, category: row.category, svg: row.svg };
    if (row.source === 'custom') entry.source = 'custom';
    if (row.defaultSizeFt) entry.defaultSizeFt = row.defaultSizeFt;
    if (row.linearKind) entry.linearKind = row.linearKind;
    const existing = map[row.id];
    // Newly deployed system artwork is authoritative while the database catalog catches up.
    if (existing?.modelId && row.source === 'system') continue;
    if (existing) {
      const same = existing.svg === entry.svg && existing.label === entry.label && existing.category === entry.category && existing.source === entry.source;
      if (!same) { Object.assign(existing, entry); changed = true; }
    } else {
      list.push(entry); map[row.id] = entry; changed = true;
    }
  }
  return changed;
}
