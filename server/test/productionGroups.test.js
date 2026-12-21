import test from 'node:test';
import assert from 'node:assert/strict';
import { groupNamesIn, groupItems, rowsWithGroupHeadings } from '../../src/lib/productionGroups.js';

const items = [
  { id: 1, groupName: 'Vocals' }, { id: 2, groupName: 'Drums' }, { id: 3 }, { id: 4, groupName: 'drums' }, { id: 5, groupName: 'Strings' },
];

test('groups come in the usual order, then the account\'s own, and names match regardless of case', () => {
  assert.deepEqual(groupNamesIn(items), ['Drums', 'Vocals', 'Strings']);
  const groups = groupItems(items);
  assert.deepEqual(groups.map((g) => [g.name, g.items.map((i) => i.id)]), [['Drums', [2, 4]], ['Vocals', [1]], ['Strings', [5]], ['Other', [3]]]);
});

test('with no groups nothing changes, and PDF rows get a heading row per group', () => {
  assert.deepEqual(groupItems([{ id: 1 }]), [{ name: '', items: [{ id: 1 }] }]);
  assert.deepEqual(rowsWithGroupHeadings([{ id: 1 }], (i) => [i.id], 2), [[1]]);
  const rows = rowsWithGroupHeadings(items, (i) => [i.id], 3);
  assert.equal(rows[0][0].content, 'Drums');
  assert.equal(rows[0][0].colSpan, 3);
  assert.equal(rows.length, 4 + items.length);
});
