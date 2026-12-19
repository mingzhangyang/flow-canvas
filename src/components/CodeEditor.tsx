import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createEditBuffer } from '../editor/edit-buffer';
import { applyEdit, type EditPlan, type EditorCommand, type EditorCommands } from '../editor/commands';
import type { EditorSync } from '../hooks/workspace';
import { errorLine } from '../editor/error-line';

// CodeMirror is ~100 KiB gzip, so it is loaded on demand. The import starts
// when this module is evaluated, overlapping the first render.
type EditorModule = typeof import('../editor/codemirror');
let editorModule: Promise<EditorModule> | null = null;
function loadEditorModule() {
  editorModule ??= import('../editor/codemirror').catch((error: unknown) => {
    editorModule = null;
    throw error;
  });
  return editorModule;
}
loadEditorModule().catch(() => {});

type EditorSnapshot = import('../editor/codemirror').EditorSnapshot;

// The editor unmounts when the mobile view switches to Preview, when another
// side tab opens and across the desktop breakpoint. Its undo history,
// selection and scroll are kept here for the document they belong to, so
// coming back does not start a fresh editor. One editor exists at a time.
let kept: { docKey: symbol; snapshot: EditorSnapshot } | null = null;

interface TextSurface {
  text(): string;
  reset(doc: string): void;
  replace(doc: string): void;
  /** The cursor position. */
  head(): number;
  apply(plan: EditPlan): void;
  undo(): void;
  redo(): void;
  focus(): void;
  destroy(): void;
}

interface CodeEditorProps {
  value: string;
  /** Identity of the document (its lineage). A new key replaces text and undo history. */
  docKey: symbol;
  onCodeChange: (value: string) => void;
  /** Every document read runs the bound flush first; pending state marks the preview stale. */
  sync: EditorSync;
  /** FC3.3: inserts, undo, redo and focus from menus and shortcuts. */
  commands: EditorCommands;
  /** FC3.3: wrap long lines (small screens). Read at mount. */
  wrap?: boolean;
}

const LABEL = 'Mermaid code editor';
const PLACEHOLDER = 'Enter Mermaid syntax here...';
const surfaceClass = 'code-editor h-full min-h-0 w-full overflow-hidden bg-background/20 font-mono text-base leading-relaxed shadow-inner md:text-sm';

export function CodeEditor({ value, docKey, onCodeChange, sync, commands, wrap = false }: CodeEditorProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const hintId = useId();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const surfaceRef = useRef<TextSurface | null>(null);
  const moduleRef = useRef<EditorModule | null>(null);
  const latest = useRef({ value, docKey, onCodeChange, wrap });
  latest.current = { value, docKey, onCodeChange, wrap };
  const shownKey = useRef(docKey);
  const [buffer] = useState(() => createEditBuffer((text) => latest.current.onCodeChange(text),
    { onPendingChange: sync.setPending }));

  useEffect(() => {
    let active = true;
    loadEditorModule().then((module) => {
      moduleRef.current = module;
      if (active) setStatus('ready');
    }, () => {
      if (active) setStatus('failed');
    });
    return () => { active = false; };
  }, []);

  // Every read of the document flushes first, so Save, share and navigation
  // see the text on screen. Unmounting (mobile Preview, other tabs) flushes too.
  useEffect(() => {
    const unbind = sync.bind(buffer.flush);
    return () => {
      buffer.flush();
      unbind();
    };
  }, [sync, buffer]);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') buffer.flush();
    };
    // beforeunload comes first on a reload or close, before the page starts
    // unloading; pagehide still covers exits that skip it.
    window.addEventListener('beforeunload', buffer.flush);
    window.addEventListener('pagehide', buffer.flush);
    document.addEventListener('visibilitychange', flushWhenHidden);
    return () => {
      window.removeEventListener('beforeunload', buffer.flush);
      window.removeEventListener('pagehide', buffer.flush);
      document.removeEventListener('visibilitychange', flushWhenHidden);
    };
  }, [buffer]);

  useLayoutEffect(() => {
    let surface: TextSurface | null = null;
    let keep = () => {};
    let unsubscribeErrorLine = () => {};
    if (status === 'ready' && hostRef.current && moduleRef.current) {
      const editor = moduleRef.current.createMermaidEditor({
        parent: hostRef.current,
        doc: latest.current.value,
        onEdit: () => buffer.edit(editor.text),
        onBlur: buffer.flush,
        onRenderRequest: sync.requestRender,
        label: LABEL,
        describedBy: hintId,
        placeholderText: PLACEHOLDER,
        wrap: latest.current.wrap,
        restore: kept?.docKey === latest.current.docKey ? kept.snapshot : undefined,
      });
      kept = null;
      // A kept snapshot can be older than the document's text (an outside
      // writer while unmounted); apply the current text as an edit that keeps
      // the undo history.
      if (editor.text() !== latest.current.value) editor.replace(latest.current.value);
      surface = editor;
      // FC4.4: mark the line the current preview error names.
      editor.markErrorLine(errorLine.get());
      unsubscribeErrorLine = errorLine.subscribe(() => editor.markErrorLine(errorLine.get()));
      // Keyed by the document shown at unmount: New, Open or an example
      // replace the document in place without remounting.
      keep = () => { kept = { docKey: shownKey.current, snapshot: editor.snapshot() }; };
    } else if (status === 'failed' && textareaRef.current) {
      const textarea = textareaRef.current;
      textarea.value = latest.current.value;
      const set = (doc: string) => { textarea.value = doc; };
      const edit = () => buffer.edit(() => textarea.value);
      // The basic editor's undo is the browser's, best effort.
      const native = (command: 'undo' | 'redo') => () => {
        textarea.focus();
        document.execCommand(command);
      };
      surface = {
        text: () => textarea.value,
        head: () => textarea.selectionEnd,
        reset: set,
        replace: set,
        apply(plan) {
          textarea.focus();
          // insertText goes through the browser's editing, so the browser's
          // undo can take it back. setRangeText would not enter the undo stack;
          // it stays as the fallback where insertText is unsupported.
          textarea.setSelectionRange(plan.from, plan.to);
          const typed = plan.insert === '' ? document.execCommand('delete') : document.execCommand('insertText', false, plan.insert);
          if (!typed || textarea.value.slice(plan.from, plan.from + plan.insert.length) !== plan.insert) {
            textarea.setRangeText(plan.insert, plan.from, plan.to);
          }
          textarea.setSelectionRange(plan.anchor, plan.head);
          edit();
        },
        undo: native('undo'),
        redo: native('redo'),
        focus: () => textarea.focus(),
        destroy: () => {},
      };
    }
    if (!surface) return;
    shownKey.current = latest.current.docKey;
    surfaceRef.current = surface;
    const target = surface;
    // FC3.3: commands commit typed text first and their own edit at once.
    const unbindCommands = commands.bind((command: EditorCommand) => {
      if (command.kind === 'focus') {
        target.focus();
        return;
      }
      applyEdit(buffer, () => {
        if (command.kind === 'undo') target.undo();
        else if (command.kind === 'redo') target.redo();
        else {
          // Planned after the flush, on the text as it is now.
          target.apply(command.plan(target.text(), target.head()));
        }
      });
    });
    return () => {
      unbindCommands();
      unsubscribeErrorLine();
      buffer.flush();
      keep();
      surfaceRef.current = null;
      surface.destroy();
    };
  }, [status, buffer, hintId, sync, commands]);

  // Text from outside: a new document resets the editor, a same-document
  // change is applied unless the editor holds newer, unsynced text.
  // Contract: every writer of the draft goes through the workspace
  // controller, whose reads flush this editor first, so pending text is
  // committed before an outside change lands and is never silently lost. A
  // future writer (for example FC5's AI insert) must do the same; a change
  // that bypassed the flush would be overwritten here by the next flush.
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    if (docKey !== shownKey.current) {
      shownKey.current = docKey;
      buffer.discard();
      surface.reset(value);
      return;
    }
    if (!buffer.pending && surface.text() !== value) surface.replace(value);
  }, [value, docKey, buffer]);

  const hint = (
    <p id={hintId} className="sr-only">
      Tab inserts indentation. Press Escape, then Tab, to move focus out of the editor.
    </p>
  );

  if (status === 'failed') {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <p role="status" className="border-b border-border/60 px-4 py-1.5 text-xs text-muted-foreground">
          The full editor could not be loaded. Using the basic editor.
        </p>
        <textarea
          ref={textareaRef}
          onInput={() => buffer.edit(() => textareaRef.current?.value ?? '')}
          onBlur={buffer.flush}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              sync.requestRender();
            }
          }}
          className={`${surfaceClass} flex-1 resize-none whitespace-pre border-none p-5 outline-none focus-visible:ring-0`}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          id="mermaid-editor"
          aria-label={LABEL}
          placeholder={PLACEHOLDER}
        />
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <div className={`${surfaceClass} overflow-auto p-5`} aria-busy="true">
        <p role="status" className="sr-only">Loading editor…</p>
        <pre className="whitespace-pre text-muted-foreground">{value || PLACEHOLDER}</pre>
      </div>
    );
  }

  return (
    <>
      {hint}
      <div ref={hostRef} className={surfaceClass} />
    </>
  );
}
