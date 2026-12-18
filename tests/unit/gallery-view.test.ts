import assert from 'node:assert/strict';
import test from 'node:test';
import { collectTags, filterByTag, isGallerySort, sortDiagrams } from '../../src/domain/gallery-view';

const item = (id: string, title: string, createdAt: number, updatedAt: number, tags: string[] = []) => ({ id, title, createdAt, updatedAt, tags });
const items = [
  item('b', 'beta', 1, 30, ['ops']),
  item('a', 'Alpha', 3, 10, ['ops', 'api']),
  item('c', 'gamma 10', 2, 20, ['api']),
  item('d', 'Gamma 9', 2, 20),
];

test('sorts by last updated, newest created and name, with stable ties', () => {
  assert.deepEqual(sortDiagrams(items, 'updated').map((i) => i.id), ['b', 'd', 'c', 'a']);
  assert.deepEqual(sortDiagrams(items, 'created').map((i) => i.id), ['a', 'd', 'c', 'b']);
  // Case-insensitive, numbers in natural order.
  assert.deepEqual(sortDiagrams(items, 'name').map((i) => i.id), ['a', 'b', 'd', 'c']);
  assert.deepEqual(items.map((i) => i.id), ['b', 'a', 'c', 'd'], 'input untouched');
});

test('filters by tag and collects tags', () => {
  assert.deepEqual(filterByTag(items, 'api').map((i) => i.id), ['a', 'c']);
  assert.equal(filterByTag(items, '').length, 4);
  assert.deepEqual(filterByTag(items, 'none'), []);
  assert.deepEqual(collectTags(items), ['api', 'ops']);
  assert.deepEqual(collectTags(items, 'zeta'), ['api', 'ops', 'zeta']);
  assert.deepEqual(collectTags([], ''), []);
});

test('recognizes sort values', () => {
  for (const value of ['updated', 'created', 'name']) assert.ok(isGallerySort(value));
  for (const value of ['', 'title', null, 1]) assert.ok(!isGallerySort(value));
});
