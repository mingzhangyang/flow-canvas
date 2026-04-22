import { type MermaidRenderConfig } from '../MermaidViewer';
import { DEFAULT_MERMAID_CONFIG, isMermaidSecurityLevel, isMermaidTheme } from '../config/mermaid-config';

const CODE_STORAGE_KEY = 'flowcanvas.code.v1';
const CONFIG_STORAGE_KEY = 'flowcanvas.config.v1';

function toBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function getInitialCode(defaultCode: string) {
  if (typeof window === 'undefined') {
    return defaultCode;
  }

  const params = new URLSearchParams(window.location.search);
  const codeFromUrl = params.get('code');
  if (codeFromUrl) {
    try {
      return fromBase64Url(codeFromUrl);
    } catch {
      // Fall back to local storage/default when URL decoding fails.
    }
  }

  return localStorage.getItem(CODE_STORAGE_KEY) || defaultCode;
}

export function getInitialMermaidConfig() {
  if (typeof window === 'undefined') {
    return DEFAULT_MERMAID_CONFIG;
  }

  const stored = localStorage.getItem(CONFIG_STORAGE_KEY);
  if (!stored) {
    return DEFAULT_MERMAID_CONFIG;
  }

  try {
    const parsed = JSON.parse(stored) as Partial<MermaidRenderConfig>;
    return {
      theme: isMermaidTheme(parsed.theme) ? parsed.theme : DEFAULT_MERMAID_CONFIG.theme,
      securityLevel: isMermaidSecurityLevel(parsed.securityLevel) ? parsed.securityLevel : DEFAULT_MERMAID_CONFIG.securityLevel,
      fontFamily: typeof parsed.fontFamily === 'string' && parsed.fontFamily.trim()
        ? parsed.fontFamily
        : DEFAULT_MERMAID_CONFIG.fontFamily,
      htmlLabels: typeof parsed.htmlLabels === 'boolean' ? parsed.htmlLabels : DEFAULT_MERMAID_CONFIG.htmlLabels,
    };
  } catch {
    return DEFAULT_MERMAID_CONFIG;
  }
}

export function persistCode(code: string) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CODE_STORAGE_KEY, code);
}

export function persistMermaidConfig(config: MermaidRenderConfig) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function buildShareUrl(code: string) {
  const encodedCode = toBase64Url(code);
  return `${window.location.origin}${window.location.pathname}?code=${encodedCode}`;
}
