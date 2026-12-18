import { useState } from 'react';
import type { ViewState } from '../domain/view-state';
import { loadViewState, persistViewState } from '../utils/persistence';

const ZOOM_WRITE_DELAY = 250;

export interface ViewStore {
  /** The state read at page load. */
  readonly initial: ViewState;
  /** The latest state, for parts that remount (the viewer, the split). */
  current(): ViewState;
  save(patch: Partial<ViewState>): void;
  /** Zoom changes come in bursts (wheel, pinch); they are written at most every 250 ms. */
  saveZoom(zoom: ViewState['zoom']): void;
}

// FC3.3: restores the split, side tab, preview zoom and mobile view. Held
// outside React state: nothing here re-renders the app, and nothing is written
// per keystroke.
export function createViewStore(): ViewStore {
  const initial = loadViewState();
  let current = initial;
  let zoomTimer: ReturnType<typeof setTimeout> | null = null;
  const write = () => {
    if (zoomTimer !== null) clearTimeout(zoomTimer);
    zoomTimer = null;
    persistViewState(current);
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (zoomTimer !== null) write(); });
  return {
    initial,
    current: () => current,
    save(patch) {
      current = { ...current, ...patch };
      write();
    },
    saveZoom(zoom) {
      if (zoom === current.zoom) return;
      current = { ...current, zoom };
      zoomTimer ??= setTimeout(write, ZOOM_WRITE_DELAY);
    },
  };
}

export function useViewState() {
  const [store] = useState(createViewStore);
  return store;
}
