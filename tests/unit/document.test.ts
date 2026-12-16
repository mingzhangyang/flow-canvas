import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  editCode, editConfig, fileDownloaded, finishLibrarySave, openDocument, restoreDocument, unlinkDocument,
} from '../../src/domain/document';

const saved = { id: 'local', updatedAt: 20, fileName: 'saved.mmd' };
const linked = () => openDocument('a', undefined, 'original.mmd', { id: saved.id, updatedAt: 10 });

test('new documents start clean and unlinked', () => {
  const doc = openDocument();
  assert.equal(doc.code, '');
  assert.equal(doc.currentFileName, 'untitled.mmd');
  assert.equal(doc.lastSavedAt, null);
  assert.equal(doc.currentLocalDiagramId, null);
  assert.equal(doc.localDiagramRevision, null);
  assert.equal(doc.contentVersion, 0);
  assert.equal(doc.isDirty || doc.configDirty, false);
});

test('only changed text advances content within the lineage', () => {
  const doc = linked();
  assert.equal(editCode(doc, doc.code), doc);
  const next = editCode(doc, 'b');
  assert.equal(next.lineage, doc.lineage);
  assert.equal(next.contentVersion, 1);
  assert.equal(next.isDirty, true);
  assert.equal(next.configDirty, false);
  assert.equal(next.localDiagramRevision, 10);
});

test('effective settings edits advance content and dirty both flags', () => {
  const next = editConfig(linked(), { theme: 'forest' });
  assert.equal(next.contentVersion, 1);
  assert.ok(next.configDirty && next.isDirty);
});

test('equivalent normalized settings preserve the whole snapshot', () => {
  const doc = linked();
  assert.equal(editConfig(doc, { ...doc.mermaidConfig, securityLevel: 'loose' }), doc);
});

test('only a full save clears pending settings', () => {
  const doc = fileDownloaded(editConfig(linked(), { htmlLabels: false }), 'f', 12);
  assert.ok(doc.isDirty && doc.configDirty);
  const next = finishLibrarySave(doc, doc, false, saved);
  assert.equal(next.isDirty || next.configDirty, false);
  assert.equal(next.contentVersion, doc.contentVersion);
  assert.equal(next.localDiagramRevision, 20);
});

test('reopening the same record establishes a new identity', () => {
  assert.notEqual(linked().lineage, linked().lineage);
});

test('downloads preserve render inputs and library revision', () => {
  const doc = editCode(linked(), 'b');
  const next = fileDownloaded(doc, 'new.mmd', 30);
  assert.equal(next.isDirty, false);
  assert.equal(next.lastSavedAt, 30);
  assert.equal(next.currentFileName, 'new.mmd');
  assert.equal(next.localDiagramRevision, 10);
  assert.equal(next.contentVersion, doc.contentVersion);
  assert.equal(next.mermaidConfig, doc.mermaidConfig);
});

test('in-flight edits and later downloads survive revision advancement', () => {
  const submitted = linked();
  const current = fileDownloaded(editConfig(submitted, { theme: 'dark' }), 'later', 25);
  const next = finishLibrarySave(current, submitted, false, saved);
  assert.deepEqual(next, { ...current, localDiagramRevision: 20 });
  assert.equal(finishLibrarySave(next, submitted, false, null), next);
});

test('late success and conflict cannot touch a reopened record', () => {
  const doc = linked();
  assert.equal(finishLibrarySave(doc, linked(), false, saved), doc);
  assert.equal(finishLibrarySave(doc, linked(), false, null), doc);
});

test('only an unchanged document adopts a saved copy', () => {
  const doc = linked();
  const current = editCode(doc, 'b');
  const copy = { ...saved, id: 'copy' };
  assert.equal(finishLibrarySave(current, doc, true, copy), current);
  assert.equal(finishLibrarySave(doc, doc, true, copy).currentLocalDiagramId, 'copy');
});

test('deletion and conflict protect unbacked settings', () => {
  const doc = linked();
  assert.equal(unlinkDocument(doc, 'other'), doc);
  const next = finishLibrarySave(doc, doc, false, null);
  assert.deepEqual(next, unlinkDocument(doc, saved.id));
  assert.equal(next.localDiagramRevision, null);
  assert.equal(next.currentLocalDiagramId, null);
  assert.ok(next.isDirty && next.configDirty);
});

test('untrusted imports and restored settings use strict defaults', () => {
  const doc = openDocument('a', { theme: 'bad', securityLevel: 'loose', htmlLabels: 1 });
  assert.deepEqual(doc.mermaidConfig, openDocument().mermaidConfig);
  const next = restoreDocument({ ...doc, mermaidConfig: { ...doc.mermaidConfig, securityLevel: 'sandbox' } });
  assert.equal(next.mermaidConfig.securityLevel, 'strict');
});
