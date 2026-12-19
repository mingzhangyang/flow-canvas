import assert from 'node:assert/strict';
import test from 'node:test';
import { toHex } from 'khroma';
import { CHART_THEMES } from '../../src/config/chart-themes';
import { THEME_OPTIONS, chartGround, isArtTheme, type ChartTheme } from '../../src/config/mermaid-config';
import { THEME_SWATCHES } from '../../src/config/theme-swatches';

// FC4.4 (PR #20 review): the picker's swatches are a display copy of the theme
// colors; these tests keep that copy in step with what is rendered.

const hex = (color: string) => toHex(color).toLowerCase();
const themes = THEME_OPTIONS.map((option) => option.value as ChartTheme);

test('every theme in the picker has a swatch, on its own ground', () => {
  assert.deepEqual(Object.keys(THEME_SWATCHES).sort(), [...themes].sort());
  for (const theme of themes) assert.equal(THEME_SWATCHES[theme].ground, chartGround(theme), theme);
});

test("art theme swatches use the colors of config/chart-themes.ts", () => {
  for (const theme of themes.filter(isArtTheme)) {
    const vars = CHART_THEMES[theme].themeVariables as Record<string, string>;
    const swatch = THEME_SWATCHES[theme];
    assert.equal(swatch.fill, hex(vars.primaryColor), `${theme} fill`);
    assert.equal(swatch.border, hex(vars.primaryBorderColor), `${theme} border`);
    assert.equal(swatch.line, hex(vars.lineColor), `${theme} line`);
    assert.equal(swatch.accent, hex(vars.activationBorderColor), `${theme} accent`);
  }
});

test("Mermaid theme swatches use Mermaid's computed theme variables", async () => {
  const mermaid = (await import('mermaid')).default;
  for (const theme of themes.filter((value) => !isArtTheme(value))) {
    mermaid.initialize({ theme: theme as 'default', startOnLoad: false });
    const vars = mermaid.mermaidAPI.getConfig().themeVariables as Record<string, string>;
    const swatch = THEME_SWATCHES[theme];
    assert.equal(swatch.fill, hex(vars.mainBkg), `${theme} fill`);
    assert.equal(swatch.border, hex(vars.nodeBorder), `${theme} border`);
    assert.equal(swatch.line, hex(vars.lineColor), `${theme} line`);
    assert.equal(swatch.accent, swatch.border, `${theme} accent`);
  }
});
