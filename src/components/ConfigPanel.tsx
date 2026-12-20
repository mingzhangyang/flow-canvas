import { useState, type Dispatch, type SetStateAction } from 'react';
import { Palette, RotateCcw, ShieldCheck, Tags, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  type ChartTheme,
  type MermaidRenderConfig,
  CONFIG_PRESETS,
  DEFAULT_MERMAID_CONFIG,
  FONT_FAMILY_PRESETS,
  isArtTheme,
  normalizeFontFamily,
  SECURITY_LEVEL_OPTIONS,
  THEME_OPTIONS,
} from '../config/mermaid-config';
import { THEME_SWATCHES } from '../config/theme-swatches';

interface ConfigPanelProps {
  mermaidConfig: MermaidRenderConfig;
  setMermaidConfig: Dispatch<SetStateAction<MermaidRenderConfig>>;
}

const sectionClass = 'fc-surface space-y-3 p-4';
const headingClass = 'flex items-center gap-1.5 text-xs font-semibold text-foreground';
const hintClass = 'text-xs leading-relaxed text-muted-foreground';

/** A miniature chart in the theme's colors: two nodes, an edge and a decision. */
function ThemeSwatch({ theme, large = false, className }: { theme: ChartTheme; large?: boolean; className?: string }) {
  const c = THEME_SWATCHES[theme];
  return (
    <svg viewBox="0 0 64 36" aria-hidden="true" style={{ backgroundColor: c.ground }} className={cn('block w-full rounded-fc-sm ring-1 ring-foreground/10', large ? 'h-12' : 'h-9', className)}>
      <rect width="64" height="36" fill={c.ground} />
      <path d="M21 18H31M43 18H47" stroke={c.line} strokeWidth="1.2" />
      <rect x="6" y="11" width="15" height="14" rx="2.5" fill={c.fill} stroke={c.border} strokeWidth="1.2" />
      <path d="M37 10.5L44 18L37 25.5L30 18Z" transform="translate(1 0)" fill={c.fill} stroke={c.accent} strokeWidth="1.2" />
      <rect x="47" y="11" width="11" height="14" rx="2.5" fill={c.fill} stroke={c.border} strokeWidth="1.2" />
    </svg>
  );
}

function ThemeGroup({ legend, themes, value, onChange, large = false }: {
  legend: string;
  large?: boolean;
  themes: typeof THEME_OPTIONS;
  value: ChartTheme;
  onChange: (theme: ChartTheme) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-[11px] font-medium text-muted-foreground">{legend}</legend>
      <div className={cn('grid gap-1.5', 'md:gap-3', large ? 'grid-cols-2 md:@max-[16rem]:grid-cols-1' : 'grid-cols-3 md:@max-[16rem]:grid-cols-2')}>
        {themes.map((option) => {
          const [name, native] = option.label.split(' · ');
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                'group/theme relative flex cursor-pointer flex-col gap-1.5 rounded-fc-md border p-1.5 md:border-0 md:bg-transparent md:p-0 md:shadow-none transition-colors duration-[var(--fc-motion-fast)]',
                'has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                checked ? 'border-primary/60 bg-primary/8 shadow-sm' : 'border-border/70 bg-background/70 hover:border-primary/35 hover:bg-primary/5',
              )}
            >
              <input
                type="radio"
                name="chart-theme"
                value={option.value}
                checked={checked}
                aria-label={option.label}
                aria-describedby="chart-theme-description"
                onChange={() => onChange(option.value)}
                className="absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none rounded-fc-md opacity-0"
              />
              <ThemeSwatch
                theme={option.value}
                large={large}
                className={checked ? 'md:ring-2 md:ring-primary' : 'md:group-hover/theme:ring-primary/60'}
              />
              <span className="flex min-w-0 items-baseline justify-between gap-1 px-0.5 leading-tight">
                <span className="truncate text-[11px] font-semibold">{name}</span>
                {native ? <span className="shrink-0 text-[10px] text-muted-foreground">{native}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ConfigPanel({ mermaidConfig, setMermaidConfig }: ConfigPanelProps) {
  // Keep incomplete font names (quotes, commas, etc.) out of committed state.
  const [fontDraft, setFontDraft] = useState<string | null>(null);
  const selectedTheme = THEME_OPTIONS.find((option) => option.value === mermaidConfig.theme);
  const strict = SECURITY_LEVEL_OPTIONS[0];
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
  const setTheme = (theme: ChartTheme) => setMermaidConfig((prev) => ({ ...prev, theme }));
  const themeLabel = (theme: ChartTheme) => THEME_OPTIONS.find((option) => option.value === theme)?.label.split(' · ')[0] ?? theme;

  return (
    <div className="fc-config @container mx-auto w-full max-w-md space-y-3 pb-1 md:max-w-none md:space-y-5">
      <section className={sectionClass} aria-labelledby="config-presets-heading">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="config-presets-heading" className="text-sm font-semibold tracking-tight">Render settings</h2>
            <p className={cn(hintClass, 'mt-0.5')}>Saved with this diagram, its share links and library copies.</p>
          </div>
          <span className={cn('fc-pill shrink-0', activePresetLabel ? 'text-primary' : 'text-muted-foreground')}>
            {activePresetLabel ? `${activePresetLabel} preset` : 'Custom'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 md:@max-[21rem]:grid-cols-1">
          {CONFIG_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <Button
                key={preset.id}
                variant="outline"
                size="sm"
                aria-pressed={isActive}
                className={cn(
                  'h-auto min-h-20 min-w-0 flex-col items-start justify-start gap-1.5 py-2 text-left whitespace-normal md:shadow-none',
                  isActive ? 'border-primary/60 bg-primary/8 shadow-sm' : 'bg-background/70 hover:bg-primary/5',
                )}
                onClick={() => setMermaidConfig({ ...preset.config })}
              >
                <span className="block w-full leading-tight">
                  <span className="block break-words text-xs font-semibold">{preset.label}</span>
                  <span className="mt-0.5 block break-words text-[11px] font-normal text-muted-foreground">{preset.description}</span>
                </span>
                <span className="mt-auto flex w-full items-center gap-1.5">
                  <span className="h-6 w-10 shrink-0"><ThemeSwatch theme={preset.config.theme} className="size-full" /></span>
                  <span className="truncate text-[10px] font-medium text-muted-foreground">{themeLabel(preset.config.theme)}</span>
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      <section className={sectionClass} aria-labelledby="config-theme-heading">
        <h2 id="config-theme-heading" className={headingClass}>
          <Palette aria-hidden="true" className="size-3.5 text-primary" />
          Chart theme
        </h2>
        <ThemeGroup
          legend="Mermaid"
          themes={THEME_OPTIONS.filter((option) => !isArtTheme(option.value))}
          value={mermaidConfig.theme}
          onChange={setTheme}
        />
        <ThemeGroup
          legend="Art directions"
          themes={THEME_OPTIONS.filter((option) => isArtTheme(option.value))}
          value={mermaidConfig.theme}
          onChange={setTheme}
          large
        />
        <p id="chart-theme-description" className={hintClass} aria-live="polite">
          <span className="font-medium text-foreground">{selectedTheme?.label.split(' · ')[0]}</span>
          {selectedTheme ? ` — ${selectedTheme.description}` : null}
        </p>
      </section>

      <section className={sectionClass} aria-labelledby="config-text-heading">
        <h2 id="config-text-heading" className={headingClass}>
          <Type aria-hidden="true" className="size-3.5 text-primary" />
          Text
        </h2>
        <div>
          <label htmlFor="font-family" className="text-[11px] font-medium text-muted-foreground">Font family</label>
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
            aria-describedby="font-family-hint"
            className="mt-1 h-9 w-full rounded-fc-md border border-input bg-background/85 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            placeholder="inherit"
          />
          <p id="font-family-hint" className={cn(hintClass, 'mt-1')}>Applied on blur or Enter. Invalid names fall back to Inherit, which uses the theme&apos;s font.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FONT_FAMILY_PRESETS.map((preset) => {
              const active = mermaidConfig.fontFamily === preset.value;
              return (
                <Button
                  key={preset.value}
                  variant="outline"
                  size="xs"
                  aria-pressed={active}
                  className={cn('rounded-fc-full px-2.5', active ? 'border-primary/50 bg-primary/10 text-primary' : 'bg-background/85')}
                  onClick={() => setMermaidConfig((prev) => ({ ...prev, fontFamily: preset.value }))}
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-fc-md border border-border/70 bg-background/60 px-3 py-2.5 md:border-0 md:bg-transparent md:p-0 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
          <Tags aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Use HTML labels</span>
            <span className={cn(hintClass, 'mt-0.5 block')}>Richer label formatting in flowchart nodes. PNG export always uses plain text labels.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={mermaidConfig.htmlLabels}
            onChange={(e) => setMermaidConfig((prev) => ({ ...prev, htmlLabels: e.target.checked }))}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              'mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-fc-full p-0.5 transition-colors duration-[var(--fc-motion-fast)]',
              mermaidConfig.htmlLabels ? 'bg-primary' : 'bg-muted-foreground/30',
            )}
          >
            <span className={cn('size-4 rounded-fc-full bg-background shadow-sm transition-transform duration-[var(--fc-motion-fast)]', mermaidConfig.htmlLabels && 'translate-x-4')} />
          </span>
        </label>
      </section>

      <section className="flex items-start gap-3 rounded-fc-lg border border-border/70 bg-muted/35 p-4" aria-labelledby="config-security-heading">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h2 id="config-security-heading" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            Strict rendering
            <span className="fc-chip bg-primary/12 text-primary">Always on</span>
          </h2>
          <p className={cn(hintClass, 'mt-1')}>{strict.description}</p>
        </div>
      </section>

      <div className="flex items-center justify-between gap-2 px-1">
        <details className="min-w-0 text-[11px] text-muted-foreground">
          <summary className="cursor-pointer rounded-fc-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Technical summary</summary>
          <code className="mt-1 block break-all">
            {`theme=${mermaidConfig.theme}; security=${mermaidConfig.securityLevel}; font=${mermaidConfig.fontFamily}; htmlLabels=${String(mermaidConfig.htmlLabels)}`}
          </code>
        </details>
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 self-start text-muted-foreground"
          onClick={() => setMermaidConfig({ ...DEFAULT_MERMAID_CONFIG })}
          disabled={isDefaultConfig}
        >
          <RotateCcw aria-hidden="true" />
          Reset to default
        </Button>
      </div>
    </div>
  );
}
