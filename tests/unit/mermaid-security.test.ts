import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG_PRESETS, normalizeFontFamily, normalizeRenderConfig, reconcileRenderConfig, SECURITY_LEVEL_OPTIONS } from '../../src/config/mermaid-config';
import { createSecureMermaidConfig, DiagramSecurityError, MAX_DIAGRAM_TEXT_SIZE, prepareMermaidSource } from '../../src/utils/mermaid-security';
import { createDraft, getInitialAppState } from '../../src/utils/persistence';

const ordinary = 'flowchart TD\nA[Start] --> B[Done]';
const malicious = {
  theme: 'dark', securityLevel: 'loose', fontFamily: 'Arial; color: red', htmlLabels: true,
  secure: [], dompurifyConfig: { ADD_TAGS: ['script'] }, themeCSS: 'body { display: none }',
};

test('normalizes all legacy security modes and ignores arbitrary config keys', () => {
  for (const securityLevel of ['strict', 'loose', 'antiscript', 'sandbox', 'invalid', null]) {
    assert.deepEqual(normalizeRenderConfig({ ...malicious, securityLevel }), {
      theme: 'dark', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true,
    });
  }
  assert.deepEqual(SECURITY_LEVEL_OPTIONS.map(({ value }) => value), ['strict']);
  assert.ok(CONFIG_PRESETS.every(({ config }) => config.securityLevel === 'strict'));
});

test('reconciles normalized config by value without replacing the current reference on no-ops', () => {
  const current = normalizeRenderConfig(malicious);
  assert.strictEqual(reconcileRenderConfig(current, current), current);
  assert.strictEqual(reconcileRenderConfig(current, { ...current }), current);
  // Untrusted fields must be normalized before checking for equality, and
  // a rejected font or legacy security level must not get into workspace state.
  assert.strictEqual(reconcileRenderConfig(current, malicious), current);
  assert.equal('themeCSS' in current, false);

  for (const patch of [{ theme: 'forest' }, { fontFamily: 'Georgia' }, { htmlLabels: false }]) {
    const value = { ...current, ...patch, securityLevel: 'loose', themeCSS: 'body {}' };
    const next = reconcileRenderConfig(current, value);
    assert.notStrictEqual(next, current);
    assert.deepEqual(next, normalizeRenderConfig(value));
    assert.equal(next.securityLevel, 'strict');
    assert.equal('themeCSS' in next, false);
  }
  // Even a legacy current value cannot take precedence over Strict.
  const legacy = { ...current, securityLevel: 'loose' as const };
  assert.notStrictEqual(reconcileRenderConfig(legacy, legacy), legacy);
  assert.equal(reconcileRenderConfig(legacy, legacy).securityLevel, 'strict');
});

test('retains ordinary multilingual and quoted font names, rejects CSS injection', () => {
  for (const font of ['inherit', 'Arial', '"Geist Variable", sans-serif', '"思源 黑体", serif', 'Fira Code', 'Georgia, serif']) {
    assert.equal(normalizeFontFamily(font), font);
  }
  for (const font of ['Arial; color:red', 'x}body{display:none}', 'url(https://example.invalid)', '"unclosed', 'a,,b', 'a\\75rl', 'x'.repeat(161)]) {
    assert.equal(normalizeFontFamily(font), 'inherit');
  }
});

test('preview and PNG share locked strict configuration; PNG disables HTML labels at the root', () => {
  const preview = createSecureMermaidConfig(malicious, 'svg');
  const png = createSecureMermaidConfig(malicious, 'png');
  assert.equal(preview.securityLevel, 'strict');
  assert.equal(png.securityLevel, 'strict');
  assert.equal(preview.htmlLabels, true);
  assert.equal(preview.fontFamily, 'system-ui, sans-serif');
  assert.equal(png.htmlLabels, false);
  assert.equal(png.flowchart.htmlLabels, false);
  for (const key of ['securityLevel', 'secure', 'maxTextSize', 'maxEdges', 'dompurifyConfig', 'themeCSS', 'htmlLabels', 'suppressErrorRendering']) {
    assert.ok(preview.secure.includes(key));
  }
  assert.equal('dompurifyConfig' in preview, false);
  assert.equal('themeCSS' in preview, false);
});

test('new and shared draft config is normalized without modifying source', () => {
  const code = '%%{init: {"securityLevel":"loose"}}%%\n' + ordinary;
  const draft = createDraft(code, malicious as unknown as Parameters<typeof createDraft>[1]);
  assert.equal(draft.code, code);
  assert.equal(draft.mermaidConfig.securityLevel, 'strict');
  const state = Buffer.from(JSON.stringify({ v: 2, code, config: malicious })).toString('base64url');
  const workspace = getInitialAppState('example', { pathname: '/', search: `?state=${state}` });
  assert.equal(workspace.draft.code, code);
  assert.equal(workspace.draft.mermaidConfig.securityLevel, 'strict');
  assert.equal(workspace.draft.mermaidConfig.fontFamily, 'inherit');
});

test('preserves regular diagram syntax, safe title, line breaks, state/class annotations', () => {
  for (const code of [ordinary, 'flowchart TD\nA[one<br/>two] --> B', 'sequenceDiagram\nA->>B: hello', 'stateDiagram-v2\nstate choice <<choice>>', 'classDiagram\nclass Foo <<interface>>', 'flowchart TD\nA --> B\nclassDef hi fill:#abc,stroke:#123']) {
    assert.equal(prepareMermaidSource(code), code);
  }
  assert.equal(prepareMermaidSource('\uFEFF---\r\ntitle: My diagram\r\n---\r\n' + ordinary), '---\ntitle: "My diagram"\n---\n' + ordinary);
  assert.equal(prepareMermaidSource('---\ntitle: "a: b"\n---\n' + ordinary), '---\ntitle: "a: b"\n---\n' + ordinary);
});

test('rejects directives and arbitrary front matter before Mermaid receives them', () => {
  for (const prefix of ['%%{init: {"securityLevel":"loose"}}%%', '%%{ initialize: {"secure":[]} }%%', '%% {init: {}}%%', '---\nconfig:\n  securityLevel: loose\n---', '---\u00a0\nconfig: {}\n---', '---\n"config": {}\n---', '---\ntitle: ok\nconfig: {}\n---', '---\ntitle: &x hi\n---', '---\ntitle: |\n  multiline\n---']) {
    assert.throws(() => prepareMermaidSource(prefix + '\n' + ordinary), DiagramSecurityError);
  }
});

test('rejects common active markup and resource forms before render', () => {
  for (const source of ['A[<img src=x onerror=alert(1)>]', 'A[<svg onload=alert(1)>]', 'A[<br onclick=alert(1)>]', 'A@{ img: "https://example.invalid/a.png" }', 'A["![image](https://example.invalid/a.png)"]', 'style A fill:url(https://example.invalid/a)', 'A["@import x"]', 'A["image-set(x)"]']) {
    assert.throws(() => prepareMermaidSource(ordinary + '\n' + source), DiagramSecurityError);
  }
  assert.throws(() => prepareMermaidSource('\u0000' + ordinary), DiagramSecurityError);
  assert.throws(() => prepareMermaidSource('a'.repeat(MAX_DIAGRAM_TEXT_SIZE + 1)), DiagramSecurityError);
});

test('rejects all extended metadata before Mermaid can parse image keys', () => {
  for (const metadata of [
    '@{img: "/security-pixel.png"}',
    '@{"img": "/security-pixel.png"}',
    "@{'img': '/security-pixel.png'}",
    '@{\n  "img": "/security-pixel.png"\n}',
    '@{"\\x69mg": "/security-pixel.png"}',
    '@{shape: rect}',
  ]) {
    assert.throws(() => prepareMermaidSource(ordinary + '\nA' + metadata), DiagramSecurityError);
  }
});

test('source ceiling agrees with both renderer configurations and checks prepared text', () => {
  for (const kind of ['svg', 'png'] as const) {
    assert.equal(createSecureMermaidConfig({}, kind).maxTextSize, MAX_DIAGRAM_TEXT_SIZE);
  }
  const exact = ordinary + '\n%% ' + 'x'.repeat(MAX_DIAGRAM_TEXT_SIZE - ordinary.length - 4);
  assert.equal(exact.length, MAX_DIAGRAM_TEXT_SIZE);
  assert.equal(prepareMermaidSource(exact), exact);
  assert.throws(() => prepareMermaidSource(exact + 'x'), DiagramSecurityError);
  const title = '---\ntitle: Test\n---\n' + ordinary + '\n%% ';
  const expands = title + 'x'.repeat(MAX_DIAGRAM_TEXT_SIZE - title.length);
  assert.throws(() => prepareMermaidSource(expands), DiagramSecurityError);
});
