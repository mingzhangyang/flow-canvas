// FC3.3: how the workspace was laid out, restored on the next visit
// (utils/persistence.ts stores it). Pure, so it can be checked in unit tests.

export type ViewZoom = 'fit' | number;

export interface ViewState {
  /** The editor's share of the desktop split, in percent. */
  split: number;
  sideTab: 'code' | 'config' | 'local';
  /** Preview zoom: fit to the view, or a scale the user chose. */
  zoom: ViewZoom;
  mobileView: 'editor' | 'preview';
}

export const SPLIT_MIN = 20;
export const SPLIT_MAX = 80;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 10;

export const DEFAULT_VIEW_STATE: ViewState = { split: 35, sideTab: 'code', zoom: 'fit', mobileView: 'preview' };

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** Each field is checked on its own; a bad one falls back without discarding the rest. */
export function parseViewState(raw: string | null): ViewState {
  if (raw === null) return DEFAULT_VIEW_STATE;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(raw);
  } catch {
    return DEFAULT_VIEW_STATE;
  }
  if (!value || typeof value !== 'object' || value.v !== 1) return DEFAULT_VIEW_STATE;
  const d = DEFAULT_VIEW_STATE;
  return {
    split: inRange(value.split, SPLIT_MIN, SPLIT_MAX) ? value.split : d.split,
    sideTab: value.sideTab === 'code' || value.sideTab === 'config' || value.sideTab === 'local' ? value.sideTab : d.sideTab,
    zoom: value.zoom === 'fit' || inRange(value.zoom, ZOOM_MIN, ZOOM_MAX) ? value.zoom as ViewZoom : d.zoom,
    mobileView: value.mobileView === 'editor' || value.mobileView === 'preview' ? value.mobileView : d.mobileView,
  };
}
