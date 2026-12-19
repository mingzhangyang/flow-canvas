import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// FC2.5 keeps the ownership established in FC2.1–FC2.4 from drifting.
// These are static source checks: they cannot prove runtime behavior, but they
// fail fast when a module reaches past its boundary.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const src = join(root, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = new Map(walk(src).map((path) => [relative(src, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')]));

// Strip comments so explanations do not count as usage.
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

// Static `import … from`, re-exports, side-effect `import './x'` and dynamic
// `import('./x')` all create edges. A dynamic import must use a string literal
// so that the graph stays complete.
const IMPORT_FORMS = [
  /(?:^|\n)\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/g,
  /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
];

export function specifiersOf(text: string) {
  return IMPORT_FORMS.flatMap((form) => [...text.matchAll(form)].map((m) => m[1]));
}

function importsOf(file: string) {
  const text = code(files.get(file)!);
  assert.doesNotMatch(text, /\bimport\(\s*[^'"\s]/, `${file} uses a non-literal dynamic import`);
  return specifiersOf(text).flatMap((specifier) => {
    if (!specifier.startsWith('.')) return [];
    const base = join(dirname(join(src, file)), specifier);
    const target = [base, base + '.ts', base + '.tsx', join(base, 'index.ts')].find((path) => existsSync(path) && statSync(path).isFile());
    assert.ok(target, `${file} imports missing module ${specifier}`);
    const module = relative(src, target).replaceAll('\\', '/');
    // Stylesheets and other assets exist but are not part of the module graph.
    return files.has(module) ? [module] : [];
  });
}

const graph = new Map([...files.keys()].map((file) => [file, importsOf(file)]));

function usersOf(pattern: RegExp) {
  return [...files].filter(([, text]) => pattern.test(code(text))).map(([file]) => file).sort();
}

const owned: Array<[string, RegExp, string[]]> = [
  ['Mermaid runtime import', /import\(\s*['"]mermaid['"]\s*\)|from\s+['"]mermaid['"]/, ['utils/mermaid-render.ts']],
  ['shared render queue instance', /(?<!function\s+)createRenderQueue\(\s*\)/, ['utils/mermaid-render.ts']],
  ['ValidatedSvg brand cast', /as\s+ValidatedSvg\b/, ['utils/mermaid-security.ts']],
  ['innerHTML assignment', /\.innerHTML\s*=/, ['utils/mermaid-security.ts']],
  ['inline HTML injection', /dangerouslySetInnerHTML|insertAdjacentHTML|outerHTML\s*=|document\.write/, []],
  // DOM-created anchors, download assignments and JSX `<a download>`.
  ['download anchor', /createElement\(\s*['"]a['"]\s*\)|\.download\s*=|<a\b[^>]*\sdownload\b/, ['utils/download.ts']],
  ['export canvas', /createElement\(\s*['"]canvas['"]\s*\)/, ['utils/diagram-export.ts']],
  // FC4.5 review: no caller gets a 2D context, so nothing else can be drawn.
  ['2D canvas context', /\bCanvasRenderingContext2D\b|\.getContext\(/, ['utils/diagram-export.ts']],
  ['Web Storage', /\b(?:localStorage|sessionStorage)\b/, ['utils/persistence.ts']],
  ['IndexedDB', /\bindexedDB\b/, ['utils/local-gallery.ts']],
  ['history writes', /history\.(?:pushState|replaceState)/, ['hooks/useWorkspaceController.ts']],
  // FC3.3: one module enters and leaves the browser's full screen.
  ['Fullscreen API', /\b(?:requestFullscreen|exitFullscreen)\b/, ['components/AppLayout.tsx']],
  // FC4.2: one component decides which thumbnails are near the viewport.
  ['IntersectionObserver', /\bIntersectionObserver\b/, ['components/DiagramThumbnail.tsx']],
  ['thumbnail service instance', /(?<!function\s+)createThumbnailService\(/, ['utils/thumbnails.ts']],
  // FC3.1: CodeMirror is loaded at runtime by one module; the tokenizer uses types only.
  ['CodeMirror runtime import', /^\s*import\s+(?!type\b)[^'"]*?from\s+['"]@(?:codemirror|lezer)\//m, ['editor/codemirror.ts']],
  ['CodeMirror type import', /^\s*import\s+type\b[^'"]*?from\s+['"]@(?:codemirror|lezer)\//m, ['editor/mermaid-tokens.ts']],
  // FC4.4: one module registers the service worker; one reads reduced motion.
  ['service worker registration', /virtual:pwa-register|serviceWorker\.register\(/, ['pwa/register.ts']],
  ['reduced-motion media query', /prefers-reduced-motion/, ['hooks/useReducedMotion.ts']],
  // FC4.5: one module shares files and writes images to the clipboard.
  ['image clipboard and file sharing', /\bClipboardItem\b|\bfiles\s*[:}]|navigator\.canShare\(\s*\{\s*files/, ['utils/share-image.ts']],
];

test('the scanners recognize every import form and JSX download links', () => {
  const sample = code([
    "import { a } from './a';",
    "import type { B } from './b';",
    "export { c } from './c';",
    "import './d.css';",
    "const lazy = () => import('./e');",
    "const pane = lazy(() => import( \"./f\" ));",
    "// import './commented';",
  ].join('\n'));
  assert.deepEqual(specifiersOf(sample).sort(), ['./a', './b', './c', './d.css', './e', './f']);
  const anchor = owned.find(([name]) => name === 'download anchor')![1];
  assert.match('<a href={url} download="x.svg">', anchor);
  assert.match('<a\n  download\n  href={url}>', anchor);
  assert.doesNotMatch('<a href="/about">About</a>', anchor);
  assert.doesNotMatch('<abbr title="download">', anchor);
});

for (const [name, pattern, allowed] of owned) {
  test(`${name} stays in its owning module`, () => {
    assert.deepEqual(usersOf(pattern), allowed);
  });
}

test('the client import graph is acyclic', () => {
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (file: string, path: string[]) => {
    if (state.get(file) === 'done') return;
    assert.notEqual(state.get(file), 'visiting', 'import cycle: ' + [...path, file].join(' -> '));
    state.set(file, 'visiting');
    for (const next of graph.get(file)!) visit(next, [...path, file]);
    state.set(file, 'done');
  };
  for (const file of graph.keys()) visit(file, []);
});

test('domain and config modules stay free of React, DOM and I/O layers', () => {
  for (const [file, deps] of graph) {
    if (!/^(domain|config)\//.test(file)) continue;
    assert.ok(deps.every((dep) => dep.startsWith('config/')), `${file} imports ${deps.join(', ')}`);
    assert.doesNotMatch(code(files.get(file)!), /from\s+['"]react|\bwindow\.|\bdocument\.|\bfetch\(/, file);
  }
});

test('server code and client UI do not import each other', () => {
  const server = (file: string) => file === 'worker.ts' || file.startsWith('server/');
  const shared = new Set(['config/mermaid-config.ts', 'utils/mermaid-source.ts']);
  for (const [file, deps] of graph) {
    if (server(file)) {
      for (const dep of deps) assert.ok(server(dep) || shared.has(dep), `${file} imports client module ${dep}`);
    } else {
      for (const dep of deps) assert.ok(!server(dep), `${file} imports server module ${dep}`);
    }
  }
});

// App reads the theme preference, the workspace contract imports types only,
// the controller hooks own drafts, share links and history, and the view-state
// hook owns the restored layout (FC3.3).
test('only App, the workspace contract and controller hooks reach persistence', () => {
  const importers = [...graph].filter(([, deps]) => deps.includes('utils/persistence.ts')).map(([file]) => file).sort();
  assert.deepEqual(importers, [
    'App.tsx', 'hooks/useEditorFileActions.ts', 'hooks/useExportSettings.ts', 'hooks/useViewState.ts', 'hooks/useWorkspaceController.ts', 'hooks/workspace.ts',
  ]);
});

test('the viewer displays and delegates export without rendering or downloading itself', () => {
  const viewer = graph.get('MermaidViewer.tsx')!;
  assert.ok(!viewer.includes('utils/mermaid-render.ts'));
  assert.ok(!viewer.includes('utils/download.ts'));
  assert.ok(viewer.includes('hooks/useDiagramExport.ts'));
  // Components never schedule renders directly; AppLayout owns the single subscription.
  assert.deepEqual([...graph].filter(([, deps]) => deps.includes('hooks/useMermaidRender.ts')).map(([file]) => file),
    ['components/AppLayout.tsx']);
});

// FC4.3: the Export menu only offers actions; the FC1.3 export path (verified
// result, validation, download) stays in useDiagramExport and the services it calls.
test('the Export menu delegates export and is the one control for its preference', () => {
  const menu = 'components/ExportMenu.tsx';
  // FC4.4: web-share only answers whether to show Share…; sharing itself is
  // the file actions' job, like Copy link.
  assert.deepEqual(graph.get(menu), ['utils/web-share.ts', 'utils/diagram-export.ts', 'hooks/useExportSettings.ts']);
  assert.deepEqual(code(files.get(menu)!).match(/^.*['"]\.\.\/utils\/web-share['"].*$/gm), ["import { canShareLink } from '../utils/web-share';"]);
  // The export service is imported for its type alone, which the bundle drops.
  const service = code(files.get(menu)!).match(/^.*['"]\.\.\/utils\/diagram-export['"].*$/gm);
  assert.deepEqual(service, ["import type { ExportFormat } from '../utils/diagram-export';"]);
  assert.deepEqual(graph.get('MermaidViewer.tsx')!.filter((dep) => dep === menu), [menu]);
  // Single source: no other view shows or changes the export preferences
  // (useDiagramExport reads them when a download starts).
  // (The module path '../hooks/useExportSettings' is not a use.) FC4.5: the
  // Share image panel only reads the preference when it opens.
  assert.deepEqual(usersOf(/(?<!\/)\b(?:set|use)ExportSettings\b/).filter((file) => file.endsWith('.tsx')), [menu]);
  assert.match(code(files.get('components/ShareImagePanel.tsx')!), /import \{ getExportSettings \} from '\.\.\/hooks\/useExportSettings';/);
  assert.deepEqual(usersOf(/\bsetExportSettings\b/), ['components/ExportMenu.tsx', 'hooks/useExportSettings.ts']);
  // FC4.5: Share image… only opens the panel; the menu imports none of it.
  assert.doesNotMatch(code(files.get(menu)!), /ShareImagePanel|share-image|share-layout/);
});

// FC4.1: the art theme styles are a chunk of their own, loaded by the renderer.
test('chart theme styles are imported only dynamically, by the renderer', () => {
  const [staticImport, sideEffect, dynamicImport] = IMPORT_FORMS;
  const target = /(?:^|\/)config\/chart-themes$|^\.\/chart-themes$/;
  for (const [file, text] of files) {
    if (file === 'config/chart-themes.ts') continue;
    const source = code(text);
    // Type-only imports are erased from the bundle.
    const find = (form: RegExp) => [...source.matchAll(form)]
      .filter((m) => !/^\s*import\s+type\b/.test(m[0])).map((m) => m[1]).filter((s) => target.test(s));
    assert.deepEqual([...find(staticImport), ...find(sideEffect)], [], `${file} imports chart themes statically`);
    if (find(dynamicImport).length) assert.equal(file, 'utils/mermaid-render.ts', `${file} loads chart themes`);
  }
});

// FC3.1: the editor is ~100 KiB gzip and must stay out of the entry chunk.
test('CodeMirror is reached only through the dynamic import in CodeEditor', () => {
  const lazy = /(?:^|\/)editor\/(?:codemirror|mermaid-tokens)$/;
  const [staticImport, sideEffect, dynamicImport] = IMPORT_FORMS;
  for (const [file, text] of files) {
    if (file.startsWith('editor/')) continue;
    const source = code(text);
    const find = (form: RegExp) => [...source.matchAll(form)].map((m) => m[1]).filter((s) => lazy.test(s));
    assert.deepEqual([...find(staticImport), ...find(sideEffect)], [], `${file} imports the editor statically`);
    if (find(dynamicImport).length) assert.equal(file, 'components/CodeEditor.tsx', `${file} loads the editor`);
  }
});

test('the edit buffer and the tokenizer stay free of React, DOM and I/O', () => {
  for (const file of ['editor/edit-buffer.ts', 'editor/mermaid-tokens.ts']) {
    assert.deepEqual(graph.get(file), [], file);
    assert.doesNotMatch(code(files.get(file)!), /from\s+['"]react|\bwindow\.|\bdocument\.|\bfetch\(|localStorage/, file);
  }
});

// FC3.3: snippets and the command channel are listed and planned in the entry
// bundle, so they must not pull CodeMirror in, and they stay unit-testable.
test('snippets and editor commands stay free of React, DOM, I/O and CodeMirror', () => {
  // The snippet data is a chunk of its own: only the loader imports it, dynamically.
  // Type-only imports are erased from the bundle.
  const runtime = (text: string) => code(text).replace(/^\s*import\s+type\b.*$/gm, '');
  const importers = [...files].filter(([, text]) => /['"][./]*(?:editor\/)?snippets['"]/.test(runtime(text))).map(([file]) => file).sort();
  assert.deepEqual(importers, ['editor/snippet-loader.ts']);
  assert.deepEqual(graph.get('editor/snippets.ts'), ['editor/commands.ts']);
  assert.deepEqual(graph.get('editor/commands.ts'), []);
  for (const file of ['editor/snippets.ts', 'editor/commands.ts', 'editor/snippet-loader.ts', 'utils/view-shortcuts.ts']) {
    assert.doesNotMatch(code(files.get(file)!), /from\s+['"](?:react|@codemirror|@lezer)|\bwindow\.|\bdocument\.|\bfetch\(|localStorage/, file);
  }
});

// FC3.2: delay, gate, pause and hint decisions stay testable with injected
// clock and frame functions; the hook supplies the DOM ones.
test('the preview scheduler stays free of React and DOM', () => {
  const source = code(files.get('utils/preview.ts')!);
  assert.doesNotMatch(source, /from\s+['"]react|\bwindow\.|\bdocument\.|requestAnimationFrame|\bfetch\(|localStorage/);
  // Only types, config and the DOM-free edit-buffer constant.
  assert.deepEqual([...graph.get('utils/preview.ts')!].sort(),
    ['config/mermaid-config.ts', 'domain/document.ts', 'editor/edit-buffer.ts', 'utils/mermaid-security.ts']);
});

// FC4.2: the template library and the gallery route stay out of the entry chunk.
test('templates and the gallery page are imported only dynamically, each by one module', () => {
  const [staticImport, sideEffect, dynamicImport] = IMPORT_FORMS;
  const lazyModules: Array<[RegExp, string, string]> = [
    [/(?:^|\/)templates\/library$|^\.\/library$/, 'templates/library.ts', 'templates/loader.ts'],
    [/(?:^|\/)components\/GalleryPage$|^\.\/GalleryPage$/, 'components/GalleryPage.tsx', 'components/GalleryRoute.tsx'],
  ];
  for (const [target, self, loader] of lazyModules) {
    let loaders = 0;
    for (const [file, text] of files) {
      if (file === self) continue;
      const source = code(text);
      const find = (form: RegExp) => [...source.matchAll(form)]
        .filter((m) => !/^\s*import\s+type\b/.test(m[0])).map((m) => m[1]).filter((s) => target.test(s));
      assert.deepEqual([...find(staticImport), ...find(sideEffect)], [], `${file} imports ${self} statically`);
      if (find(dynamicImport).length) {
        assert.equal(file, loader, `${file} loads ${self}`);
        loaders += 1;
      }
    }
    assert.equal(loaders, 1, self);
  }
});

// The shared lazy-chunk loader is plain promise logic; the React parts live in
// components/ChunkRecovery.tsx. Owners pass their own import() thunk.
test('the retryable chunk loader stays free of React, DOM and dynamic imports', () => {
  const source = code(files.get('utils/retryable-import.ts')!);
  assert.doesNotMatch(source, /from\s+['"]react|\bwindow\.|\bdocument\.|\bfetch\(|localStorage|\bimport\(/);
  assert.deepEqual(graph.get('utils/retryable-import.ts'), []);
});

test('template data, gallery view helpers and the thumbnail service stay free of React and DOM globals', () => {
  for (const file of ['templates/library.ts', 'templates/loader.ts', 'domain/gallery-view.ts', 'utils/thumbnails.ts']) {
    assert.doesNotMatch(code(files.get(file)!), /from\s+['"]react|\bwindow\.|\bdocument\.|\bfetch\(|localStorage|indexedDB/, file);
  }
  // Thumbnails reach Mermaid only through the shared renderer and its queue.
  assert.ok(graph.get('utils/thumbnails.ts')!.includes('utils/mermaid-render.ts'));
  assert.deepEqual(graph.get('templates/library.ts'), ['editor/snippets.ts']);
});

test('the service worker registration is a lazy chunk, loaded only from main.tsx', () => {
  const [staticImport, sideEffect, dynamicImport] = IMPORT_FORMS;
  const target = /(?:^|\/)pwa\/register$|^\.\/register$/;
  for (const [file, text] of files) {
    const source = code(text);
    const find = (form: RegExp) => [...source.matchAll(form)]
      .filter((m) => !/^\s*import\s+type\b/.test(m[0])).map((m) => m[1]).filter((s) => target.test(s));
    assert.deepEqual([...find(staticImport), ...find(sideEffect)], [], `${file} imports the registration statically`);
    if (find(dynamicImport).length) assert.equal(file, 'main.tsx', `${file} loads the registration`);
  }
  assert.match(code(files.get('main.tsx')!), /import\(\s*['"]\.\/pwa\/register['"]\s*\)/);
});

// FC4.5: Share image is a lazy chunk. The panel, its layout maths and the
// share helpers never reach the entry; the canvas stays with the export
// service (the 'export canvas' rule above), so only validated SVG is drawn.
test('Share image is loaded only dynamically, by the viewer, and keeps its helpers to itself', () => {
  const [staticImport, sideEffect, dynamicImport] = IMPORT_FORMS;
  const lazyModules: Array<[RegExp, string, string]> = [
    [/(?:^|\/)components\/ShareImagePanel$|^\.\/ShareImagePanel$/, 'components/ShareImagePanel.tsx', 'MermaidViewer.tsx'],
  ];
  for (const [target, self, loader] of lazyModules) {
    for (const [file, text] of files) {
      if (file === self) continue;
      const source = code(text);
      const find = (form: RegExp) => [...source.matchAll(form)]
        .filter((m) => !/^\s*import\s+type\b/.test(m[0])).map((m) => m[1]).filter((s) => target.test(s));
      assert.deepEqual([...find(staticImport), ...find(sideEffect)], [], `${file} imports ${self} statically`);
      if (find(dynamicImport).length) assert.equal(file, loader, `${file} loads ${self}`);
    }
  }
  for (const helper of ['utils/share-layout.ts', 'utils/share-image.ts']) {
    const importers = [...graph].filter(([, deps]) => deps.includes(helper)).map(([file]) => file);
    assert.deepEqual(importers, ['components/ShareImagePanel.tsx'], helper);
  }
  // The panel reaches Mermaid and the canvas only through the export service.
  const panel = graph.get('components/ShareImagePanel.tsx')!;
  assert.ok(panel.includes('utils/diagram-export.ts'));
  for (const forbidden of ['utils/mermaid-render.ts', 'utils/mermaid-security.ts']) assert.ok(!panel.includes(forbidden), forbidden);
  assert.doesNotMatch(code(files.get('components/ShareImagePanel.tsx')!), /getContext\(|new\s+Image\(|\.svg\b(?!\s*,)/);
});

test('the share layout maths stay free of React, DOM and I/O', () => {
  assert.deepEqual(graph.get('utils/share-layout.ts'), []);
  assert.doesNotMatch(code(files.get('utils/share-layout.ts')!), /from\s+['"]react|\bwindow\.|\bdocument\.|\bnavigator\b|\bfetch\(|localStorage/);
});

// FC4.5 review: the share panel hands the rasterizer plain data (a frame and
// text lines), never a callback that could draw something else.
test('the rasterizer frame and text lines are data only', () => {
  const source = code(files.get('utils/diagram-export.ts')!);
  for (const name of ['RasterFrame', 'RasterText']) {
    const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(source)?.[1];
    assert.ok(body, name);
    assert.doesNotMatch(body, /=>|\bFunction\b|\(\s*[\w]+\s*:/, `${name} has a function member`);
  }
});

