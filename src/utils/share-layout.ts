// FC4.5: the maths behind "Share image…". Pure, so it is unit-tested and the
// panel (a lazy chunk) only draws what this module decides.

export type ShareLayoutId = 'original' | 'portrait-3-4' | 'portrait-4-5' | 'square' | 'story';

export interface ShareLayoutOption {
  id: ShareLayoutId;
  /** Short name on the radio. */
  label: string;
  /** Who the ratio is for, short enough for a phone-sized tile. */
  hint: string;
  /** The hint for screen readers, when the short one differs. */
  spokenHint?: string;
  /** Language of the hint when it is not English. */
  hintLang?: string;
  /** Fixed canvas size; null keeps the diagram's own ratio. */
  size: { width: number; height: number } | null;
}

/** Owner decision (FC4.5): the list and its order are listed in the PR. */
export const SHARE_LAYOUTS: readonly ShareLayoutOption[] = [
  { id: 'original', label: 'Original', hint: 'Diagram', spokenHint: 'diagram ratio', size: null },
  { id: 'portrait-3-4', label: '3:4', hint: '小红书', hintLang: 'zh', spokenHint: 'Xiaohongshu', size: { width: 1080, height: 1440 } },
  { id: 'portrait-4-5', label: '4:5', hint: 'Instagram', size: { width: 1080, height: 1350 } },
  { id: 'square', label: '1:1', hint: 'Square', size: { width: 1080, height: 1080 } },
  { id: 'story', label: '9:16', hint: 'Stories', size: { width: 1080, height: 1920 } },
];

export const DEFAULT_SHARE_LAYOUT: ShareLayoutId = 'original';

export function isShareLayoutId(value: unknown): value is ShareLayoutId {
  return SHARE_LAYOUTS.some((layout) => layout.id === value);
}

/** Every size below is for a 1080 px wide image and scales with it. */
export const BASE_WIDTH = 1080;
export const PADDING = 64;
const CAPTION_FONT = 40;
const CAPTION_BAND = 88; // the caption line plus the gap under it
const MARK_FONT = 22;
const MARK_BAND = 48; // the gap above the mark plus its line
/** Small diagrams are enlarged, but not into a cartoon. */
export const MAX_UPSCALE = 3;
/** iOS refuses canvases over about 16.7 MP; stay well below it. */
export const MAX_SIDE = 4096;
export const MAX_PIXELS = 12_000_000;
/** Below half size, Mermaid's 16 px text is about 8 px in a 1080 px image. */
export const READABLE_SCALE = 0.5;

export interface ShareLayoutInput {
  /** The diagram's own size in CSS pixels (getSvgDimensions). */
  width: number;
  height: number;
  layout: ShareLayoutId;
  caption?: boolean;
  mark?: boolean;
}

export interface TextBox {
  /** Center x and baseline y of the line. */
  x: number;
  y: number;
  maxWidth: number;
  fontSize: number;
}

export interface ShareFrame {
  /** The canvas, whole pixels. */
  width: number;
  height: number;
  /** Where the diagram is drawn, and at what scale of its own size. */
  x: number;
  y: number;
  drawWidth: number;
  drawHeight: number;
  scale: number;
  padding: number;
  caption: TextBox | null;
  mark: TextBox | null;
  /** The diagram's text would be drawn below READABLE_SCALE. */
  tooSmall: boolean;
  /** The pixel cap made the image smaller than the layout asked for. */
  capped: boolean;
}

const positive = (n: number) => Number.isFinite(n) && n > 0;

/**
 * Centers the whole diagram on the canvas with even padding; never crops it.
 * Fixed layouts keep their size and scale the diagram to fit; Original keeps
 * the diagram's ratio at least BASE_WIDTH wide. Both stay under the pixel cap.
 */
export function computeShareFrame({ width, height, layout, caption = false, mark = false }: ShareLayoutInput): ShareFrame {
  if (!positive(width) || !positive(height)) throw new RangeError('Diagram size must be positive.');
  const option = SHARE_LAYOUTS.find((item) => item.id === layout);
  if (!option) throw new RangeError(`Unknown layout: ${layout}`);

  // Sizes at the 1080 px design width; `unit` scales them if the cap applies.
  const captionBand = caption ? CAPTION_BAND : 0;
  const markBand = mark ? MARK_BAND : 0;
  let canvasWidth: number;
  let canvasHeight: number;
  let scale: number;
  if (option.size) {
    canvasWidth = option.size.width;
    canvasHeight = option.size.height;
    const roomWidth = canvasWidth - 2 * PADDING;
    const roomHeight = canvasHeight - 2 * PADDING - captionBand - markBand;
    scale = Math.min(roomWidth / width, roomHeight / height, MAX_UPSCALE);
  } else {
    scale = Math.min(MAX_UPSCALE, Math.max(1, (BASE_WIDTH - 2 * PADDING) / width));
    canvasWidth = Math.max(BASE_WIDTH, width * scale + 2 * PADDING);
    canvasHeight = height * scale + 2 * PADDING + captionBand + markBand;
  }

  // The cap shrinks everything together, so the picture looks the same.
  const unit = Math.min(1, MAX_SIDE / canvasWidth, MAX_SIDE / canvasHeight,
    Math.sqrt(MAX_PIXELS / (canvasWidth * canvasHeight)));
  const W = Math.max(1, Math.floor(canvasWidth * unit));
  const H = Math.max(1, Math.floor(canvasHeight * unit));
  const s = scale * unit;
  const padding = PADDING * unit;
  const top = padding + captionBand * unit;
  const roomHeight = H - top - padding - markBand * unit;
  const drawWidth = width * s;
  const drawHeight = height * s;
  const textWidth = W - 2 * padding;

  return {
    width: W,
    height: H,
    x: (W - drawWidth) / 2,
    y: top + Math.max(0, (roomHeight - drawHeight) / 2),
    drawWidth,
    drawHeight,
    scale: s,
    padding,
    // Baselines sit low in their bands, so the caption reads with the diagram.
    caption: caption ? { x: W / 2, y: padding + CAPTION_FONT * unit, maxWidth: textWidth, fontSize: CAPTION_FONT * unit } : null,
    mark: mark ? { x: W / 2, y: H - padding, maxWidth: textWidth, fontSize: MARK_FONT * unit } : null,
    // Judged on pixels actually drawn: a fixed layout that shrinks the
    // diagram, or an Original the pixel cap shrank (very wide diagrams).
    tooSmall: s < READABLE_SCALE,
    capped: unit < 1,
  };
}

/**
 * What the panel says when the text would be small, or null. Original is
 * recommended only when it would actually be readable.
 */
export function smallTextAdvice(frame: Pick<ShareFrame, 'tooSmall'>, layout: ShareLayoutId, originalTooSmall: boolean): string | null {
  if (!frame.tooSmall) return null;
  if (layout !== 'original' && !originalTooSmall) {
    return 'This diagram is large for this layout, so its text will be small. Original keeps it readable.';
  }
  return 'This diagram is very large, so its text will be small in any image. Download the SVG for a sharp copy you can zoom into.';
}

export interface ShareImageKeyParts {
  contentVersion: number;
  theme: string;
  transparent: boolean;
  layout: ShareLayoutId;
  caption: string | null;
  mark: boolean;
}

/**
 * One image per combination. The panel clears its cache when the verified
 * result changes identity (another document), so the content version alone
 * tells edits of one document apart.
 */
export function shareImageKey({ contentVersion, theme, transparent, layout, caption, mark }: ShareImageKeyParts) {
  return JSON.stringify([contentVersion, theme, transparent, layout, caption, mark]);
}

/** Social layouts are always painted: a transparent PNG turns black or white in social apps. */
export function effectiveTransparent(layout: ShareLayoutId, transparent: boolean) {
  return layout === 'original' && transparent;
}

export interface Cache<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  clear(): void;
  readonly size: number;
}

/** A small least-recently-used cache; `evict` releases what falls out (object URLs). */
export function createLruCache<V>(limit: number, evict: (value: V) => void = () => {}): Cache<V> {
  const entries = new Map<string, V>();
  return {
    get(key) {
      const value = entries.get(key);
      if (value !== undefined) {
        entries.delete(key);
        entries.set(key, value);
      }
      return value;
    },
    set(key, value) {
      const old = entries.get(key);
      if (old !== undefined && old !== value) evict(old);
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > limit) {
        const [oldest, value] = entries.entries().next().value as [string, V];
        entries.delete(oldest);
        evict(value);
      }
    },
    clear() {
      for (const value of entries.values()) evict(value);
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}

const MAX_CAPTION = 80;

/**
 * The caption's starting text: the diagram's front-matter `title`, else the
 * file name without its extension. Empty for untitled documents.
 */
export function diagramTitle(code: string, fileName: string): string {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code);
  const titled = front && /^title:\s*(.+?)\s*$/m.exec(front[1]);
  const fromFront = titled ? titled[1].replace(/^(['"])(.*)\1$/, '$2').trim() : '';
  if (fromFront) return fromFront.slice(0, MAX_CAPTION);
  const base = fileName.replace(/\.(?:mmd|mermaid|txt)$/i, '').trim();
  if (!base || /^untitled$/i.test(base)) return '';
  const words = base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, MAX_CAPTION);
}

export function normalizeCaption(text: string) {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION);
}

/** e.g. "release-plan-3x4.png" with a caption; "flowcanvas-diagram-3x4.png" without one or when untitled. */
export function shareFileName(fileName: string, layout: ShareLayoutId, withName: boolean) {
  // Owner decision (PR #22): the document's name goes into the file only
  // when the caption puts a title on the image. Otherwise a generic name, so
  // a private file name (a client, a code name) doesn't leave with the image.
  const base = !withName ? '' : fileName.replace(/\.(?:mmd|mermaid|txt)$/i, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const suffix = { original: 'original', 'portrait-3-4': '3x4', 'portrait-4-5': '4x5', square: '1x1', story: '9x16' }[layout];
  return `${!base || base === 'untitled' ? 'flowcanvas-diagram' : base}-${suffix}.png`;
}

/** Caption and mark color for a ground: dark text on light grounds, light on dark. */
export function inkFor(ground: string | null) {
  const match = ground ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(ground) : null;
  if (!match) return '#3f3f46'; // transparent: a mid-dark gray reads on most backgrounds
  const [r, g, b] = match.slice(1).map((hex) => {
    const c = Number.parseInt(hex, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? '#1f2328' : '#f3f4f6';
}
