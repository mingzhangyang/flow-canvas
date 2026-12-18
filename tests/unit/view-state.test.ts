import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_VIEW_STATE, parseViewState } from '../../src/domain/view-state';

const raw = (value: unknown) => JSON.stringify(value);
const valid = { v: 1, split: 42.5, sideTab: 'config', zoom: 1.75, mobileView: 'editor' };

test('a valid view state is restored', () => {
  assert.deepEqual(parseViewState(raw(valid)), { split: 42.5, sideTab: 'config', zoom: 1.75, mobileView: 'editor' });
  assert.equal(parseViewState(raw({ ...valid, zoom: 'fit' })).zoom, 'fit');
});

test('missing, unreadable or other-version records give the defaults', () => {
  assert.deepEqual(parseViewState(null), DEFAULT_VIEW_STATE);
  assert.deepEqual(parseViewState('{not json'), DEFAULT_VIEW_STATE);
  assert.deepEqual(parseViewState('null'), DEFAULT_VIEW_STATE);
  assert.deepEqual(parseViewState(raw({ ...valid, v: 2 })), DEFAULT_VIEW_STATE);
  assert.deepEqual(parseViewState(raw([1, 2])), DEFAULT_VIEW_STATE);
});

test('each bad field falls back alone', () => {
  const cases: Array<[string, unknown]> = [
    ['split', 19.9], ['split', 80.1], ['split', '40'], ['split', Number.NaN],
    ['sideTab', 'gallery'], ['sideTab', null],
    ['zoom', 0.09], ['zoom', 10.5], ['zoom', 'auto'], ['zoom', null],
    ['mobileView', 'split'], ['mobileView', 1],
  ];
  for (const [field, value] of cases) {
    const parsed = parseViewState(raw({ ...valid, [field]: value }));
    const expected = { split: 42.5, sideTab: 'config', zoom: 1.75, mobileView: 'editor', [field]: DEFAULT_VIEW_STATE[field as keyof typeof DEFAULT_VIEW_STATE] };
    assert.deepEqual(parsed, expected, `${field} = ${String(value)}`);
  }
  // The bounds themselves are valid.
  assert.equal(parseViewState(raw({ ...valid, split: 20 })).split, 20);
  assert.equal(parseViewState(raw({ ...valid, split: 80 })).split, 80);
  assert.equal(parseViewState(raw({ ...valid, zoom: 0.1 })).zoom, 0.1);
  assert.equal(parseViewState(raw({ ...valid, zoom: 10 })).zoom, 10);
});
