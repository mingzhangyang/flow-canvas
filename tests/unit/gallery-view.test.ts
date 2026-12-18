import assert from 'node:assert/strict';
import test from 'node:test';
import { collectTags, compareCodePoints, filterByTag, isGallerySort, nameSortKey, sortDiagrams } from '../../src/domain/gallery-view';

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
  // ASCII case-insensitive, then code-point order, as SQLite's lower(title).
  assert.deepEqual(sortDiagrams(items, 'name').map((i) => i.id), ['a', 'b', 'c', 'd']);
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

// The same titles ordered by the Worker's `ORDER BY lower(title) ASC, id ASC`
// in SQLite (checked with node:sqlite against migrations 0001 and 0002).
const SQLITE_NAME_ORDER = ['Alpha', 'beta', 'gamma 10', 'Gamma 9', 'Zeta', 'ärger', '架构图', '用户旅程', '订单流程'];

test('name sort matches the public gallery order, Chinese titles included', () => {
  const shuffled = ['订单流程', 'Zeta', '架构图', 'ärger', 'Gamma 9', 'beta', '用户旅程', 'gamma 10', 'Alpha']
    .map((title, index) => item(`id${index}`, title, 1, 1));
  assert.deepEqual(sortDiagrams(shuffled, 'name').map((i) => i.title), SQLITE_NAME_ORDER);
});

test('name keys fold ASCII only and compare as UTF-8 bytes', () => {
  assert.equal(nameSortKey('ÄBC Ünï 中文'), 'Äbc Ünï 中文');
  const samples = ['a', 'B', '\uffff', '\u{1F600}', '中', 'é', 'e', '', 'ab', 'a b', '架构', '用户'];
  for (const x of samples) {
    for (const y of samples) {
      const expected = Math.sign(Buffer.compare(Buffer.from(nameSortKey(x)), Buffer.from(nameSortKey(y))));
      assert.equal(Math.sign(compareCodePoints(nameSortKey(x), nameSortKey(y))), expected, `${x} vs ${y}`);
    }
  }
});

test('equal names fall back to id order', () => {
  const twins = [item('z', 'Plan', 1, 1), item('m', 'plan', 1, 1), item('a', 'PLAN', 1, 1)];
  assert.deepEqual(sortDiagrams(twins, 'name').map((i) => i.id), ['a', 'm', 'z']);
});
