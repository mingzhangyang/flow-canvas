import { type MermaidRenderConfig } from '../MermaidViewer';
import { DEFAULT_MERMAID_CONFIG, isMermaidSecurityLevel, isMermaidTheme } from '../config/mermaid-config';

const CODE_STORAGE_KEY = 'flowcanvas.code.v1';
const CONFIG_STORAGE_KEY = 'flowcanvas.config.v1';
const THEME_STORAGE_KEY = 'flowcanvas.theme.v1';
const SHARE_STATE_VERSION = 2;

interface ShareStatePayloadV2 {
  v: typeof SHARE_STATE_VERSION;
  code: string;
  config?: Partial<MermaidRenderConfig>;
}

export interface InitialAppState {
  code: string;
  mermaidConfig: MermaidRenderConfig;
  isFromShareLink: boolean;
}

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

function parseStoredMermaidConfig(stored: string | null): MermaidRenderConfig {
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

function getStoredMermaidConfig() {
  if (typeof window === 'undefined') {
    return DEFAULT_MERMAID_CONFIG;
  }
  return parseStoredMermaidConfig(localStorage.getItem(CONFIG_STORAGE_KEY));
}

function normalizeMermaidConfig(config: Partial<MermaidRenderConfig> | undefined): MermaidRenderConfig {
  return parseStoredMermaidConfig(JSON.stringify(config ?? {}));
}

function decodeShareState(stateValue: string): ShareStatePayloadV2 | null {
  try {
    const decoded = JSON.parse(fromBase64Url(stateValue)) as Partial<ShareStatePayloadV2>;
    if (decoded?.v !== SHARE_STATE_VERSION) return null;
    if (typeof decoded.code !== 'string') return null;
    return {
      v: SHARE_STATE_VERSION,
      code: decoded.code,
      config: decoded.config,
    };
  } catch {
    return null;
  }
}

function decodeLegacyCode(codeValue: string): string | null {
  try {
    return fromBase64Url(codeValue);
  } catch {
    return null;
  }
}

export function getInitialAppState(defaultCode: string): InitialAppState {
  if (typeof window === 'undefined') {
    return {
      code: defaultCode,
      mermaidConfig: DEFAULT_MERMAID_CONFIG,
      isFromShareLink: false,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const storedCode = localStorage.getItem(CODE_STORAGE_KEY) || defaultCode;
  const storedConfig = getStoredMermaidConfig();

  const stateFromUrl = params.get('state');
  if (stateFromUrl) {
    const parsedShareState = decodeShareState(stateFromUrl);
    if (parsedShareState) {
      return {
        code: parsedShareState.code,
        mermaidConfig: parsedShareState.config ? normalizeMermaidConfig(parsedShareState.config) : storedConfig,
        isFromShareLink: true,
      };
    }
  }

  const legacyCodeFromUrl = params.get('code');
  if (legacyCodeFromUrl) {
    const decodedLegacyCode = decodeLegacyCode(legacyCodeFromUrl);
    if (decodedLegacyCode !== null) {
      return {
        code: decodedLegacyCode,
        mermaidConfig: storedConfig,
        isFromShareLink: true,
      };
    }
  }

  return {
    code: storedCode,
    mermaidConfig: storedConfig,
    isFromShareLink: false,
  };
}

export function getInitialCode(defaultCode: string) {
  return getInitialAppState(defaultCode).code;
}

export function getInitialMermaidConfig() {
  return getStoredMermaidConfig();
}

export function persistCode(code: string) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CODE_STORAGE_KEY, code);
}

export function persistMermaidConfig(config: MermaidRenderConfig) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function getInitialDarkMode() {
  if (typeof window === 'undefined') return false;

  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'dark') return true;
  if (stored === 'light') return false;

  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function persistDarkMode(isDark: boolean) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
}

export function buildShareUrl(code: string, config: MermaidRenderConfig) {
  const payload: ShareStatePayloadV2 = {
    v: SHARE_STATE_VERSION,
    code,
    config,
  };
  const encodedState = toBase64Url(JSON.stringify(payload));
  const path = (window.location.pathname.startsWith('/d/') || window.location.pathname === '/gallery')
    ? '/'
    : window.location.pathname;
  return `${window.location.origin}${path}?state=${encodedState}`;
}
