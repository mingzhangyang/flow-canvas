// FC3.3: the channel from menus and shortcuts to the mounted editor.
// DOM-free. When no editor is mounted (another side tab, the mobile Preview
// view, the editor chunk still loading), the latest command waits and runs
// when an editor binds.

/** A text edit: replace `from`–`to` with `insert`, then select `anchor`–`head`. */
export interface EditPlan {
  from: number;
  to: number;
  insert: string;
  /** Selection after the edit, in the new document. */
  anchor: number;
  head: number;
}

export type EditorCommand =
  /**
   * Snippets and starters. The plan is computed by the editor on its text as
   * it is after the flush, so the snippet data stays out of the entry bundle
   * and out of the editor.
   */
  | { kind: 'edit'; label: string; replacesText: boolean; plan: (doc: string, head: number) => EditPlan }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'focus' };

export interface EditorCommands {
  run(command: EditorCommand): void;
  bind(handler: (command: EditorCommand) => void): () => void;
  readonly bound: boolean;
}

export function createEditorCommands(): EditorCommands {
  let handler: ((command: EditorCommand) => void) | null = null;
  let waiting: EditorCommand | null = null;
  return {
    run(command) {
      if (handler) handler(command);
      else waiting = command;
    },
    bind(next) {
      handler = next;
      const command = waiting;
      waiting = null;
      if (command) next(command);
      return () => {
        if (handler === next) handler = null;
      };
    },
    get bound() {
      return handler !== null;
    },
  };
}

/**
 * The one way a command changes text: typed text the editor still holds is
 * committed first, so it is never lost or merged into the command's edit, and
 * the edit is committed at once afterwards.
 */
export function applyEdit(buffer: { flush(): void }, edit: () => void) {
  buffer.flush();
  edit();
  buffer.flush();
}
