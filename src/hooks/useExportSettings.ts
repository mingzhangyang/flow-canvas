import { useSyncExternalStore } from 'react';
import { DEFAULT_EXPORT_SETTINGS, type ExportSettings } from '../domain/export-settings';
import { loadExportSettings, persistExportSettings } from '../utils/persistence';

// FC4.1: one store for the page. The Export menu changes it (FC4.3); export
// reads it at click time. Read lazily so importing this module touches no storage.
let current: ExportSettings | null = null;
const listeners = new Set<() => void>();

export function getExportSettings(): ExportSettings {
  current ??= typeof window === 'undefined' ? DEFAULT_EXPORT_SETTINGS : loadExportSettings();
  return current;
}

export function setExportSettings(patch: Partial<ExportSettings>) {
  current = { ...getExportSettings(), ...patch };
  persistExportSettings(current);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useExportSettings(): ExportSettings {
  return useSyncExternalStore(subscribe, getExportSettings, () => DEFAULT_EXPORT_SETTINGS);
}
