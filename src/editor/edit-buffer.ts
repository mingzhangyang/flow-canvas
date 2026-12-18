// FC3.1: CodeMirror owns the text. A keystroke only re-arms one trailing
// timer; the text is read and committed to the document model once per pause.
// DOM-free so it can be unit tested with an injected clock.

// With the preview's 30 ms text delay this keeps last key -> Mermaid start at 150 ms.
export const EDIT_SYNC_DELAY = 120;

type Later = (run: () => void, ms: number) => () => void;

const schedule: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export interface EditBuffer {
  /** Records that the text changed. `read` is called only when the buffer flushes. */
  edit(read: () => string): void;
  /** Commits pending text now. A no-op when nothing is pending. */
  flush(): void;
  /** Drops pending text without committing it. */
  discard(): void;
  readonly pending: boolean;
}

export function createEditBuffer(commit: (text: string) => void, delay = EDIT_SYNC_DELAY, later = schedule,
  onPendingChange: (pending: boolean) => void = () => {}): EditBuffer {
  let read: (() => string) | null = null;
  let cancel = () => {};

  // Reported on the first edit of a burst and when it is committed or dropped,
  // never once per keystroke.
  function setRead(next: (() => string) | null) {
    const changed = (read === null) !== (next === null);
    read = next;
    if (changed) onPendingChange(next !== null);
  }

  function stop() {
    cancel();
    cancel = () => {};
  }

  function flush() {
    stop();
    const pending = read;
    if (!pending) return;
    // Clear first: committing reads the draft, which flushes again. Commit
    // before reporting, so the preview never sees "synced" with the old text.
    read = null;
    commit(pending());
    if (read === null) onPendingChange(false);
  }

  return {
    edit(next) {
      setRead(next);
      stop();
      cancel = later(flush, delay);
    },
    flush,
    discard() {
      stop();
      setRead(null);
    },
    get pending() {
      return read !== null;
    },
  };
}
