import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { loadWorkspace, createDraft, DRAFT_STORAGE_KEY, getInitialAppState, getInitialDarkMode, persistDarkMode, persistDraft, buildShareUrl, getShareSource } from '../../src/utils/persistence';

class MemoryStorage {
  data = new Map<string, string>();
  failRead = false;
  failWrite = false;
  getItem(key: string) {
    if (this.failRead) throw new Error('Storage blocked');
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWrite) throw new Error('Quota exceeded');
    this.data.set(key, value);
  }
}

let local: MemoryStorage;
let session: MemoryStorage;
const root = { pathname: '/', search: '' };
const shared = { pathname: '/d/shared-123', search: '' };
const defaultCode = 'example';
const privateDraft = { ...createDraft('private'), currentFileName: 'research.mmd', currentLocalDiagramId: 'local-123', lastSavedAt: 123, isDirty: true };

beforeEach(() => {
  local = new MemoryStorage();
  session = new MemoryStorage();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    localStorage: local, sessionStorage: session,
    location: { ...root, origin: 'https://example.test' },
    matchMedia: () => ({ matches: true }),
  } });
});

test('migrates an intentionally blank v1 draft and legacy config without writing on read', () => {
  local.setItem('flowcanvas.code.v1', '');
  local.setItem('flowcanvas.config.v1', JSON.stringify({ theme: 'forest', htmlLabels: false }));
  const initial = getInitialAppState(defaultCode, root);
  assert.equal(initial.draft.code, '');
  assert.equal(initial.draft.mermaidConfig.theme, 'forest');
  assert.equal(initial.draft.mermaidConfig.htmlLabels, false);
  assert.equal(local.getItem(DRAFT_STORAGE_KEY), null);
  assert.equal(persistDraft(initial.draft, null), true);
  assert.equal(getInitialAppState(defaultCode, root).draft.code, '');
});

test('recovers a complete v2 record as one snapshot and prefers it over v1', () => {
  local.setItem('flowcanvas.code.v1', 'legacy');
  assert.equal(persistDraft(privateDraft, null), true);
  assert.deepEqual(getInitialAppState(defaultCode, root).draft, privateDraft);
  assert.equal(local.getItem('flowcanvas.code.v1'), 'legacy');
  assert.equal(session.data.size, 0);
});

test('permanent share never reads or changes private draft, even when edited', () => {
  persistDraft(privateDraft, null);
  const before = local.getItem(DRAFT_STORAGE_KEY);
  const loading = getInitialAppState(defaultCode, shared);
  assert.equal(loading.draft.code, '');
  assert.equal(loading.pendingSharedId, 'shared-123');
  assert.equal(loading.sharePath, '/d/shared-123');
  assert.equal(session.data.size, 0);
  const edited = { ...createDraft('edited shared'), isDirty: true };
  assert.equal(persistDraft(edited, loading.sharePath), true);
  assert.equal(local.getItem(DRAFT_STORAGE_KEY), before);
  assert.deepEqual(getInitialAppState(defaultCode, shared).draft, edited);
  assert.equal(getInitialAppState(defaultCode, shared).pendingSharedId, null);
  assert.deepEqual(getInitialAppState(defaultCode, root).draft, privateDraft);
});

test('state and legacy shares are scoped by canonical URL and isolated from each other', () => {
  persistDraft(privateDraft, null);
  const before = local.getItem(DRAFT_STORAGE_KEY);
  const url = new URL(buildShareUrl('state source', privateDraft.mermaidConfig));
  const state = getInitialAppState(defaultCode, url);
  assert.equal(state.draft.code, 'state source');
  const legacy = { pathname: '/', search: `?code=${Buffer.from('legacy source').toString('base64url')}` };
  const other = getInitialAppState(defaultCode, legacy);
  assert.equal(other.draft.code, 'legacy source');
  persistDraft(createDraft('state edit'), state.sharePath);
  persistDraft(createDraft('legacy edit'), other.sharePath);
  assert.equal(getInitialAppState(defaultCode, url).draft.code, 'state edit');
  assert.equal(getInitialAppState(defaultCode, legacy).draft.code, 'legacy edit');
  assert.equal(getShareSource({ pathname: '/', search: `${url.search}&utm_source=x` })?.path, state.sharePath);
  assert.equal(local.getItem(DRAFT_STORAGE_KEY), before);
});

test('failed writes leave the existing complete record intact; successful retry replaces it', () => {
  persistDraft(privateDraft, null);
  const before = local.getItem(DRAFT_STORAGE_KEY);
  local.failWrite = true;
  assert.equal(persistDraft(createDraft('new'), null), false);
  assert.equal(local.getItem(DRAFT_STORAGE_KEY), before);
  local.failWrite = false;
  assert.equal(persistDraft(createDraft('new'), null), true);
  assert.equal(getInitialAppState(defaultCode, root).draft.code, 'new');
});

test('blocked local or session storage cannot crash initialization or theme persistence', () => {
  local.failRead = local.failWrite = true;
  session.failRead = session.failWrite = true;
  assert.equal(getInitialAppState(defaultCode, root).draft.code, defaultCode);
  assert.match(getInitialAppState(defaultCode, root).storageWarning ?? '', /unavailable/);
  assert.match(getInitialAppState(defaultCode, shared).storageWarning ?? '', /unavailable/);
  assert.equal(getInitialAppState(defaultCode, shared).draft.code, '');
  assert.equal(persistDraft(privateDraft, null), false);
  assert.equal(persistDraft(privateDraft, '/d/shared-123'), false);
  assert.equal(getInitialDarkMode(), true);
  assert.doesNotThrow(() => persistDarkMode(false));
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('Denied getter'); } });
  assert.doesNotThrow(() => getInitialAppState(defaultCode, root));
});

test('malformed records fall back without destroying the bad record', () => {
  local.setItem(DRAFT_STORAGE_KEY, '{broken');
  local.setItem('flowcanvas.code.v1', 'recoverable legacy');
  const state = getInitialAppState(defaultCode, root);
  assert.equal(state.draft.code, 'recoverable legacy');
  assert.match(state.storageWarning ?? '', /could not be recovered/);
  assert.equal(local.getItem(DRAFT_STORAGE_KEY), '{broken');
});

test('legacy dirty snapshots retain possible settings edits and clean ones remain clean', () => {
  for (const isDirty of [false, true]) {
    const { configDirty, ...legacy } = privateDraft;
    local.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ v: 2, ...legacy, isDirty }));
    const recovered = getInitialAppState(defaultCode, root).draft;
    assert.equal(recovered.configDirty, isDirty);
    assert.equal(recovered.isDirty, isDirty);
  }
});

test('legacy v2 recovery creates fresh runtime identity without extending the wire format', () => {
  local.setItem(DRAFT_STORAGE_KEY, JSON.stringify({
    ...privateDraft, v: 2, code: '', configDirty: undefined, localDiagramRevision: undefined,
  }));
  const { draft } = loadWorkspace(defaultCode, root);
  assert.equal(draft.code, '');
  assert.equal(draft.configDirty, true);
  assert.equal(draft.localDiagramRevision, null);
  assert.equal(persistDraft(draft, null), true);
  const stored = JSON.parse(local.getItem(DRAFT_STORAGE_KEY)!);
  assert.equal('contentVersion' in stored || 'lineage' in stored, false);
  assert.notEqual(loadWorkspace(defaultCode, root).draft.lineage, draft.lineage);
});
