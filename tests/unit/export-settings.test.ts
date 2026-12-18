import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EXPORT_SETTINGS, parseExportSettings } from '../../src/domain/export-settings';

test('export settings default to painting the theme ground', () => {
  assert.deepEqual(DEFAULT_EXPORT_SETTINGS, { transparent: false });
  assert.deepEqual(parseExportSettings(null), DEFAULT_EXPORT_SETTINGS);
});

test('export settings parse a valid record and fall back per field', () => {
  assert.deepEqual(parseExportSettings('{"v":1,"transparent":true}'), { transparent: true });
  assert.deepEqual(parseExportSettings('{"v":1,"transparent":false}'), { transparent: false });
  assert.deepEqual(parseExportSettings('{"v":1,"transparent":"yes"}'), DEFAULT_EXPORT_SETTINGS);
  assert.deepEqual(parseExportSettings('{"v":1}'), DEFAULT_EXPORT_SETTINGS);
});

test('unreadable or unknown export settings give the defaults', () => {
  for (const raw of ['', '{', 'null', '[]', '"x"', '{"v":2,"transparent":true}', '{"transparent":true}']) {
    assert.deepEqual(parseExportSettings(raw), DEFAULT_EXPORT_SETTINGS, raw);
  }
});
