import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editCode, editConfig, openDocument } from '../../src/domain/document';
import { commitDocument, type Workspace } from '../../src/hooks/workspace';

function pendingShare(): Workspace {
  return {
    draft: openDocument(), sharePath: '/d/shared-123', pendingSharedId: 'shared-123',
    storageWarning: null, loadError: null, volatile: false,
  };
}

test('equivalent updates neither write nor supersede a pending share', () => {
  const base = pendingShare();
  const same = editConfig(base.draft, { ...base.draft.mermaidConfig });
  assert.equal(commitDocument(base, same, () => assert.fail('unexpected write')), base);
  assert.equal(base.pendingSharedId, 'shared-123');
});

test('editing a loading share commits one complete snapshot to the same path', () => {
  const base = pendingShare();
  const edited = editCode(base.draft, 'graph TD');
  const writes: unknown[] = [];
  const next = commitDocument(base, edited, (draft, path) => {
    writes.push([draft, path]);
    return true;
  });
  assert.deepEqual(writes, [[edited, base.sharePath]]);
  assert.equal(next.pendingSharedId, null);
  assert.equal(next.draft, edited);
  assert.equal(next.draft.isDirty, true);
  assert.equal(base.draft.code, '');
});

test('local write failure keeps edits in memory and the next successful write clears the warning', () => {
  const base = { ...pendingShare(), sharePath: null, pendingSharedId: null };
  const edited = editCode(base.draft, 'local');
  const failed = commitDocument(base, edited, (_, path) => {
    assert.equal(path, null);
    return false;
  });
  assert.equal(failed.draft, edited);
  assert.ok(failed.volatile && failed.storageWarning);
  const next = commitDocument(failed, editConfig(failed.draft, { theme: 'forest' }), () => true);
  assert.equal(next.storageWarning, null);
  assert.equal(next.volatile, false);
  assert.equal(next.draft.code, 'local');
  assert.ok(next.draft.configDirty && next.draft.isDirty);
});
