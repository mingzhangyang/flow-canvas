import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHART_FONT_SIZE, CHART_THEMES, EDGE_LABEL_SIZE } from '../../src/config/chart-themes';
import { chartGround, isArtTheme, isPublicConfig, normalizeRenderConfig, THEME_OPTIONS, type ArtTheme } from '../../src/config/mermaid-config';
import { createSecureMermaidConfig } from '../../src/utils/mermaid-security';

const ART: ArtTheme[] = ['editorial', 'blueprint', 'botanical', 'midnight'];

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex: string) {
  assert.match(hex, /^#[0-9a-f]{6}$/i, hex);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('contrast helper matches known WCAG values', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff') * 10) / 10, 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
});

test('text in every art theme reaches 4.5:1 against nodes and ground', () => {
  for (const theme of ART) {
    const style = CHART_THEMES[theme];
    const v = style.themeVariables as Record<string, string>;
    const ground = chartGround(theme);
    assert.equal(v.background, ground, `${theme} background is its ground`);
    const decision = style.themeCSS.match(/\.node polygon\{fill:(#[0-9a-f]{6})/i)?.[1];
    const pairs: Array<[string, string, string[]]> = [
      ['primaryTextColor', v.primaryTextColor, [v.primaryColor, v.secondaryColor, v.tertiaryColor, ...(decision ? [decision] : [])]],
      ['textColor', v.textColor, [ground, v.clusterBkg, v.edgeLabelBackground]],
      ['noteTextColor', v.noteTextColor, [v.noteBkgColor]],
      ['actorTextColor', v.actorTextColor, [v.actorBkg]],
      ['signalTextColor', v.signalTextColor, [ground]],
      ['loopTextColor', v.loopTextColor, [ground]],
      ['labelTextColor', v.labelTextColor, [v.labelBoxBkgColor]],
      ['sequenceNumberColor', v.sequenceNumberColor, [v.signalColor]],
      ['titleColor', v.titleColor, [ground]],
    ];
    for (const [name, text, surfaces] of pairs) {
      for (const surface of surfaces) {
        const ratio = contrast(text, surface);
        assert.ok(ratio >= 4.5, `${theme}: ${name} ${text} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

// Node outlines are shapes, not text: WCAG 1.4.11 asks 3:1. Cluster borders and
// lifelines are decorative separators and stay as approved in the mockup.
test('node borders in every art theme reach 3:1 against the node and the ground', () => {
  for (const theme of ART) {
    const v = CHART_THEMES[theme].themeVariables as Record<string, string>;
    for (const [name, border, surface] of [
      ['primaryBorderColor', v.primaryBorderColor, v.primaryColor],
      ['primaryBorderColor', v.primaryBorderColor, chartGround(theme)],
      ['actorBorder', v.actorBorder, v.actorBkg],
      ['actorBorder', v.actorBorder, chartGround(theme)],
    ]) {
      const ratio = contrast(border, surface);
      assert.ok(ratio >= 3, `${theme}: ${name} ${border} on ${surface} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('art themes use the approved curves, fonts and sizes', () => {
  assert.deepEqual(ART.map((theme) => CHART_THEMES[theme].curve), ['linear', 'step', 'basis', 'monotoneX']);
  assert.deepEqual(ART.map(chartGround), ['#ffffff', '#0b3d91', '#f4f7f1', '#0e1116']);
  assert.equal(CHART_THEMES.blueprint.themeVariables.darkMode, true);
  assert.equal(CHART_THEMES.midnight.themeVariables.darkMode, true);
  for (const theme of ART) {
    const style = CHART_THEMES[theme];
    assert.equal(style.themeVariables.fontSize, CHART_FONT_SIZE);
    assert.equal(style.themeVariables.fontFamily, style.fontFamily);
    assert.ok(style.themeCSS.includes(`font-size:${EDGE_LABEL_SIZE}`));
    // System stacks only: no web font loading, no resources.
    assert.doesNotMatch(style.themeCSS + style.fontFamily, /@|url\(|\\|[<>]/);
    assert.match(style.fontFamily, /(?:sans-serif|serif)$/);
  }
  assert.match(CHART_THEMES.editorial.fontFamily, /^Georgia,"Songti SC"/);
  for (const theme of ['blueprint', 'botanical', 'midnight'] as const) {
    assert.match(CHART_THEMES[theme].fontFamily, /"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif$/);
  }
});

test('art themes are listed, stored and accepted by public validation', () => {
  for (const theme of ART) {
    assert.ok(THEME_OPTIONS.some((option) => option.value === theme));
    assert.ok(isArtTheme(theme));
    const config = normalizeRenderConfig({ theme, securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true });
    assert.equal(config.theme, theme);
    assert.ok(isPublicConfig(config));
  }
  assert.equal(normalizeRenderConfig({ theme: 'vaporwave' }).theme, 'default');
  for (const theme of ['default', 'neutral', 'forest', 'base'] as const) assert.equal(chartGround(theme), '#ffffff');
  assert.equal(chartGround('dark'), '#333333');
});

test('an art theme maps to Mermaid base with its variables, CSS, curve and font', () => {
  for (const theme of ART) {
    const style = CHART_THEMES[theme];
    for (const kind of ['svg', 'png'] as const) {
      const config = createSecureMermaidConfig({ theme, fontFamily: 'inherit', htmlLabels: true }, kind, style);
      assert.equal(config.theme, 'base');
      assert.equal(config.securityLevel, 'strict');
      assert.equal(config.themeCSS, style.themeCSS);
      assert.equal(config.fontFamily, style.fontFamily);
      assert.deepEqual(config.themeVariables, { ...style.themeVariables, fontFamily: style.fontFamily });
      assert.deepEqual(config.flowchart, { htmlLabels: kind === 'svg', curve: style.curve });
      for (const key of ['theme', 'themeVariables', 'themeCSS', 'flowchart', 'fontFamily']) assert.ok(config.secure.includes(key));
    }
  }
  // An explicit font setting wins over the theme's stack.
  const explicit = createSecureMermaidConfig({ theme: 'blueprint', fontFamily: 'Georgia, serif' }, 'svg', CHART_THEMES.blueprint);
  assert.equal(explicit.fontFamily, 'Georgia, serif');
  assert.equal(explicit.themeVariables.fontFamily, 'Georgia, serif');
});

test('Mermaid themes produce the same config as before FC4.1', () => {
  for (const theme of ['default', 'neutral', 'dark', 'forest', 'base'] as const) {
    // A style passed for a Mermaid theme is ignored.
    const config = createSecureMermaidConfig({ theme }, 'svg', CHART_THEMES.blueprint);
    assert.equal(config.theme, theme);
    assert.equal('themeCSS' in config, false);
    assert.deepEqual(config.themeVariables, { fontFamily: 'system-ui, sans-serif' });
    assert.deepEqual(config.flowchart, { htmlLabels: true });
  }
});
