import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadBlob } from '../../src/utils/download';

// A minimal DOM stand-in: the helper must detach the anchor and revoke the URL
// whether or not the browser accepts the click.
function stubDom(click: () => void) {
  const attached = new Set<object>();
  const urls = new Set<string>();
  const link = {
    href: '', download: '', click,
    remove() { attached.delete(link); },
  };
  const globals = globalThis as unknown as Record<string, unknown>;
  const saved = { document: globals.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  globals.document = {
    createElement: (tag: string) => { assert.equal(tag, 'a'); return link; },
    body: { appendChild: (node: object) => attached.add(node) },
  };
  URL.createObjectURL = () => { const url = 'blob:' + urls.size; urls.add(url); return url; };
  URL.revokeObjectURL = (url: string) => { urls.delete(url); };
  return {
    link, attached, urls,
    restore() {
      globals.document = saved.document;
      URL.createObjectURL = saved.create;
      URL.revokeObjectURL = saved.revoke;
    },
  };
}

test('download releases the anchor and object URL after a click', () => {
  let clicked = false;
  const dom = stubDom(() => { clicked = true; assert.equal(dom.attached.size, 1); });
  try {
    downloadBlob(new Blob(['graph TD']), 'diagram.mmd');
    assert.ok(clicked);
    assert.equal(dom.link.download, 'diagram.mmd');
    assert.equal(dom.attached.size, 0);
    assert.equal(dom.urls.size, 0);
  } finally {
    dom.restore();
  }
});

test('download releases the anchor and object URL when the click throws', () => {
  const dom = stubDom(() => { throw new Error('blocked'); });
  try {
    assert.throws(() => downloadBlob(new Blob(['x']), 'x.svg'), /blocked/);
    assert.equal(dom.attached.size, 0);
    assert.equal(dom.urls.size, 0);
  } finally {
    dom.restore();
  }
});
