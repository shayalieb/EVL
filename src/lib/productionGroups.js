// Sections of the production list and backline ("Drums", "Guitars", "Vocals", "Systems"...). A group is just a label on
// a row, so every account can name its own; these are the starting suggestions and the order known names appear in.
export const PRESET_GROUPS = ['Drums', 'Percussion', 'Bass', 'Guitars', 'Keys', 'Vocals', 'Horns', 'Playback', 'Systems'];
export const UNGROUPED = 'Other';

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Every group name in use, known names first in their usual order, then the account's own in the order they appear.
export function groupNamesIn(...lists) {
  const names = [];
  for (const item of lists.flat()) {
    const name = String(item?.groupName || '').trim();
    if (name && !names.some((n) => same(n, name))) names.push(name);
  }
  const rank = (name) => { const i = PRESET_GROUPS.findIndex((p) => same(p, name)); return i === -1 ? PRESET_GROUPS.length : i; };
  return names.map((name, index) => ({ name, index })).sort((a, b) => rank(a.name) - rank(b.name) || a.index - b.index).map((entry) => entry.name);
}

export const groupSuggestions = (...lists) => [...new Set([...groupNamesIn(...lists), ...PRESET_GROUPS])];

// Items split into their groups (in the order above, ungrouped last), each keeping its own order. Returns a single
// unnamed group when nothing is grouped, so callers can render one way.
export function groupItems(items) {
  const names = groupNamesIn(items);
  if (!names.length) return [{ name: '', items }];
  const groups = names.map((name) => ({ name, items: items.filter((item) => same(item.groupName, name)) }));
  const rest = items.filter((item) => !String(item.groupName || '').trim());
  return rest.length ? [...groups, { name: UNGROUPED, items: rest }] : groups;
}

// Table rows for a PDF: a full-width heading row before each group, or just the plain rows when nothing is grouped.
export function rowsWithGroupHeadings(items, toRow, columns, headingStyle = {}) {
  const groups = groupItems(items);
  if (groups.length === 1 && !groups[0].name) return items.map(toRow);
  return groups.flatMap((group) => [[{ content: group.name, colSpan: columns, styles: { fontStyle: 'bold', fillColor: [226, 232, 240], textColor: 30, ...headingStyle } }], ...group.items.map(toRow)]);
}

// Rows for a web table: a { heading } marker before each group, or just the plain rows when nothing is grouped.
export function rowsWithGroupMarkers(items, toRow) {
  const groups = groupItems(items);
  if (groups.length === 1 && !groups[0].name) return items.map(toRow);
  return groups.flatMap((group) => [{ heading: group.name }, ...group.items.map(toRow)]);
}
