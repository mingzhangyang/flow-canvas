import type { ValidatedSvg } from '../../src/utils/mermaid-security';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editCode, editConfig, fileDownloaded, openDocument } from '../../src/domain/document';
import { checkPngSize, exportDiagram, PngSizeError, svgBlob } from '../../src/utils/diagram-export';
import { currentResult, type PreviewState } from '../../src/utils/preview';

const doc = openDocument('graph TD\nA --> B');
const request = { lineage: doc.lineage, contentVersion: doc.contentVersion };
const result = { ...request, svg: '<svg/>' as ValidatedSvg, theme: 'default' as const };
const ready = { phase: 'ready', request, result } as const;

test('only a current ready result survives the export boundary', async () => {
  const other = openDocument(doc.code);
  const states: PreviewState[] = [
    { phase: 'empty' },
    { phase: 'pending', request, last: result },
    { phase: 'failed', request, last: result, error: 'invalid' },
    { ...ready, request: other },
    { ...ready, result: { ...result, lineage: other.lineage } },
  ];
  for (const state of states) {
    for (const format of ['svg', 'png'] as const) {
      assert.equal(await exportDiagram(doc, state, format, new AbortController().signal), false);
    }
  }
  assert.equal(currentResult(ready, other), null);
  assert.equal(currentResult(ready, editCode(doc, 'changed')), null);
  assert.equal(currentResult(ready, editConfig(doc, { theme: 'dark' })), null);
  assert.equal(currentResult(ready, fileDownloaded(doc, 'new.mmd', 42)), result);
});

test('a cancelled lifetime does no DOM or renderer work even for a ready result', async () => {
  for (const format of ['svg', 'png'] as const) {
    assert.equal(await exportDiagram(doc, ready, format, AbortSignal.abort()), false);
  }
});

test('PNG allocation checks both dimensions and total pixel count', () => {
  checkPngSize(8192, 4096);
  checkPngSize(1, 32767);
  for (const n of [0, -1, 0.1, NaN, Infinity, 32768]) {
    assert.throws(() => checkPngSize(n, 1), PngSizeError);
    assert.throws(() => checkPngSize(1, n), PngSizeError);
  }
  assert.throws(() => checkPngSize(8192, 4097), PngSizeError);
});

test('SVG download and preview preserve UTF-8 bytes and MIME type', async () => {
  const svg = '<svg><text>流程图</text></svg>';
  const blob = svgBlob(svg as ValidatedSvg);
  assert.equal(blob.type, 'image/svg+xml;charset=utf-8');
  assert.equal(await blob.text(), svg);
});
