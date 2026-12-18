// FC3.3: Alt (Option) shortcuts for the preview. DOM-free: the caller says
// where focus is. Ctrl/Cmd with +, - and 0 stay with the browser's page zoom.

export type ViewShortcut = 'zoom-in' | 'zoom-out' | 'fit' | 'switch-view' | 'fullscreen';

/** Where the key went: the Mermaid editor, another text field, or anything else. */
export type ShortcutTarget = 'editor' | 'text-field' | 'other';

// Physical keys, and the characters they give without Option. Outside text
// fields the physical key is enough. In the editor a shortcut is taken only
// when the key gives its own character, which is what Alt does on Windows and
// Linux. On macOS, Option types a character instead (π, ≠, –, º on a US
// layout, and characters people need on other layouts), so the key is left
// for typing.
const KEYS: Record<string, [ViewShortcut, readonly string[]]> = {
  Equal: ['zoom-in', ['=', '+']],
  NumpadAdd: ['zoom-in', ['+']],
  Minus: ['zoom-out', ['-']],
  NumpadSubtract: ['zoom-out', ['-']],
  Digit0: ['fit', ['0']],
  Numpad0: ['fit', ['0']],
  KeyP: ['switch-view', ['p', 'P']],
  Enter: ['fullscreen', ['Enter']],
  NumpadEnter: ['fullscreen', ['Enter']],
};

export interface ShortcutContext {
  target: ShortcutTarget;
  /** A menu, the mobile sheet or a dialog is open: shortcuts would act behind it. */
  blocked: boolean;
}

export function viewShortcut(
  event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'code' | 'key'>,
  { target, blocked }: ShortcutContext,
): ViewShortcut | null {
  // Alt with Ctrl or Meta is AltGr or another app's chord, never ours.
  if (blocked || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const entry = KEYS[event.code];
  if (!entry || target === 'text-field') return null;
  if (target === 'editor' && !entry[1].includes(event.key)) return null;
  return entry[0];
}
