// FC4.5: hands a PNG to the system share sheet or the clipboard. Loaded only
// by the Share image panel (a lazy chunk). Nothing here uploads anything:
// the sheet is the user's choice of where the file goes.

import type { ShareOutcome } from './web-share';

/** Whether this browser can share these files (iOS/macOS Safari, Android, Windows Chrome/Edge). */
export function canShareFiles(files: File[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

/** A tiny file of the same type, to ask before the real image exists. */
export function probeFiles() {
  return [new File([new Uint8Array(0)], 'diagram.png', { type: 'image/png' })];
}

const outcomeOf = (error: unknown): ShareOutcome =>
  error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unavailable';

/**
 * Opens the share sheet with files only. No title or text: iOS targets differ
 * in how they treat text next to a file (some save or post only the text),
 * and that was not tried on devices (FC4.5 review). Deliberately not async: navigator.share
 * runs before anything else, inside the click that asked for it, because
 * Safari opens the sheet only with that user activation. A dismissed sheet
 * is 'cancelled'; a refusal (no activation, files the platform rejects) is
 * 'unavailable'.
 */
export function shareFiles(files: File[]): Promise<ShareOutcome> {
  if (!canShareFiles(files)) return Promise.resolve('unavailable');
  let sharing: Promise<void>;
  try {
    sharing = navigator.share({ files });
  } catch (error) {
    return Promise.resolve(outcomeOf(error));
  }
  return sharing.then(() => 'shared' as const, outcomeOf);
}

export function canCopyImage(): boolean {
  if (typeof ClipboardItem !== 'function' || typeof navigator === 'undefined' || typeof navigator.clipboard?.write !== 'function') {
    return false;
  }
  const supports = (ClipboardItem as { supports?: (type: string) => boolean }).supports;
  return typeof supports !== 'function' || supports('image/png');
}

/**
 * Writes a PNG to the clipboard. Not async either: the ClipboardItem is made
 * in the click. Given a Promise (the image is still being made), Safari keeps
 * the click's permission while it resolves.
 */
export function copyImage(png: Blob | Promise<Blob>): Promise<boolean> {
  if (!canCopyImage()) return Promise.resolve(false);
  try {
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}
