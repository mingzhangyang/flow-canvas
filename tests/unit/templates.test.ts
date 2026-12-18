import assert from 'node:assert/strict';
import test from 'node:test';
import { TEMPLATES } from '../../src/templates/library';
import { DIAGRAM_LABELS, detectDiagramKind } from '../../src/editor/snippets';
import { prepareMermaidSource } from '../../src/utils/mermaid-source';

test('the library covers the eight core types plus pie and mindmap', () => {
  const kinds = new Set(TEMPLATES.map((t) => t.kind));
  for (const kind of ['flowchart', 'sequence', 'class', 'state', 'er', 'gantt', 'architecture', 'journey', 'pie', 'mindmap'] as const) {
    assert.ok(kinds.has(kind), kind);
  }
  assert.equal(kinds.size, Object.keys(DIAGRAM_LABELS).length);
});

test('templates have unique ids and labels', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  assert.equal(new Set(TEMPLATES.map((t) => t.label)).size, TEMPLATES.length);
});

test('every template is detected as its kind, passes the source policy and is a realistic size', () => {
  for (const template of TEMPLATES) {
    assert.equal(detectDiagramKind(template.code), template.kind, template.id);
    assert.equal(prepareMermaidSource(template.code), template.code, template.id);
    const lines = template.code.trimEnd().split('\n');
    // A pie chart reads best with a handful of slices; everything else has real content.
    const minimum = template.kind === 'pie' ? 8 : 15;
    assert.ok(lines.length >= minimum, `${template.id} has ${lines.length} lines`);
    assert.ok(template.code.endsWith('\n') && !/\r|\t/.test(template.code), template.id);
    // Colors come from the document's theme, never from the template.
    assert.doesNotMatch(template.code, /classDef|style\s+\w+\s+fill|#[0-9a-f]{6}/i, template.id);
  }
});
