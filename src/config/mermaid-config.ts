type MermaidTheme = 'default' | 'neutral' | 'dark' | 'forest' | 'base';
/** FC4.1: art-direction themes, rendered with Mermaid's `base` theme (config/chart-themes.ts). */
export type ArtTheme = 'editorial' | 'blueprint' | 'botanical' | 'midnight';
export type ChartTheme = MermaidTheme | ArtTheme;
type MermaidSecurityLevel = 'strict' | 'loose' | 'antiscript' | 'sandbox';

export interface MermaidRenderConfig {
  theme: ChartTheme;
  securityLevel: MermaidSecurityLevel;
  fontFamily: string;
  htmlLabels: boolean;
}

export const DEFAULT_MERMAID_CONFIG: MermaidRenderConfig = {
  theme: 'default',
  securityLevel: 'strict',
  fontFamily: 'inherit',
  htmlLabels: true,
};

export const THEME_OPTIONS: Array<{
  value: MermaidRenderConfig['theme'];
  label: string;
  description: string;
}> = [
  { value: 'default', label: 'Default', description: 'Balanced and neutral Mermaid defaults.' },
  { value: 'neutral', label: 'Neutral', description: 'Low contrast styling for document-like diagrams.' },
  { value: 'dark', label: 'Dark', description: 'High-contrast dark diagram palette.' },
  { value: 'forest', label: 'Forest', description: 'Green-forward styling for natural hierarchy.' },
  { value: 'base', label: 'Base', description: 'Minimal baseline theme for custom styling.' },
  { value: 'editorial', label: 'Editorial · 编辑排版', description: 'Serif type, ink lines and blue decisions on white.' },
  { value: 'blueprint', label: 'Blueprint · 蓝图', description: 'Monospace labels and stepped lines on blueprint blue.' },
  { value: 'botanical', label: 'Botanical · 植物', description: 'Rounded leaf greens and petal accents on a pale ground.' },
  { value: 'midnight', label: 'Midnight · 午夜', description: 'Quiet slate nodes with cyan notes on near-black.' },
];

// FC4.1: the color each theme is designed on. The preview and exports are
// painted on it (exports unless the transparent option is on).
const GROUNDS: Record<ChartTheme, string> = {
  default: '#ffffff', neutral: '#ffffff', forest: '#ffffff', base: '#ffffff', dark: '#333333',
  editorial: '#ffffff', blueprint: '#0b3d91', botanical: '#f4f7f1', midnight: '#0e1116',
};

export function chartGround(theme: ChartTheme): string {
  return GROUNDS[theme] ?? GROUNDS.default;
}

export function isArtTheme(theme: ChartTheme): theme is ArtTheme {
  return theme === 'editorial' || theme === 'blueprint' || theme === 'botanical' || theme === 'midnight';
}

export const SECURITY_LEVEL_OPTIONS: Array<{
  value: MermaidRenderConfig['securityLevel'];
  label: string;
  description: string;
}> = [
  { value: 'strict', label: 'Strict (required)', description: 'All diagrams, including local files and shared copies, use strict rendering. Embedded configuration cannot change this policy.' },
];

export const FONT_FAMILY_PRESETS = [
  { label: 'Inherit', value: 'inherit' },
  { label: 'Geist', value: '"Geist Variable", sans-serif' },
  { label: 'Fira Code', value: '"Fira Code", monospace' },
  { label: 'Georgia', value: 'Georgia, serif' },
] as const;

export const CONFIG_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  config: MermaidRenderConfig;
}> = [
  {
    id: 'safe',
    label: 'Safe',
    description: 'Strict defaults for shared links.',
    config: { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true },
  },
  {
    id: 'present',
    label: 'Present',
    description: 'Dark theme with formatted labels under strict security.',
    config: { theme: 'dark', securityLevel: 'strict', fontFamily: '"Geist Variable", sans-serif', htmlLabels: true },
  },
  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Neutral style and simple text labels.',
    config: { theme: 'neutral', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: false },
  },
];

export function isMermaidTheme(value: unknown): value is MermaidRenderConfig['theme'] {
  return THEME_OPTIONS.some((option) => option.value === value);
}

export function isMermaidSecurityLevel(value: unknown): value is MermaidRenderConfig['securityLevel'] {
  return SECURITY_LEVEL_OPTIONS.some((option) => option.value === value);
}

// A font family is interpolated into CSS by Mermaid, so accept names, not CSS.
// Keep international names and quoted family names, but reject CSS syntax.
export function normalizeFontFamily(value: unknown): string {
  if (typeof value !== 'string' || value.length > 160) return DEFAULT_MERMAID_CONFIG.fontFamily;
  const name = value.trim();
  const family = /^(?:[\p{L}\p{N}_-]+(?: +[\p{L}\p{N}_-]+)*|"[\p{L}\p{N}_ -]+"|'[\p{L}\p{N}_ -]+')$/u;
  return name && name.split(',').every((part) => family.test(part.trim())) ? name : DEFAULT_MERMAID_CONFIG.fontFamily;
}

// Rebuild the configuration from known scalar fields. Never forward arbitrary
// document properties, even when they look like valid Mermaid configuration.
export function normalizeRenderConfig(value: unknown): MermaidRenderConfig {
  const config = value && typeof value === 'object' ? value as Partial<MermaidRenderConfig> : {};
  return {
    theme: isMermaidTheme(config.theme) ? config.theme : DEFAULT_MERMAID_CONFIG.theme,
    securityLevel: 'strict',
    fontFamily: normalizeFontFamily(config.fontFamily),
    htmlLabels: typeof config.htmlLabels === 'boolean' ? config.htmlLabels : DEFAULT_MERMAID_CONFIG.htmlLabels,
  };
}

// The current workspace config is already normalized. Normalize the incoming
// value before comparing it; keep the existing reference for semantic no-ops
// so metadata-only commits do not invalidate the current preview.
export function reconcileRenderConfig(current: MermaidRenderConfig, value: unknown): MermaidRenderConfig {
  const next = normalizeRenderConfig(value);
  return current.theme === next.theme
    && current.securityLevel === next.securityLevel
    && current.fontFamily === next.fontFamily
    && current.htmlLabels === next.htmlLabels
    ? current
    : next;
}

// Public writes must already be canonical. Historical browser data can still
// be normalized when opening an older local document.
export function isPublicConfig(value: unknown): value is MermaidRenderConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const canonical = normalizeRenderConfig(value);
  const fields = Object.entries(canonical);
  return Object.keys(value).length === fields.length && fields.every(([key, expected]) =>
    Object.hasOwn(value, key) && (value as Record<string, unknown>)[key] === expected);
}
