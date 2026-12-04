// The contract editor keeps its own working copy of the proposal. These helpers
// keep that copy complete: anything added to the proposal after the copy was
// made flows in by id, while items the user removed from the contract stay out.

const hasId = (item) => item && item.id != null;
const asList = (value) => (Array.isArray(value) ? value : []);

// Ids the working copy already holds. Anything in here is never re-added, which
// is also how a removal sticks: removed ids stay in the set.
export function idsOf(items) {
  return new Set(asList(items).filter(hasId).map((i) => i.id));
}

// Append incoming items whose id is unseen. `seen` is updated in place.
export function mergeById(current, incoming, seen) {
  const held = idsOf(current);
  const fresh = asList(incoming).filter((item) => hasId(item) && !seen.has(item.id) && !held.has(item.id));
  // Whatever the copy already holds counts as seen, even if the seen set started out empty.
  asList(incoming).forEach((item) => { if (hasId(item) && held.has(item.id)) seen.add(item.id); });
  if (!fresh.length) return current;
  fresh.forEach((item) => seen.add(item.id));
  return [...asList(current), ...fresh];
}

// Offerings carry line items of their own. A line added to an offering already
// in the contract is added there too; unseen offerings come in whole.
export function mergeOfferings(current, incoming, seenOfferings, seenLines) {
  const source = asList(incoming);
  let changed = false;
  const next = asList(current).map((offering) => {
    const match = source.find((o) => hasId(o) && o.id === offering.id);
    if (!match) return offering;
    const lines = mergeById(offering.lineItems, match.lineItems, seenLines);
    if (lines === offering.lineItems) return offering;
    changed = true;
    return { ...offering, lineItems: lines };
  });
  for (const o of source) {
    if (hasId(o) && !seenOfferings.has(o.id)) asList(o.lineItems).forEach((l) => hasId(l) && seenLines.add(l.id));
  }
  const merged = mergeById(next, source, seenOfferings);
  return merged === next && !changed ? current : merged;
}
