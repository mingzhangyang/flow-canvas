import { type Dispatch, type SetStateAction } from 'react';
import { Palette, Shield, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { type MermaidRenderConfig } from '../MermaidViewer';
import {
  CONFIG_PRESETS,
  DEFAULT_MERMAID_CONFIG,
  FONT_FAMILY_PRESETS,
  SECURITY_LEVEL_OPTIONS,
  THEME_OPTIONS,
} from '../config/mermaid-config';

interface ConfigPanelProps {
  mermaidConfig: MermaidRenderConfig;
  setMermaidConfig: Dispatch<SetStateAction<MermaidRenderConfig>>;
}

export function ConfigPanel({ mermaidConfig, setMermaidConfig }: ConfigPanelProps) {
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

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <section className="rounded-xl border bg-muted/20 p-3">
        <p className="text-sm font-medium">Render Settings</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Tune Mermaid rendering for safety, readability, and export style.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {CONFIG_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              variant={activePresetId === preset.id ? 'secondary' : 'outline'}
              size="sm"
              className="h-auto min-h-14 items-start justify-start py-2 text-left"
              onClick={() => setMermaidConfig({ ...preset.config })}
            >
              <span className="block leading-tight">
                <span className="block text-xs font-medium">{preset.label}</span>
                <span className="block text-[11px] text-muted-foreground">{preset.description}</span>
              </span>
            </Button>
          ))}
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-4">
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Palette className="h-3.5 w-3.5" />
            Theme
          </label>
          <Select
            value={mermaidConfig.theme}
            onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, theme: val as MermaidRenderConfig['theme'] }))}
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {THEME_OPTIONS.map((theme) => (
                <SelectItem key={theme.value} value={theme.value}>{theme.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{selectedTheme?.description}</p>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Shield className="h-3.5 w-3.5" />
            Security Level
          </label>
          <Select
            value={mermaidConfig.securityLevel}
            onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, securityLevel: val as MermaidRenderConfig['securityLevel'] }))}
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SECURITY_LEVEL_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{selectedSecurityLevel?.description}</p>
        </div>

        <div className="space-y-2">
          <label htmlFor="font-family" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Type className="h-3.5 w-3.5" />
            Font Family
          </label>
          <input
            id="font-family"
            value={mermaidConfig.fontFamily}
            onChange={(e) => setMermaidConfig((prev) => ({ ...prev, fontFamily: e.target.value || 'inherit' }))}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            placeholder="inherit"
          />
          <div className="flex flex-wrap gap-1.5">
            {FONT_FAMILY_PRESETS.map((preset) => (
              <Button
                key={preset.value}
                variant={mermaidConfig.fontFamily === preset.value ? 'secondary' : 'outline'}
                size="xs"
                onClick={() => setMermaidConfig((prev) => ({ ...prev, fontFamily: preset.value }))}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={mermaidConfig.htmlLabels}
            onChange={(e) => setMermaidConfig((prev) => ({ ...prev, htmlLabels: e.target.checked }))}
            className="mt-0.5 h-4 w-4 rounded border-input"
          />
          <span>
            <span className="block text-sm font-medium">Use HTML labels</span>
            <span className="block text-xs text-muted-foreground">
              Enables richer label formatting in flowchart nodes.
            </span>
          </span>
        </label>
      </section>

      <section className="rounded-xl border border-dashed bg-muted/20 p-3">
        <p className="text-xs font-medium text-muted-foreground">Current config</p>
        <code className="mt-1 block break-all text-[11px] text-muted-foreground">
          {`theme=${mermaidConfig.theme}; security=${mermaidConfig.securityLevel}; font=${mermaidConfig.fontFamily}; htmlLabels=${String(mermaidConfig.htmlLabels)}`}
        </code>
      </section>

      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => setMermaidConfig({ ...DEFAULT_MERMAID_CONFIG })}
        disabled={isDefaultConfig}
      >
        Reset Config to Default
      </Button>
    </div>
  );
}
