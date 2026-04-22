import { type MermaidRenderConfig } from '../MermaidViewer';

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
];

export const SECURITY_LEVEL_OPTIONS: Array<{
  value: MermaidRenderConfig['securityLevel'];
  label: string;
  description: string;
}> = [
  { value: 'strict', label: 'Strict', description: 'Safest mode. Blocks risky HTML/script behavior.' },
  { value: 'antiscript', label: 'Anti-script', description: 'Allows some HTML while blocking scripts.' },
  { value: 'sandbox', label: 'Sandbox', description: 'Isolates diagram rendering in a sandbox context.' },
  { value: 'loose', label: 'Loose', description: 'Most permissive mode for advanced labels/content.' },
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
    description: 'Dark theme with permissive labels.',
    config: { theme: 'dark', securityLevel: 'loose', fontFamily: '"Geist Variable", sans-serif', htmlLabels: true },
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
