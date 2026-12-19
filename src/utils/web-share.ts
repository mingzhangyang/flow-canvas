/**
 * FC4.4: the system share sheet (Web Share API) for the share link, where
 * the browser has one: iOS and macOS Safari, Android, Chrome and Edge on
 * Windows and ChromeOS. Elsewhere (Firefox on desktop, Chrome on Linux) the
 * Share item is not shown and Copy link remains.
 */
export function canShareLink(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  try {
    return typeof navigator.canShare !== 'function' || navigator.canShare({ url: window.location.origin });
  } catch {
    return false;
  }
}

export type ShareOutcome = 'shared' | 'cancelled' | 'unavailable';

/**
 * Opens the share sheet with a link. Must run in the click that asked for it
 * (browsers require a user gesture), so nothing async may come before it.
 * A dismissed sheet is 'cancelled'; any other failure (no gesture, a link the
 * platform refuses) is 'unavailable', and the caller copies the link instead.
 */
export async function shareLink(data: { title: string; url: string }): Promise<ShareOutcome> {
  if (!canShareLink()) return 'unavailable';
  try {
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}
