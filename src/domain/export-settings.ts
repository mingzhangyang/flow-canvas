// FC4.1: export preferences, stored by utils/persistence.ts as
// `flowcanvas.export.v1`. Pure, so it can be checked in unit tests.

export interface ExportSettings {
  /** Leave exports transparent instead of painting the theme's ground. */
  transparent: boolean;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = { transparent: false };

/** Each field is checked on its own; a bad one falls back to its default. */
export function parseExportSettings(raw: string | null): ExportSettings {
  if (raw === null) return DEFAULT_EXPORT_SETTINGS;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return DEFAULT_EXPORT_SETTINGS;
  }
  if (!value || typeof value !== 'object' || (value as { v?: unknown }).v !== 1) return DEFAULT_EXPORT_SETTINGS;
  const { transparent } = value as { transparent?: unknown };
  return { transparent: typeof transparent === 'boolean' ? transparent : DEFAULT_EXPORT_SETTINGS.transparent };
}
