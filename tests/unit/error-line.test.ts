import assert from 'node:assert/strict';
import test from 'node:test';
import { errorLine, errorLineOf } from '../../src/editor/error-line';

test('the error line is read from Mermaid messages', () => {
  assert.equal(errorLineOf('Parse error on line 4:\n...'), 4);
  assert.equal(errorLineOf('Lexical error on Line 12. Unrecognized text.'), 12);
  assert.equal(errorLineOf('Security policy: directives are not allowed'), null);
  assert.equal(errorLineOf('error on line 0'), null);
  assert.equal(errorLineOf('see online 3'), null);
});

test('the store notifies only on change', () => {
  let calls = 0;
  const stop = errorLine.subscribe(() => { calls += 1; });
  errorLine.set(3);
  errorLine.set(3);
  errorLine.set(null);
  stop();
  errorLine.set(5);
  assert.equal(calls, 2);
  assert.equal(errorLine.get(), 5);
  errorLine.set(null);
});
