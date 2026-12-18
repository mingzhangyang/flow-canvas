import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMMENT_SNIPPET, detectDiagramKind, planInsertion, planStarter, SNIPPETS, snippetsFor, STARTERS,
  type EditPlan, type Snippet,
} from '../../src/editor/snippets';
import { prepareMermaidSource } from '../../src/utils/mermaid-source';

const apply = (doc: string, plan: EditPlan) => doc.slice(0, plan.from) + plan.insert + doc.slice(plan.to);
const selected = (doc: string, plan: EditPlan) => apply(doc, plan).slice(plan.anchor, plan.head);
const node: Snippet = { label: 'Node', text: 'N1[Label]', select: 'Label' };

test('the diagram kind comes from the header line', () => {
  const cases: Array<[string, string | null]> = [
    ['graph TD\nA-->B', 'flowchart'],
    ['flowchart LR\nA-->B', 'flowchart'],
    ['flowchart', 'flowchart'],
    ['sequenceDiagram\nA->>B: x', 'sequence'],
    ['classDiagram', 'class'],
    ['classDiagram-v2', 'class'],
    ['stateDiagram', 'state'],
    ['stateDiagram-v2', 'state'],
    ['erDiagram', 'er'],
    ['gantt\ntitle x', 'gantt'],
    ['pie title Pets', 'pie'],
    ['mindmap\n  root', 'mindmap'],
    ['\n\n  %% a comment\n%% another\n   flowchart TD', 'flowchart'],
    ['---\ntitle: Hello\n---\nsequenceDiagram', 'sequence'],
    ['journey\ntitle x', null],
    ['graphical', null],
    ['', null],
    ['%% only a comment', null],
  ];
  for (const [code, kind] of cases) assert.equal(detectDiagramKind(code), kind, JSON.stringify(code));
});

test('every starter is detected as its kind and renders past the source policy', () => {
  for (const starter of STARTERS) {
    assert.equal(detectDiagramKind(starter.code), starter.kind, starter.label);
    assert.doesNotThrow(() => prepareMermaidSource(starter.code), starter.label);
  }
  assert.equal(new Set(STARTERS.map((s) => s.kind)).size, STARTERS.length);
  assert.deepEqual(Object.keys(SNIPPETS).sort(), STARTERS.map((s) => s.kind).sort());
});

test('every snippet of a kind fits its starter and passes the source policy', () => {
  for (const starter of STARTERS) {
    for (const snippet of snippetsFor(starter.kind)) {
      const doc = starter.code.trimEnd();
      const plan = planInsertion(doc, doc.length, snippet);
      const next = apply(doc, plan);
      assert.equal(detectDiagramKind(next), starter.kind, `${starter.label}: ${snippet.label}`);
      assert.doesNotThrow(() => prepareMermaidSource(next), `${starter.label}: ${snippet.label}`);
      if (snippet.select) assert.equal(selected(doc, plan), snippet.select, `${starter.label}: ${snippet.label}`);
      assert.doesNotMatch(next, /\r/);
    }
  }
  assert.deepEqual(snippetsFor(null), [COMMENT_SNIPPET]);
  assert.equal(snippetsFor('pie').at(-1), COMMENT_SNIPPET);
});

test('an empty document gets the snippet as is', () => {
  for (const doc of ['', '  \n ']) {
    const plan = planInsertion(doc, 0, node);
    assert.equal(apply(doc, plan), 'N1[Label]');
    assert.equal(selected(doc, plan), 'Label');
  }
});

test('a snippet goes on a new line after the cursor line, with its indentation', () => {
  const doc = 'flowchart TD\n  A --> B\n  B --> C';
  // Cursor in the middle of "  A --> B".
  const plan = planInsertion(doc, doc.indexOf('-->'), node);
  assert.equal(apply(doc, plan), 'flowchart TD\n  A --> B\n  N1[Label]\n  B --> C');
  assert.equal(selected(doc, plan), 'Label');
  // Cursor at the very end.
  const end = planInsertion(doc, doc.length, node);
  assert.equal(apply(doc, end), doc + '\n  N1[Label]');
});

test('a blank cursor line is replaced and takes the previous content line indentation', () => {
  const doc = 'flowchart TD\n    A --> B\n\n    C --> D';
  const blank = doc.indexOf('\n\n') + 1;
  const plan = planInsertion(doc, blank, node);
  assert.equal(apply(doc, plan), 'flowchart TD\n    A --> B\n    N1[Label]\n    C --> D');
  const spaces = 'flowchart TD\n    A --> B\n   ';
  assert.equal(apply(spaces, planInsertion(spaces, spaces.length, node)), 'flowchart TD\n    A --> B\n    N1[Label]');
});

test('below the header, the next content line sets the indentation, else 4 spaces', () => {
  const doc = 'flowchart TD\n  A --> B';
  assert.equal(apply(doc, planInsertion(doc, 3, node)), 'flowchart TD\n  N1[Label]\n  A --> B');
  const header = 'flowchart TD';
  assert.equal(apply(header, planInsertion(header, header.length, node)), 'flowchart TD\n    N1[Label]');
  const flush = 'flowchart TD\nA --> B';
  assert.equal(apply(flush, planInsertion(flush, 0, node)), 'flowchart TD\n    N1[Label]\nA --> B');
  const fronted = '---\ntitle: T\n---\nsequenceDiagram\n';
  const message = SNIPPETS.sequence.find((s) => s.label === 'Message')!;
  assert.equal(apply(fronted, planInsertion(fronted, fronted.length, message)), '---\ntitle: T\n---\nsequenceDiagram\n    A->>B: Message');
});

test('multi-line snippets keep their inner indentation and select on any line', () => {
  const doc = 'sequenceDiagram\n  A->>B: hi';
  const loop: Snippet = { label: 'Loop', text: 'loop Every minute\n    A->>B: Ping\nend', select: 'Ping' };
  const plan = planInsertion(doc, doc.length, loop);
  assert.equal(apply(doc, plan), 'sequenceDiagram\n  A->>B: hi\n  loop Every minute\n      A->>B: Ping\n  end');
  assert.equal(selected(doc, plan), 'Ping');
  const unselected = planInsertion(doc, doc.length, { label: 'x', text: 'end' });
  assert.equal(unselected.anchor, unselected.head);
  assert.equal(unselected.head, apply(doc, unselected).length);
});

test('the cursor is clamped to the document', () => {
  const doc = 'flowchart TD\n  A';
  assert.equal(apply(doc, planInsertion(doc, 999, node)), 'flowchart TD\n  A\n  N1[Label]');
  assert.equal(apply(doc, planInsertion(doc, -5, node)), 'flowchart TD\n  N1[Label]\n  A');
});

test('a starter replaces the whole text and puts the cursor at the end', () => {
  const starter = STARTERS[1];
  const doc = 'flowchart TD\nA-->B';
  const plan = planStarter(doc, starter);
  assert.equal(apply(doc, plan), starter.code);
  assert.equal(plan.anchor, starter.code.length);
  assert.equal(apply('', planStarter('', starter)), starter.code);
});
