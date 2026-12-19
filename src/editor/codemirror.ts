// The only module that loads CodeMirror at runtime. components/CodeEditor.tsx
// reaches it through a dynamic import so the editor stays out of the entry chunk.
import { Annotation, EditorSelection, EditorState, RangeSet, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration, EditorView, GutterMarker, gutterLineClass, highlightActiveLineGutter, highlightSpecialChars, keymap,
  lineNumbers, placeholder, type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab, isolateHistory, redo, undo } from '@codemirror/commands';
import { bracketMatching, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { classHighlighter } from '@lezer/highlight';
import { mermaidStreamParser } from './mermaid-tokens';
import type { EditPlan } from './commands';

export interface MermaidEditorOptions {
  parent: HTMLElement;
  doc: string;
  /** Called after every change made by the user. Reading the text is left to the caller. */
  onEdit: () => void;
  onBlur: () => void;
  /** Mod-Enter: render the preview now. */
  onRenderRequest: () => void;
  label: string;
  describedBy: string;
  placeholderText: string;
  /** FC3.3: wrap long lines (small screens). */
  wrap?: boolean;
  /** State kept by snapshot() from an earlier editor on the same document. */
  restore?: EditorSnapshot;
}

/** Text, selection, undo history and scroll position, kept across a remount. */
export interface EditorSnapshot {
  readonly state: unknown;
  readonly scroll: StateEffect<unknown>;
}

export interface MermaidEditor {
  text(): string;
  /** Replaces the whole document and its undo history (a different document). */
  reset(doc: string): void;
  /** Replaces the text inside the same document, keeping undo history. */
  replace(doc: string): void;
  /** The main cursor position. */
  head(): number;
  /** FC3.3: a user edit (snippet or starter) as its own undo step, then focus. */
  apply(plan: EditPlan): void;
  undo(): void;
  redo(): void;
  focus(): void;
  /** FC4.4: marks the line a preview error names (1-based), or clears it. */
  markErrorLine(line: number | null): void;
  snapshot(): EditorSnapshot;
  destroy(): void;
}

const mermaid = StreamLanguage.define(mermaidStreamParser);

// FC4.4: the error line. A line decoration and a gutter class for the line the
// last render's error names. Any edit clears it (the number belongs to the
// rendered text), and the next failed render marks it again. Mapping it through
// edits instead broke typing in Firefox: replacing the whole text right after
// an error was marked left the editor empty in CI.
const setErrorLine = StateEffect.define<number | null>();
const errorLineDecoration = Decoration.line({ class: 'cm-fc-error-line' });
const errorGutter = new class extends GutterMarker { elementClass = 'cm-fc-error-gutter'; }();
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = tr.docChanged ? Decoration.none : value;
    for (const effect of tr.effects) {
      if (!effect.is(setErrorLine)) continue;
      const line = effect.value;
      next = line !== null && line <= tr.state.doc.lines
        ? Decoration.set([errorLineDecoration.range(tr.state.doc.line(line).from)])
        : Decoration.none;
    }
    return next;
  },
  provide: (field) => [
    EditorView.decorations.from(field),
    gutterLineClass.from(field, (set) => {
      const markers: ReturnType<GutterMarker['range']>[] = [];
      set.between(0, Number.MAX_SAFE_INTEGER, (from) => { markers.push(errorGutter.range(from)); });
      return RangeSet.of(markers);
    }),
  ],
});
// Marks text the app pushed in, which must not echo back as an edit.
const external = Annotation.define<boolean>();

// Colors come from the app's CSS variables, so `.dark` restyles the editor
// without reconfiguring or remounting it. Token colors live in index.css.
const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--foreground)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    lineHeight: '1.625',
  },
  '.cm-content': { padding: '1.25rem 0', caretColor: 'var(--primary)' },
  '.cm-line': { padding: '0 1.25rem 0 0.75rem' },
  // Native caret and selection (no drawSelection layer), see extensions().
  '.cm-content ::selection': { backgroundColor: 'color-mix(in oklch, var(--primary) 26%, transparent)' },
  '.cm-gutters': {
    backgroundColor: 'transparent', color: 'var(--muted-foreground)', border: 'none', paddingLeft: '0.5rem',
  },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--foreground)' },
  '.cm-placeholder': { color: 'var(--muted-foreground)' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'color-mix(in oklch, var(--primary) 18%, transparent)', outline: 'none',
  },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in oklch, var(--accent) 40%, transparent)' },
  '.cm-searchMatch-selected': { backgroundColor: 'color-mix(in oklch, var(--accent) 70%, transparent)' },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in oklch, var(--primary) 12%, transparent)' },
  '.cm-panels': { backgroundColor: 'var(--popover)', color: 'var(--popover-foreground)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
  '.cm-textfield, .cm-button': { fontSize: 'inherit' },
});

function extensions(options: MermaidEditorOptions): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    // No drawSelection() or highlightActiveLine(): FC3.1 measured them at
    // 8-11 ms extra per key to the next frame at 4x CPU throttling (their
    // layers are measured and redrawn on every keystroke). The browser's own
    // caret and selection are used instead; the gutter still marks the line.
    bracketMatching(),
    highlightSelectionMatches(),
    search({ top: false }),
    indentUnit.of('  '),
    mermaid,
    syntaxHighlighting(classHighlighter),
    placeholder(options.placeholderText),
    options.wrap ? EditorView.lineWrapping : [],
    // App shortcuts (Mod-S, Shift-Mod-S, Mod-O, Mod-N, Shift-Mod-C) are not
    // bound here, so they reach the window listener. Escape then Tab leaves the
    // editor (CodeMirror's tab-focus escape).
    // FC3.2: Mod-Enter renders the preview now. It replaces CodeMirror's
    // insertBlankLine on Mod-Enter; Enter still inserts a line.
    keymap.of([
      { key: 'Mod-Enter', run: () => { options.onRenderRequest(); return true; } },
      ...searchKeymap, ...historyKeymap, indentWithTab, ...defaultKeymap,
    ]),
    EditorView.contentAttributes.of({
      'aria-label': options.label,
      'aria-describedby': options.describedBy,
      id: 'mermaid-editor',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      translate: 'no',
    }),
    EditorView.updateListener.of((update) => {
      // Typing, commands, undo, search-replace: anything but the app's own replace.
      if (update.docChanged && update.transactions.some((tr) => tr.docChanged && !tr.annotation(external))) {
        options.onEdit();
      }
    }),
    EditorView.domEventHandlers({ blur: () => { options.onBlur(); } }),
    errorLineField,
    theme,
  ];
}

export function createMermaidEditor(options: MermaidEditorOptions): MermaidEditor {
  const stateFor = (doc: string) => EditorState.create({ doc, extensions: extensions(options) });
  // The kept state is rebuilt through JSON with this editor's extensions, so
  // its listeners call this editor's callbacks, not the destroyed one's.
  const restored = options.restore
    && EditorState.fromJSON(options.restore.state, { extensions: extensions(options) }, { history: historyField });
  const view = new EditorView({ state: restored || stateFor(options.doc), parent: options.parent });
  if (restored) view.dispatch({ effects: options.restore!.scroll });

  return {
    text: () => view.state.doc.toString(),
    reset(doc) {
      view.setState(stateFor(doc));
    },
    replace(doc) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc }, annotations: external.of(true) });
    },
    head: () => view.state.selection.main.head,
    apply(plan) {
      // Not marked external: it is the user's edit, so it syncs like typing
      // and stays in the undo history, isolated from the keys around it.
      view.dispatch({
        changes: { from: plan.from, to: plan.to, insert: plan.insert },
        selection: EditorSelection.single(plan.anchor, plan.head),
        annotations: isolateHistory.of('full'),
        scrollIntoView: true,
        userEvent: 'input.paste',
      });
      view.focus();
    },
    undo: () => { undo(view); },
    redo: () => { redo(view); },
    focus: () => view.focus(),
    markErrorLine: (line) => {
      // Only dispatch a real change, so clearing an already clear marker (as
      // every edit does) never adds a transaction while input is handled.
      const current = view.state.field(errorLineField);
      const marked = current.size ? view.state.doc.lineAt(current.iter().from).number : null;
      if (marked === (line !== null && line <= view.state.doc.lines ? line : null)) return;
      view.dispatch({ effects: setErrorLine.of(line) });
    },
    snapshot: () => ({ state: view.state.toJSON({ history: historyField }), scroll: view.scrollSnapshot() }),
    destroy: () => view.destroy(),
  };
}
