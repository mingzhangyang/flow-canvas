// FC4.1: art-direction chart themes (docs/fc4.1-chart-themes.md). Loaded on
// demand by utils/mermaid-render.ts, so the entry chunk keeps only the option
// list and ground colors (config/mermaid-config.ts). Values are constants, not
// user input; they still pass the strict render and SVG validation.
import type { ArtTheme } from './mermaid-config';

export type ChartCurve = 'linear' | 'step' | 'basis' | 'monotoneX';

export interface ChartThemeStyle {
  curve: ChartCurve;
  fontFamily: string;
  themeVariables: Readonly<Record<string, string | boolean>>;
  themeCSS: string;
}

/** Chart font size; edge labels are set to EDGE_LABEL_SIZE in themeCSS. */
export const CHART_FONT_SIZE = '14px';
export const EDGE_LABEL_SIZE = '12px';

// System stacks only: web fonts cannot be embedded in exported SVG or PNG.
const CJK_SANS = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const EDGE_LABEL_CSS = `.edgeLabel,.edgeLabel p,.edgeLabel span{font-size:${EDGE_LABEL_SIZE}}`;

const editorial: ChartThemeStyle = {
  curve: 'linear',
  fontFamily: 'Georgia,"Songti SC","Noto Serif CJK SC",serif',
  themeVariables: {
    background: '#ffffff',
    primaryColor: '#ffffff',
    primaryTextColor: '#111111', primaryBorderColor: '#111111', lineColor: '#111111', textColor: '#111111',
    secondaryColor: '#f2f0eb', noteBkgColor: '#f2f0eb',
    tertiaryColor: '#f7f6f2', clusterBkg: '#f7f6f2',
    clusterBorder: '#9a968c', noteBorderColor: '#9a968c', actorLineColor: '#9a968c',
    edgeLabelBackground: '#ffffff',
    activationBkgColor: '#e8eefd', activationBorderColor: '#1d4ed8',
    noteTextColor: '#111111', titleColor: '#111111',
    actorBkg: '#ffffff', actorBorder: '#111111', actorTextColor: '#111111',
    signalColor: '#111111', signalTextColor: '#111111',
    labelBoxBkgColor: '#f2f0eb', labelBoxBorderColor: '#9a968c', labelTextColor: '#111111',
    loopTextColor: '#111111', sequenceNumberColor: '#ffffff',
  },
  themeCSS: '.node rect,.node path,.node circle{stroke-width:1.2px}.node polygon{fill:#e8eefd;stroke:#1d4ed8;stroke-width:1.4px}.edgeLabel{font-style:italic}',
};

const blueprint: ChartThemeStyle = {
  curve: 'step',
  fontFamily: `ui-monospace,"SF Mono",Menlo,Consolas,${CJK_SANS}`,
  themeVariables: {
    darkMode: true,
    background: '#0b3d91',
    primaryColor: '#0f4db0',
    primaryTextColor: '#f5f9ff', textColor: '#f5f9ff',
    primaryBorderColor: '#cfe2ff',
    lineColor: '#e8f1ff',
    secondaryColor: '#0d4499', tertiaryColor: '#0d4499', clusterBkg: '#0d4499', noteBkgColor: '#0d4499',
    clusterBorder: '#9cc2ff', actorLineColor: '#9cc2ff',
    edgeLabelBackground: '#0b3d91',
    noteBorderColor: '#ffd166', activationBorderColor: '#ffd166',
    activationBkgColor: '#0f4db0',
    noteTextColor: '#f5f9ff', titleColor: '#f5f9ff',
    actorBkg: '#0f4db0', actorBorder: '#cfe2ff', actorTextColor: '#f5f9ff',
    signalColor: '#e8f1ff', signalTextColor: '#f5f9ff',
    labelBoxBkgColor: '#0d4499', labelBoxBorderColor: '#9cc2ff', labelTextColor: '#f5f9ff',
    loopTextColor: '#f5f9ff', sequenceNumberColor: '#0b3d91',
  },
  themeCSS: '.cluster rect{stroke-dasharray:6 4}.node rect{stroke-width:1.5px}.node polygon{fill:#0b3d91;stroke:#ffd166;stroke-width:1.6px}.flowchart-link{stroke-width:1.4px}',
};

const botanical: ChartThemeStyle = {
  curve: 'basis',
  fontFamily: `"Avenir Next","Segoe UI",system-ui,${CJK_SANS}`,
  themeVariables: {
    background: '#f4f7f1',
    primaryColor: '#e3eedc',
    primaryTextColor: '#1f3320', textColor: '#1f3320',
    primaryBorderColor: '#4f7a4a',
    lineColor: '#6b8f5e',
    secondaryColor: '#f6e7d6', noteBkgColor: '#f6e7d6',
    tertiaryColor: '#eef3ea',
    clusterBkg: '#eaf1e5',
    clusterBorder: '#a9c19e', actorLineColor: '#a9c19e',
    noteBorderColor: '#c9a27e', noteTextColor: '#3b2a1a',
    activationBkgColor: '#f6e3ea', activationBorderColor: '#b0476c',
    edgeLabelBackground: '#f4f7f1', titleColor: '#1f3320',
    actorBkg: '#e3eedc', actorBorder: '#4f7a4a', actorTextColor: '#1f3320',
    // Darker than lineColor so the white sequence numbers drawn on it reach 4.5:1.
    signalColor: '#4f7a4a', signalTextColor: '#1f3320',
    labelBoxBkgColor: '#f6e7d6', labelBoxBorderColor: '#c9a27e', labelTextColor: '#3b2a1a',
    loopTextColor: '#1f3320', sequenceNumberColor: '#ffffff',
  },
  themeCSS: '.node rect,.cluster rect,.actor{rx:10px;ry:10px}.node polygon{fill:#f6e3ea;stroke:#b0476c;stroke-width:1.4px}.flowchart-link{stroke-width:1.6px}',
};

const midnight: ChartThemeStyle = {
  curve: 'monotoneX',
  fontFamily: `system-ui,"Segoe UI",${CJK_SANS}`,
  themeVariables: {
    darkMode: true,
    background: '#0e1116',
    primaryColor: '#1a2030', actorBkg: '#1a2030',
    primaryTextColor: '#e6eaf2', textColor: '#e6eaf2',
    // Raised from the mockup's #3b4a6b (1.84:1 on the node) to reach 3:1 for shapes.
    primaryBorderColor: '#5f719a', actorBorder: '#5f719a',
    lineColor: '#8a97b3', signalColor: '#8a97b3',
    secondaryColor: '#151a26', tertiaryColor: '#151a26',
    clusterBkg: '#131826', clusterBorder: '#2c3650',
    noteBkgColor: '#1e2a3f', activationBkgColor: '#1e2a3f',
    noteBorderColor: '#7dd3fc', activationBorderColor: '#7dd3fc',
    noteTextColor: '#e6eaf2', titleColor: '#e6eaf2',
    edgeLabelBackground: '#0e1116',
    actorTextColor: '#e6eaf2', actorLineColor: '#5f719a',
    signalTextColor: '#e6eaf2',
    labelBoxBkgColor: '#1e2a3f', labelBoxBorderColor: '#7dd3fc', labelTextColor: '#e6eaf2',
    loopTextColor: '#e6eaf2', sequenceNumberColor: '#0e1116',
  },
  themeCSS: '',
};

const withShared = (style: ChartThemeStyle): ChartThemeStyle => ({
  ...style,
  themeVariables: { ...style.themeVariables, fontFamily: style.fontFamily, fontSize: CHART_FONT_SIZE },
  themeCSS: style.themeCSS + EDGE_LABEL_CSS,
});

export const CHART_THEMES: Readonly<Record<ArtTheme, ChartThemeStyle>> = {
  editorial: withShared(editorial),
  blueprint: withShared(blueprint),
  botanical: withShared(botanical),
  midnight: withShared(midnight),
};
