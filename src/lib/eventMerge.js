// Keeps an open event form and the saved record from overwriting each other. A save sends only what the user
// changed, and newer server data is merged in three ways: what both started from, what is on screen, what is saved.

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
// Stored JSON comes back with its keys reordered, so compare with the keys sorted.
const stable = (value) => JSON.stringify(value, (_key, item) => (isObject(item) ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item));
export const same = (a, b) => stable(a) === stable(b);

export function changedFields(base, local) {
  return Object.fromEntries(Object.entries(local).filter(([key, value]) => !same(base[key], value)));
}

const rowKey = (row) => (isObject(row) ? row.id || row.contractorId : undefined);
const isRowList = (value) => Array.isArray(value) && value.every((row) => rowKey(row));

function mergeValue(base, local, remote, field, conflicts) {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  if (isRowList(local) && isRowList(remote)) return mergeRows(Array.isArray(base) ? base : [], local, remote, field, conflicts);
  if (isObject(local) && isObject(remote)) return mergeObject(isObject(base) ? base : {}, local, remote, field, conflicts);
  conflicts.add(field);
  return local;
}

function mergeObject(base, local, remote, field, conflicts) {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const entries = [...keys].map((key) => [key, mergeValue(base[key], local[key], remote[key], field || key, conflicts)]);
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

function mergeRows(base, local, remote, field, conflicts) {
  const byKey = (rows) => new Map(rows.map((row) => [rowKey(row), row]));
  const before = byKey(base);
  const mine = byKey(local);
  const theirs = byKey(remote);
  const merged = [];
  for (const [key, row] of mine) {
    if (theirs.has(key)) merged.push(mergeValue(before.get(key), row, theirs.get(key), field, conflicts));
    // Missing from the saved copy: either it is new here, or someone else removed it.
    else if (!before.has(key) || !same(before.get(key), row)) merged.push(row);
  }
  for (const [key, row] of theirs) {
    if (mine.has(key)) continue;
    if (!before.has(key)) merged.push(row);
    // Removed here but changed by someone else (a payment, say): keep theirs rather than lose it.
    else if (!same(before.get(key), row)) { conflicts.add(field); merged.push(row); }
  }
  return merged;
}

export function mergeEventForm(base, local, remote) {
  const conflicts = new Set();
  return { merged: mergeObject(base, local, remote, '', conflicts), conflicts: [...conflicts] };
}
