import { chartGround, type ChartTheme } from './mermaid-config';

// FC4.4: the colors the Config tab's theme picker previews each theme with.
// Display only: rendering uses Mermaid's themes and config/chart-themes.ts.
// chart-themes.ts is a lazy chunk, so the colors are listed here rather than
// imported; tests/unit/theme-swatches.test.ts checks them against Mermaid's
// computed theme variables and chart-themes.ts, so they cannot drift.
export interface ThemeSwatch {
  /** The preview and export ground (chartGround). */
  ground: string;
  /** Node fill: Mermaid's mainBkg, or the art theme's primaryColor. */
  fill: string;
  /** Node border: nodeBorder, or primaryBorderColor. */
  border: string;
  /** Edges: lineColor. */
  line: string;
  /** Decision / highlight color: the node border for Mermaid's themes, activationBorderColor for art themes. */
  accent: string;
}

type SwatchColors = Omit<ThemeSwatch, 'ground'>;

const COLORS: Record<ChartTheme, SwatchColors> = {
  default: { fill: '#ececff', border: '#9370db', line: '#333333', accent: '#9370db' },
  neutral: { fill: '#eeeeee', border: '#999999', line: '#666666', accent: '#999999' },
  dark: { fill: '#1f2020', border: '#cccccc', line: '#d3d3d3', accent: '#cccccc' },
  forest: { fill: '#cde498', border: '#13540c', line: '#000000', accent: '#13540c' },
  base: { fill: '#fff4dd', border: '#eeddbb', line: '#0b0b0b', accent: '#eeddbb' },
  editorial: { fill: '#ffffff', border: '#111111', line: '#111111', accent: '#1d4ed8' },
  blueprint: { fill: '#0f4db0', border: '#cfe2ff', line: '#e8f1ff', accent: '#ffd166' },
  botanical: { fill: '#e3eedc', border: '#4f7a4a', line: '#6b8f5e', accent: '#b0476c' },
  midnight: { fill: '#1a2030', border: '#5f719a', line: '#8a97b3', accent: '#7dd3fc' },
};

export const THEME_SWATCHES = Object.fromEntries(
  (Object.keys(COLORS) as ChartTheme[]).map((theme) => [theme, { ground: chartGround(theme), ...COLORS[theme] }]),
) as Record<ChartTheme, ThemeSwatch>;
