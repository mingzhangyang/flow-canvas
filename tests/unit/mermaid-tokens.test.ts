import assert from 'node:assert/strict';
import test from 'node:test';
import { StringStream } from '@codemirror/language';
import { mermaidStreamParser } from '../../src/editor/mermaid-tokens';

// Returns [text, style] pairs for styled tokens; unstyled text is dropped.
function tokens(source: string) {
  const state = mermaidStreamParser.startState!(2);
  const out: Array<[string, string]> = [];
  for (const line of source.split('\n')) {
    const stream = new StringStream(line, 2, 2);
    while (!stream.eol()) {
      const style = mermaidStreamParser.token(stream, state);
      assert.ok(stream.pos > stream.start, 'the tokenizer always advances');
      if (style) out.push([stream.current(), style]);
      stream.start = stream.pos;
    }
  }
  return out;
}

test('diagram keywords, directions and comments', () => {
  assert.deepEqual(tokens('flowchart LR\n%% a comment --> here\nA --> B'), [
    ['flowchart', 'keyword'], ['LR', 'atom'], ['%% a comment --> here', 'comment'], ['-->', 'operator'],
  ]);
  assert.deepEqual(tokens('%%{init: {"theme": "dark"}}%%\nsequenceDiagram'), [
    ['%%{init: {"theme": "dark"}}%%', 'meta'], ['sequenceDiagram', 'keyword'],
  ]);
  // A diagram name later in a line is just text; a direction only follows the diagram keyword.
  assert.deepEqual(tokens('A[graph] --> LR'), [['[', 'bracket'], [']', 'bracket'], ['-->', 'operator']]);
});

test('block keywords, strings, edge labels and numbers', () => {
  assert.deepEqual(tokens('subgraph one\n  A -->|yes| B["Big box"]\nend'), [
    ['subgraph', 'keyword'], ['-->', 'operator'], ['|yes|', 'string'], ['[', 'bracket'], ['"Big box"', 'string'],
    [']', 'bracket'], ['end', 'keyword'],
  ]);
  assert.deepEqual(tokens('pie\n  "Dogs" : 42.5'), [['pie', 'keyword'], ['"Dogs"', 'string'], ['42.5', 'number']]);
  assert.deepEqual(tokens('participant Alice\nAlice->>Bob: Hi'), [
    ['participant', 'keyword'], ['->>', 'operator'],
  ]);
});

test('link, message, class and ER arrows are single operator tokens', () => {
  for (const arrow of ['-->', '-.->', '==>', '->>', '-->>', '--x', '<-->', '---', '~~~', '-)', '<|--', '*--', '..>', '||--o{', '}o--||']) {
    assert.deepEqual(tokens(`A ${arrow} B`), [[arrow, 'operator']], arrow);
  }
  // Node names that start with a link letter stay text.
  assert.deepEqual(tokens('x --> o'), [['-->', 'operator']]);
});

test('unknown text stays unstyled', () => {
  assert.deepEqual(tokens('someNode anotherNode ; :'), []);
});
