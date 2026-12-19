import type { ChartTheme } from './mermaid-config';

// FC4.4: the colors the Config tab's theme picker previews each theme with.
// Display only: rendering uses Mermaid's themes and config/chart-themes.ts.
export interface ThemeSwatch {
  ground: string;
  fill: string;
  border: string;
  line: string;
  /** Decision / highlight color. */
  accent: string;
}

export const THEME_SWATCHES: Record<ChartTheme, ThemeSwatch> = {
  default: { ground: '#ffffff', fill: '#ececff', border: '#9370db', line: '#333333', accent: '#9370db' },
  neutral: { ground: '#ffffff', fill: '#eeeeee', border: '#999999', line: '#666666', accent: '#999999' },
  dark: { ground: '#333333', fill: '#1f2020', border: '#cccccc', line: '#d3d3d3', accent: '#cccccc' },
  forest: { ground: '#ffffff', fill: '#cde498', border: '#13540c', line: '#008000', accent: '#13540c' },
  base: { ground: '#ffffff', fill: '#fff4dd', border: '#d9b26a', line: '#333333', accent: '#d9b26a' },
  editorial: { ground: '#ffffff', fill: '#ffffff', border: '#111111', line: '#111111', accent: '#1d4ed8' },
  blueprint: { ground: '#0b3d91', fill: '#0f4db0', border: '#cfe2ff', line: '#e8f1ff', accent: '#ffd166' },
  botanical: { ground: '#f4f7f1', fill: '#e3eedc', border: '#4f7a4a', line: '#6b8f5e', accent: '#b0476c' },
  midnight: { ground: '#0e1116', fill: '#1a2030', border: '#5f719a', line: '#8a97b3', accent: '#7dd3fc' },
};
