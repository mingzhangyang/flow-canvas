import { type MermaidRenderConfig } from '../MermaidViewer';
import { DEFAULT_MERMAID_CONFIG, isMermaidSecurityLevel, isMermaidTheme } from '../config/mermaid-config';

const CODE_STORAGE_KEY = 'flowcanvas.code.v1';
const CONFIG_STORAGE_KEY = 'flowcanvas.config.v1';
export const DRAFT_STORAGE_KEY = 'flowcanvas.draft.v2';
const SHARED_DRAFT_PREFIX = 'flowcanvas.shared-draft.v1:';
export const DEFAULT_DIAGRAM_FILE_NAME = 'untitled.mmd';
const THEME_STORAGE_KEY = 'flowcanvas.theme.v1';
const SHARE_STATE_VERSION = 2;

interface ShareStatePayloadV2 {
  v: typeof SHARE_STATE_VERSION;
  code: string;
  config?: Partial<MermaidRenderConfig>;
}

// A single record is committed for code, configuration and recovery metadata.
// Local and shared drafts use different stores: a shared copy is tab-scoped.
export interface DraftSnapshot {
  code: string;
  mermaidConfig: MermaidRenderConfig;
  currentFileName: string;
  currentLocalDiagramId: string | null;
  // The library revision is independent of file-export timestamps.
  localDiagramRevision: number | null;
  lastSavedAt: number | null;
  isDirty: boolean;
}

export interface DraftWorkspace {
  draft: DraftSnapshot;
  sharePath: string | null;
  pendingSharedId: string | null;
  loadError: string | null;
  storageWarning: string | null;
  volatile: boolean;
}

export function createDraft(code: string, mermaidConfig = DEFAULT_MERMAID_CONFIG): DraftSnapshot {
  return {
    code,
    mermaidConfig,
    currentFileName: DEFAULT_DIAGRAM_FILE_NAME,
    currentLocalDiagramId: null,
    localDiagramRevision: null,
    lastSavedAt: null,
    isDirty: false,
  };
}

function readStorage(key: string, shared = false): { value: string | null; failed: boolean } {
  if (typeof window === 'undefined') return { value: null, failed: false };
  try {
    return { value: (shared ? window.sessionStorage : window.localStorage).getItem(key), failed: false };
  } catch {
    return { value: null, failed: true };
  }
}

function writeStorage(key: string, value: string, shared = false) {
  if (typeof window === 'undefined') return false;
  try {
    (shared ? window.sessionStorage : window.localStorage).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function storageKey(sharePath: string | null) {
  return sharePath === null ? DRAFT_STORAGE_KEY : SHARED_DRAFT_PREFIX + sharePath;
}

export function persistDraft(draft: DraftSnapshot, sharePath: string | null) {
  return writeStorage(storageKey(sharePath), JSON.stringify({ v: 2, ...draft }), sharePath !== null);
}

function parseDraft(raw: string | null): DraftSnapshot | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || value.v !== 2 || typeof value.code !== 'string'
      || typeof value.currentFileName !== 'string' || !value.currentFileName.trim()
      || !(value.currentLocalDiagramId === null || (typeof value.currentLocalDiagramId === 'string' && value.currentLocalDiagramId.length > 0))
      || !(value.lastSavedAt === null || (Number.isFinite(value.lastSavedAt) && value.lastSavedAt >= 0 && value.lastSavedAt <= 8.64e15))
      || typeof value.isDirty !== 'boolean' || !value.mermaidConfig || typeof value.mermaidConfig !== 'object') return null;
    return {
      code: value.code,
      mermaidConfig: normalizeMermaidConfig(value.mermaidConfig),
      currentFileName: value.currentFileName,
      currentLocalDiagramId: value.currentLocalDiagramId,
      // Older snapshots may have a file-export timestamp, not a library revision.
      // Recover their content, but fail closed on the next library update.
      localDiagramRevision: value.currentLocalDiagramId && Number.isSafeInteger(value.localDiagramRevision)
        && value.localDiagramRevision >= 0 ? value.localDiagramRevision : null,
      lastSavedAt: value.lastSavedAt,
      isDirty: value.isDirty,
    };
  } catch {
    return null;
  }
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

// Canonicalize the share identity without storing unrelated query parameters.
export function getShareSource(location: Pick<Location, 'pathname' | 'search'>) {
  const detail = location.pathname.match(/^\/d\/([a-z0-9_-]{6,64})$/i);
  if (detail) return { path: `/d/${detail[1]}`, id: detail[1], code: '', config: undefined };
  if (location.pathname !== '/') return null;
  const params = new URLSearchParams(location.search);
  const state = params.get('state');
  const decoded = state ? decodeShareState(state) : null;
  if (decoded && state) {
    return { path: `/?${new URLSearchParams({ state })}`, id: null, code: decoded.code, config: decoded.config };
  }
  const legacy = params.get('code');
  if (legacy !== null) {
    const code = decodeLegacyCode(legacy);
    if (code !== null) return { path: `/?${new URLSearchParams({ code: legacy })}`, id: null, code, config: undefined };
  }
  return null;
}

export function getInitialAppState(defaultCode: string, location?: Pick<Location, 'pathname' | 'search'>): DraftWorkspace {
  const source = getShareSource(location ?? (typeof window === 'undefined' ? { pathname: '/', search: '' } : window.location));
  const sharePath = source?.path ?? null;
  const stored = readStorage(storageKey(sharePath), sharePath !== null);
  const recovered = parseDraft(stored.value);
  let warning = stored.failed ? 'Draft storage is unavailable. Save a file or local library copy to keep your work.' : null;
  if (stored.value !== null && !recovered) warning = 'Stored draft could not be recovered. Review the fallback before editing.';
  let draft = recovered;
  if (!draft && source) {
    // Never display the private local draft as the loading/failure placeholder for a share.
    draft = createDraft(source.code, normalizeMermaidConfig(source.config));
  } else if (!draft) {
    // Read v1 only as a migration fallback; an intentionally empty string is data.
    const legacyCode = readStorage(CODE_STORAGE_KEY);
    const legacyConfig = readStorage(CONFIG_STORAGE_KEY);
    if (legacyCode.failed || legacyConfig.failed) warning = 'Draft storage is unavailable. Save a file or local library copy to keep your work.';
    draft = createDraft(legacyCode.value ?? defaultCode, parseStoredMermaidConfig(legacyConfig.value));
  }
  return {
    draft,
    sharePath,
    pendingSharedId: recovered ? null : source?.id ?? null,
    loadError: null,
    storageWarning: warning,
    volatile: false,
  };
}

export function getInitialDarkMode() {
  if (typeof window === 'undefined') return false;

  const stored = readStorage(THEME_STORAGE_KEY).value;
  if (stored === 'dark') return true;
  if (stored === 'light') return false;

  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function persistDarkMode(isDark: boolean) {
  if (typeof window === 'undefined') return;
  writeStorage(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
}

export function buildShareUrl(code: string, config: MermaidRenderConfig) {
  const payload: ShareStatePayloadV2 = {
    v: SHARE_STATE_VERSION,
    code,
    config,
  };
  const encodedState = toBase64Url(JSON.stringify(payload));
  return `${window.location.origin}/?state=${encodedState}`;
}
