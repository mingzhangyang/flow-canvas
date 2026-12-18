import { useState, type Dispatch, type SetStateAction } from 'react';
import { Download, Palette, Shield, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  type MermaidRenderConfig,
  CONFIG_PRESETS,
  DEFAULT_MERMAID_CONFIG,
  FONT_FAMILY_PRESETS,
  normalizeFontFamily,
  SECURITY_LEVEL_OPTIONS,
  THEME_OPTIONS,
} from '../config/mermaid-config';
import { setExportSettings, useExportSettings } from '../hooks/useExportSettings';

interface ConfigPanelProps {
  mermaidConfig: MermaidRenderConfig;
  setMermaidConfig: Dispatch<SetStateAction<MermaidRenderConfig>>;
}

export function ConfigPanel({ mermaidConfig, setMermaidConfig }: ConfigPanelProps) {
  // Keep incomplete font names (quotes, commas, etc.) out of committed state.
  const [fontDraft, setFontDraft] = useState<string | null>(null);
  const exportSettings = useExportSettings();
  const selectedTheme = THEME_OPTIONS.find((option) => option.value === mermaidConfig.theme);
  const selectedSecurityLevel = SECURITY_LEVEL_OPTIONS.find((option) => option.value === mermaidConfig.securityLevel);
  const activePresetId = CONFIG_PRESETS.find((preset) => (
    preset.config.theme === mermaidConfig.theme
    && preset.config.securityLevel === mermaidConfig.securityLevel
    && preset.config.fontFamily === mermaidConfig.fontFamily
    && preset.config.htmlLabels === mermaidConfig.htmlLabels
  ))?.id;

  const isDefaultConfig = (
    mermaidConfig.theme === DEFAULT_MERMAID_CONFIG.theme
    && mermaidConfig.securityLevel === DEFAULT_MERMAID_CONFIG.securityLevel
    && mermaidConfig.fontFamily === DEFAULT_MERMAID_CONFIG.fontFamily
    && mermaidConfig.htmlLabels === DEFAULT_MERMAID_CONFIG.htmlLabels
  );

  const activePresetLabel = CONFIG_PRESETS.find((preset) => preset.id === activePresetId)?.label;
  const themeLabel = selectedTheme?.label ?? mermaidConfig.theme;
  const securityLabel = selectedSecurityLevel?.label ?? mermaidConfig.securityLevel;

  return (
    <div className="mx-auto w-full max-w-md space-y-4 pb-1">
      <section className="fc-surface fc-brand-wash p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold tracking-tight">Render Settings</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Tune Mermaid rendering for safety, readability, and export style.
            </p>
          </div>
          <span
            className={cn(
              'fc-pill shrink-0',
              activePresetLabel
                ? 'bg-primary/12 text-primary'
                : 'bg-muted text-muted-foreground',
            )}
          >
            {activePresetLabel ? `${activePresetLabel} preset` : 'Custom'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {CONFIG_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;

            return (
              <Button
                key={preset.id}
                variant="outline"
                size="sm"
                className={cn(
                  'h-auto min-h-24 min-w-0 items-start justify-start py-2 text-left whitespace-normal border transition-all',
                  isActive
                    ? 'border-primary/35 bg-primary/10 shadow-sm'
                    : 'border-border bg-background/80 hover:border-primary/25 hover:bg-primary/5',
                )}
                onClick={() => setMermaidConfig({ ...preset.config })}
              >
                <span className="block w-full leading-tight">
                  <span className="block break-words text-xs font-semibold">{preset.label}</span>
                  <span className="mt-0.5 block break-words text-[11px] text-muted-foreground">{preset.description}</span>
                  <span className="mt-2 flex flex-wrap gap-1">
                    <span className="fc-chip bg-primary/14 text-primary">
                      {preset.config.theme}
                    </span>
                    <span className="fc-chip bg-muted text-muted-foreground">
                      {preset.config.securityLevel}
                    </span>
                  </span>
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      <section className="fc-surface space-y-3 p-4">
        <div className="fc-control-block">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Palette className="h-3.5 w-3.5 text-primary" />
            Theme
          </label>
          <Select
            value={mermaidConfig.theme}
            onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, theme: val as MermaidRenderConfig['theme'] }))}
          >
            <SelectTrigger className="mt-2 h-9 w-full bg-background/85 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {THEME_OPTIONS.map((theme) => (
                <SelectItem key={theme.value} value={theme.value}>{theme.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{selectedTheme?.description}</p>
        </div>

        <div className="fc-control-block">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Shield className="h-3.5 w-3.5 text-primary" />
            Security Level
          </label>
          <Select
            value={mermaidConfig.securityLevel}
            onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, securityLevel: val as MermaidRenderConfig['securityLevel'] }))}
          >
            <SelectTrigger className="mt-2 h-9 w-full bg-background/85 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SECURITY_LEVEL_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{selectedSecurityLevel?.description}</p>
        </div>

        <div className="fc-control-block">
          <label htmlFor="font-family" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Type className="h-3.5 w-3.5 text-primary" />
            Font Family
          </label>
          <input
            id="font-family"
            value={fontDraft ?? mermaidConfig.fontFamily}
            onChange={(e) => setFontDraft(e.target.value)}
            onBlur={(e) => {
              const fontFamily = normalizeFontFamily(e.currentTarget.value);
              setFontDraft(null);
              setMermaidConfig((prev) => ({ ...prev, fontFamily }));
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            className="mt-2 h-9 w-full rounded-lg border border-input bg-background/85 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            placeholder="inherit"
          />
          <p className="mt-1 text-xs text-muted-foreground">Applied on blur or Enter. Invalid font names use Inherit.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FONT_FAMILY_PRESETS.map((preset) => (
              <Button
                key={preset.value}
                variant={mermaidConfig.fontFamily === preset.value ? 'secondary' : 'outline'}
                size="xs"
                className={cn(
                  mermaidConfig.fontFamily === preset.value
                    ? 'border-primary/35 bg-primary/12 text-primary hover:bg-primary/16'
                    : 'bg-background/85 hover:bg-primary/5',
                )}
                onClick={() => setMermaidConfig((prev) => ({ ...prev, fontFamily: preset.value }))}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <label
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors',
            mermaidConfig.htmlLabels
              ? 'border-primary/35 bg-primary/10'
              : 'bg-muted/20 hover:bg-primary/5',
          )}
        >
          <input
            type="checkbox"
            checked={mermaidConfig.htmlLabels}
            onChange={(e) => setMermaidConfig((prev) => ({ ...prev, htmlLabels: e.target.checked }))}
            className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Use HTML labels</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Enables richer label formatting in flowchart nodes.
            </span>
          </span>
          <span
            className={cn(
              'fc-chip ml-auto shrink-0 font-semibold',
              mermaidConfig.htmlLabels
                ? 'bg-primary/18 text-primary'
                : 'bg-muted text-muted-foreground',
            )}
          >
            {mermaidConfig.htmlLabels ? 'Enabled' : 'Disabled'}
          </span>
        </label>
      </section>

      <section className="fc-surface space-y-3 p-4" aria-labelledby="export-settings-heading">
        <p id="export-settings-heading" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Download className="h-3.5 w-3.5 text-primary" />
          Export
        </p>
        <label
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors',
            exportSettings.transparent
              ? 'border-primary/35 bg-primary/10'
              : 'bg-muted/20 hover:bg-primary/5',
          )}
        >
          <input
            type="checkbox"
            checked={exportSettings.transparent}
            onChange={(e) => setExportSettings({ transparent: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Transparent background</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              SVG and PNG exports leave out the theme's background color.
            </span>
          </span>
        </label>
      </section>

      <section className="fc-surface-soft fc-brand-wash rounded-xl border-dashed p-3">
        <p className="text-xs font-medium text-muted-foreground">Current config</p>
        <code className="mt-1 block break-all text-[11px] text-muted-foreground">
          {`theme=${themeLabel}; security=${securityLabel}; font=${mermaidConfig.fontFamily}; htmlLabels=${String(mermaidConfig.htmlLabels)}`}
        </code>
      </section>

      <Button
        variant="outline"
        size="sm"
        className="w-full border-primary/30 bg-primary/5 hover:bg-primary/10"
        onClick={() => setMermaidConfig({ ...DEFAULT_MERMAID_CONFIG })}
        disabled={isDefaultConfig}
      >
        Reset Config to Default
      </Button>
    </div>
  );
}
