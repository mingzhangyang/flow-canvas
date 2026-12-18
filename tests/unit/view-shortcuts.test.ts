import assert from 'node:assert/strict';
import test from 'node:test';
import { viewShortcut, type ShortcutContext } from '../../src/utils/view-shortcuts';

const key = (code: string, key: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) =>
  ({ code, key, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, ...mods });
const other: ShortcutContext = { target: 'other', blocked: false };
const inEditor: ShortcutContext = { target: 'editor', blocked: false };

test('outside text fields the physical key is enough, whatever Option types', () => {
  assert.equal(viewShortcut(key('Equal', '='), other), 'zoom-in');
  assert.equal(viewShortcut(key('Equal', '≠'), other), 'zoom-in');
  assert.equal(viewShortcut(key('NumpadAdd', '+'), other), 'zoom-in');
  assert.equal(viewShortcut(key('Minus', '–'), other), 'zoom-out');
  assert.equal(viewShortcut(key('Digit0', 'º'), other), 'fit');
  assert.equal(viewShortcut(key('KeyP', 'π'), other), 'switch-view');
  assert.equal(viewShortcut(key('Enter', 'Enter'), other), 'fullscreen');
  assert.equal(viewShortcut(key('KeyA', 'a'), other), null);
});

test('in the editor, a key that types a character with Option is left for typing', () => {
  // Windows and Linux: Alt gives the key's own character.
  assert.equal(viewShortcut(key('Equal', '='), inEditor), 'zoom-in');
  assert.equal(viewShortcut(key('Minus', '-'), inEditor), 'zoom-out');
  assert.equal(viewShortcut(key('Digit0', '0'), inEditor), 'fit');
  assert.equal(viewShortcut(key('KeyP', 'p'), inEditor), 'switch-view');
  assert.equal(viewShortcut(key('Enter', 'Enter'), inEditor), 'fullscreen');
  // macOS: Option types π ≠ – º, or a dead key.
  for (const [code, typed] of [['KeyP', 'π'], ['Equal', '≠'], ['Minus', '–'], ['Digit0', 'º'], ['Equal', 'Dead']]) {
    assert.equal(viewShortcut(key(code, typed), inEditor), null, `${code} ${typed}`);
  }
});

test('other text fields, open menus and other modifiers never take the key', () => {
  for (const target of ['text-field'] as const) {
    assert.equal(viewShortcut(key('Equal', '='), { target, blocked: false }), null);
    assert.equal(viewShortcut(key('Enter', 'Enter'), { target, blocked: false }), null);
  }
  assert.equal(viewShortcut(key('Enter', 'Enter'), { target: 'other', blocked: true }), null);
  assert.equal(viewShortcut(key('Equal', '=', { ctrlKey: true }), other), null); // AltGr
  assert.equal(viewShortcut(key('Equal', '=', { metaKey: true }), other), null);
  assert.equal(viewShortcut(key('Equal', '+', { shiftKey: true }), other), null);
  assert.equal(viewShortcut(key('Equal', '=', { altKey: false }), other), null);
});
