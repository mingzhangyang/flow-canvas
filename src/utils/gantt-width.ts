// FC4.2 (review): the layout width for a Gantt chart. DOM-free.
//
// Mermaid's Gantt renderer takes its width from its container. The render host
// is offscreen with no width, so every Gantt chart was laid out at Mermaid's
// 300 px floor: axis labels collided and task labels overlapped. A fixed 1200
// px fixed that but changed every chart the same way. This width adapts to the
// chart instead: enough for about ten axis ticks in the chart's own axis format
// and for its longest task label, never below the old 300 px and never above
// Mermaid's own 1200 px fallback. The SVG still scales to fit the preview.

export const GANTT_MIN_WIDTH = 300;
export const GANTT_MAX_WIDTH = 1200;
/** Mermaid's default `leftPadding` + `rightPadding` for Gantt charts. */
const SIDE_PADDING = 150;
/** Average glyph width at Mermaid's 11 px Gantt font, and the space between ticks. */
const CHAR = 6.5;
const TICK_GAP = 12;
/** d3's default tick count for a time axis. */
const TICKS = 10;
const DEFAULT_AXIS_FORMAT = '%Y-%m-%d';

// Rendered length of each d3 time-format directive.
const DIRECTIVE_LENGTH: Record<string, number> = {
  Y: 4, y: 2, m: 2, d: 2, e: 2, b: 3, B: 9, a: 3, A: 9, H: 2, I: 2, M: 2, S: 2, p: 2, j: 3, L: 3, f: 6,
  U: 2, W: 2, V: 2, w: 1, u: 1, Q: 13, s: 10, Z: 5, c: 24, x: 10, X: 11, '%': 1,
};

/** Characters an axis label in this d3 time format takes. */
export function axisLabelLength(format: string) {
  let length = 0;
  for (let i = 0; i < format.length; i++) {
    if (format[i] === '%' && i + 1 < format.length) {
      let next = format[++i];
      if ('-_0'.includes(next) && i + 1 < format.length) next = format[++i];
      length += DIRECTIVE_LENGTH[next] ?? 2;
    } else {
      length += 1;
    }
  }
  return length;
}

/** The index of the diagram header: the first line that is not blank, a %% comment or front matter. */
function header(lines: readonly string[]) {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i += 1;
  if (lines[i]?.trim() === '---') {
    i += 1;
    while (i < lines.length && lines[i].trim() !== '---') i += 1;
    i += 1;
  }
  while (i < lines.length && (!lines[i].trim() || lines[i].trim().startsWith('%%'))) i += 1;
  return i;
}

const KEYWORD = /^(?:title|dateFormat|axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|inclusiveEndDates|topAxis|displayMode|section|accTitle|accDescr)\b/;

/** The layout width for a Gantt chart, or null when the source is not a Gantt chart. */
export function ganttLayoutWidth(source: string): number | null {
  const lines = source.split('\n');
  const start = header(lines);
  if (!/^gantt(?:\s|$)/.test(lines[start]?.trim() ?? '')) return null;
  let axisFormat = DEFAULT_AXIS_FORMAT;
  let longestTask = 0;
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim();
    if (!line || line.startsWith('%%')) continue;
    const axis = line.match(/^axisFormat\s+(.+)$/);
    if (axis) {
      axisFormat = axis[1].trim();
      continue;
    }
    if (KEYWORD.test(line)) continue;
    const colon = line.indexOf(':');
    if (colon > 0) longestTask = Math.max(longestTask, line.slice(0, colon).trim().length);
  }
  const axis = TICKS * (axisLabelLength(axisFormat) * CHAR + TICK_GAP);
  // A label that does not fit its bar is drawn beside it; leave room for two side by side.
  const labels = 2 * longestTask * CHAR;
  const width = Math.round(Math.max(axis, labels) + SIDE_PADDING);
  return Math.min(GANTT_MAX_WIDTH, Math.max(GANTT_MIN_WIDTH, width));
}
