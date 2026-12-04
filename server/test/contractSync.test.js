import test from 'node:test';
import assert from 'node:assert/strict';
import { idsOf, mergeById, mergeOfferings } from '../../src/lib/contractSync.js';

test('mergeById appends unseen items and never re-adds removed ones', () => {
  const seen = idsOf([{ id: 'a' }, { id: 'removed' }]);
  const current = [{ id: 'a' }];
  const merged = mergeById(current, [{ id: 'a' }, { id: 'removed' }, { id: 'b' }], seen);
  assert.deepEqual(merged.map((i) => i.id), ['a', 'b']);
  assert.equal(mergeById(merged, [{ id: 'b' }], seen), merged, 'no change returns the same array');
});

test('mergeOfferings adds new offerings and new lines on existing ones', () => {
  const seenO = idsOf([{ id: 'o1' }]);
  const seenL = new Set(['l1']);
  const current = [{ id: 'o1', lineItems: [{ id: 'l1' }] }];
  const incoming = [
    { id: 'o1', lineItems: [{ id: 'l1' }, { id: 'l2' }] },
    { id: 'o2', lineItems: [{ id: 'l3' }] },
  ];
  const merged = mergeOfferings(current, incoming, seenO, seenL);
  assert.deepEqual(merged.map((o) => o.id), ['o1', 'o2']);
  assert.deepEqual(merged[0].lineItems.map((l) => l.id), ['l1', 'l2']);
  assert.equal(mergeOfferings(merged, incoming, seenO, seenL), merged);
});

test('mergeById does not duplicate items the copy already holds, even when nothing was marked seen', () => {
  const seen = new Set();
  const merged = mergeById([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }], seen);
  assert.deepEqual(merged.map((i) => i.id), ['a', 'b']);
  assert.ok(seen.has('a') && seen.has('b'));
});

test('mergeOfferings does not duplicate an offering or its lines when the seen sets start empty', () => {
  const current = [{ id: 'o1', lineItems: [{ id: 'l1' }] }];
  const incoming = [{ id: 'o1', lineItems: [{ id: 'l1' }] }];
  const merged = mergeOfferings(current, incoming, new Set(), new Set());
  assert.equal(merged.length, 1);
  assert.equal(merged[0].lineItems.length, 1);
});
