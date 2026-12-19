// FC4.4: the line a preview error names ("Parse error on line 4"), shared from
// the layout (always mounted) to the editor (mounted only on the Code view on
// phones). DOM-free.

type Listener = () => void;
let line: number | null = null;
const listeners = new Set<Listener>();

export function errorLineOf(error: string): number | null {
  const match = error.match(/\bline\s+(\d+)\b/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

export const errorLine = {
  get: () => line,
  set(next: number | null) {
    if (next === line) return;
    line = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
