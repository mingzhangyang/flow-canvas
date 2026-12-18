import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { type Env } from '../../src/worker';
import { DEFAULT_MERMAID_CONFIG as config } from '../../src/config/mermaid-config';
import { diagram, galleryQuery, MAX_BYTES, readBody } from '../../src/server/validation';
import { failure } from '../../src/server/http';

const origin = 'https://example.test';
const input = { code: 'graph TD\nA --> B', config };
const headers = { origin, 'Content-Type': 'application/json; charset=utf-8' };
const allow = { limit: async () => ({ success: true }) };
const env: Env = { DB: { prepare() { throw new Error("DB unavailable"); } }, PUBLISH_LIMIT: allow, READ_LIMIT: allow, ASSETS: { fetch: async () => new Response('SPA') } };
const call = (path: string, init = {}, bindings = env) => worker.fetch(new Request(origin + path, init), bindings);
const publish = (body: string, bindings = env, extra = {}) =>
  call('/api/diagrams', { method: 'POST', headers: { ...headers, ...extra }, body }, bindings);

test('routes, methods, origin, media and body shape', async () => {
  assert.equal(await (await call('/d/abcdef')).text(), 'SPA');
  assert.equal((await call('/api/unknown')).status, 404);
  const response = await call('/api/diagrams');
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'POST');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal((await publish('{}', env, { origin: 'null' })).status, 403);
  assert.equal((await publish('{}', env, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await publish('{}', env, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await publish('{}', env, { 'Content-Length': MAX_BYTES + 1 })).status, 413);
  for (const value of ['{', '[]', 'true', 'null', '42', '""', '{}']) {
    assert.equal((await publish(value)).status, 400);
  }
});

test('actual byte ceiling includes split UTF-8, even with absent or false length', async () => {
  const data = new TextEncoder().encode('"中' + ' '.repeat(MAX_BYTES - 5) + '"');
  function stream(parts: Uint8Array[], length?: string) {
    const body = new ReadableStream({ start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    } });
    return new Request(origin, { method: 'POST', body, duplex: 'half',
      headers: length ? { 'Content-Length': length } : {} } as RequestInit);
  }
  assert.equal(typeof await readBody(stream([data.slice(0, 2), data.slice(2)])), 'string');
  for (const length of [undefined, '1']) {
    await assert.rejects(readBody(stream([data, Uint8Array.of(32)], length)), { status: 413 });
  }
  await assert.rejects(readBody(stream([Uint8Array.of(34, 255, 34)])), { status: 400 });
});

test('strict public fields, source budget, metadata and config', () => {
  for (const patch of [
    { code: 5 }, { code: ' ' }, { code: 'a'.repeat(50001) }, { code: '%%{init:{}}%%' },
    { code: '<img>' }, { code: 'A@{img: x}' }, { code: '![a![b](image)' },
    { extra: true }, { title: null }, { title: 'x'.repeat(121) }, { description: 'x'.repeat(501) },
    { tags: [1] }, { tags: [' '] }, { tags: ['x'.repeat(25)] }, { tags: Array(11).fill('x') },
    { config: [] }, { config: {} }, ...[{ theme: 'other' }, { themeCSS: '' }, { securityLevel: 'loose' },
      { htmlLabels: 1 }, { fontFamily: 'x; color:red' }].map(p => ({ config: { ...config, ...p } })),
  ]) assert.throws(() => diagram({ ...input, ...patch }), { status: 400 });
  assert.deepEqual(diagram({ ...input, code: '!['.repeat(25000), tags: [' ONE ', 'one'] }).tags, ['one']);
});

test('bounded pagination and search', () => {
  const query = (s: string) => galleryQuery(new URL(origin + '?' + s));
  for (const s of ['page=1.1', 'page=0', 'page=Infinity', 'page=NaN', 'page=1&page=2', 'limit=-1',
    'limit=61', 'limit=0', 'limit=1e1', 'page=9007199254740993', 'page=200&limit=60',
    'q=' + 'x'.repeat(101), 'tag=' + 'x'.repeat(25), 'other=1']) assert.throws(() => query(s), { status: 400 });
  assert.equal(query('page=2&limit=60').offset, 60);
});

test('native limiter rejects before database access and fails closed', async () => {
  const denied = { limit: async () => ({ success: false }) };
  const response = await publish('bad', { ...env, PUBLISH_LIMIT: denied });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
  assert.equal((await call('/api/gallery', {}, { ...env, READ_LIMIT: denied })).status, 429);
  assert.equal((await publish('{}', { ...env, PUBLISH_LIMIT: undefined })).status, 503);
});

test('retry only id conflicts, redact dependencies and unexpected errors', async () => {
  const ids = new Set<string>();
  const save = (changes: () => number) => publish(JSON.stringify(input), { ...env, DB: {
    prepare: () => ({ bind: (id) => ({
      first: async () => null,
      all: async () => ({ success: true, results: [] }),
      run: async () => {
      ids.add(String(id));
      return { success: true, meta: { changes: changes() } };
    } }) }),
  } });
  assert.equal((await save(() => ids.size === 2 ? 1 : 0)).status, 201);
  assert.equal(ids.size, 2);
  ids.clear();
  assert.equal((await save(() => 0)).status, 503);
  assert.equal(ids.size, 4);
  ids.clear();
  const error = new Error('SQL private data');
  const response = await save(() => { throw error; });
  assert.equal(ids.size, 1);
  assert.deepEqual(await response.json(), { status: 503, error: 'Service unavailable' });
  assert.equal((await call('/api/gallery')).status, 503);
  assert.deepEqual(await failure(error, 'test').json(), { status: 500, error: 'Internal server error' });
});

test('FC4.2: gallery sort is validated and ordered in SQL', async () => {
  const query = (s: string) => galleryQuery(new URL(origin + '?' + s));
  assert.equal(query('').sort, 'updated');
  for (const sort of ['updated', 'created', 'name']) assert.equal(query('sort=' + sort).sort, sort);
  for (const s of ['sort=', 'sort=title', 'sort=updated&sort=name', 'sort=NAME']) assert.throws(() => query(s), { status: 400 });

  const statements: string[] = [];
  const db = { prepare: (sql: string) => {
    statements.push(sql);
    return { bind: () => ({ first: async () => null, run: async () => ({ success: true, meta: { changes: 0 } }),
      all: async () => ({ success: true, results: [] }) }) };
  } };
  for (const sort of ['updated', 'created', 'name']) {
    assert.equal((await call('/api/gallery?sort=' + sort, {}, { ...env, DB: db })).status, 200);
  }
  assert.match(statements[0], /ORDER BY updated_at DESC, id DESC LIMIT/);
  assert.match(statements[1], /ORDER BY created_at DESC, id DESC LIMIT/);
  assert.match(statements[2], /ORDER BY lower\(title\) ASC, id ASC LIMIT/);
});

test('FC4.2: summaries carry render settings and code for thumbnails within limits', async () => {
  const row = (id: string, patch: object) => ({ id, title: 'T', description: '', tags_json: '["a"]', code: 'graph TD',
    full_code: 'graph TD\nA --> B', config_json: JSON.stringify({ ...config, theme: 'midnight' }), created_at: 1, updated_at: 2, ...patch });
  const results = [
    row('short1', {}),
    row('large1', { full_code: null }),
    row('badcfg', { config_json: '{"theme":"midnight"}' }),
    row('notjsn', { config_json: '{' }),
  ];
  const db = { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({ success: true, meta: { changes: 0 } }),
    all: async () => ({ success: true, results }) }) }) };
  const { items } = await (await call('/api/gallery', {}, { ...env, DB: db })).json() as { items: Array<Record<string, unknown>> };
  assert.deepEqual(items.map((item) => [item.id, item.code ?? null, (item.config as { theme?: string } | undefined)?.theme ?? null]), [
    ['short1', 'graph TD\nA --> B', 'midnight'],
    ['large1', null, 'midnight'],
    ['badcfg', 'graph TD\nA --> B', null],
    ['notjsn', 'graph TD\nA --> B', null],
  ]);
  assert.equal(items[0].previewCode, 'graph TD');
});
