import { isArtTheme, normalizeRenderConfig } from '../config/mermaid-config';
import type { ChartThemeStyle } from '../config/chart-themes';

import { DiagramSecurityError, MAX_DIAGRAM_TEXT_SIZE } from './mermaid-source';
export { DiagramSecurityError, MAX_DIAGRAM_TEXT_SIZE, prepareMermaidSource } from './mermaid-source';

// The editor, not a document, owns Mermaid configuration. The secure keys
// extend Mermaid's defaults; the source gate rejects configuration directives
// before Mermaid parses them. Never pass unvalidated configuration through.
export interface SecureLayout {
  /** FC4.2: the Gantt layout width (utils/gantt-width.ts); omitted for other diagrams. */
  ganttWidth?: number | null;
}

export function createSecureMermaidConfig(input: unknown, kind: 'svg' | 'png', art?: ChartThemeStyle, layout: SecureLayout = {}) {
  const config = normalizeRenderConfig(input);
  const htmlLabels = kind === 'svg' && config.htmlLabels;
  // FC4.1: an art theme is Mermaid's `base` theme with its own variables,
  // CSS, curve and font. Its style is loaded on demand by the renderer.
  const style = isArtTheme(config.theme) ? art : undefined;
  // An SVG image does not inherit the app's CSS font family. Make the
  // default portable instead of falling back to the SVG viewer's serif font.
  const fontFamily = config.fontFamily !== 'inherit' ? config.fontFamily
    : style ? style.fontFamily : 'system-ui, sans-serif';
  return {
    startOnLoad: false,
    suppressErrorRendering: true,
    maxTextSize: MAX_DIAGRAM_TEXT_SIZE,
    securityLevel: 'strict' as const,
    secure: [
      'secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges',
      'suppressErrorRendering', 'dompurifyConfig', 'themeCSS', 'theme',
      'themeVariables', 'fontFamily', 'htmlLabels', 'flowchart',
      'arrowMarkerAbsolute', 'gantt',
    ],
    theme: isArtTheme(config.theme) ? 'base' as const : config.theme,
    fontFamily,
    themeVariables: style ? { ...style.themeVariables, fontFamily } : { fontFamily },
    ...(style ? { themeCSS: style.themeCSS } : {}),
    htmlLabels,
    flowchart: style ? { htmlLabels, curve: style.curve } : { htmlLabels },
    arrowMarkerAbsolute: false,
    // FC4.2: Gantt sizes itself from its container, the offscreen render host,
    // which has no width (Mermaid then falls back to 300 px). The renderer
    // passes a width that fits the chart instead (utils/gantt-width.ts).
    ...(layout.ganttWidth ? { gantt: { useWidth: layout.ganttWidth } } : {}),
  };
}

const GROUND_COLOR = /^#[0-9a-f]{6}$/i;

// FC4.1: paint an export on its theme's ground. Input and output are both
// validated static SVG: the ground is one <rect> with an inline fill, and the
// result is re-validated, so the FC1.3 boundary is unchanged.
export function withSvgGround(svg: ValidatedSvg, color: string): ValidatedSvg {
  if (!GROUND_COLOR.test(color)) throw new DiagramSecurityError('Invalid ground color.');
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg') throw new DiagramSecurityError('Expected an SVG diagram.');
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const rect = doc.createElementNS(SVG_NS, 'rect');
  // Overhang the viewBox by its own size on every side: when a viewer's box
  // (or a PNG canvas rounded to whole pixels) letterboxes the drawing, the
  // bands outside the viewBox are painted too. The root <svg> clips the rest.
  const [x, y, width, height] = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0
    ? [box[0] - box[2], box[1] - box[3], box[2] * 3, box[3] * 3].map(String)
    : ['-100%', '-100%', '300%', '300%'];
  for (const [name, value] of Object.entries({ x, y, width, height })) rect.setAttribute(name, value);
  rect.setAttribute('data-flowcanvas-ground', '');
  // Inline style beats Mermaid's stylesheet rules for rect elements.
  rect.setAttribute('style', `fill:${color};stroke:none`);
  root.insertBefore(rect, root.firstChild);
  return validateStaticSvg(new XMLSerializer().serializeToString(root));
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';
const SVG_TAGS = new Set('svg g path rect circle ellipse line polyline polygon text tspan textPath defs marker clipPath mask pattern linearGradient radialGradient stop title desc style a use symbol foreignObject filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence switch'.toLowerCase().split(' '));
const HTML_TAGS = new Set('div span p br b strong i em u s del sub sup code pre blockquote ul ol li table thead tbody tr th td hr a small'.split(' '));
const MATH_TAGS = new Set('math mrow mi mn mo mtext msup msub msubsup mfrac msqrt mroot mtable mtr mtd mover munder munderover semantics annotation mspace mpadded mstyle mfenced menclose mphantom mmultiscripts mprescripts none merror'.split(' '));
const LOCAL_REFERENCE = /^#[\w:.-]+$/u;
const CSS_ATTRIBUTES = /^(?:style|fill|stroke|filter|mask|clip-path|marker(?:-start|-mid|-end)?|cursor|background(?:-image)?|color-profile)$/i;
const RESOURCE_ATTRIBUTES = /^(?:src|srcset|poster|background|action|formaction|ping|data|archive|codebase|manifest|srcdoc|longdesc|lowsrc|dynsrc)$/i;

function assertSafeCss(css: string) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // Do not try to decode CSS escapes or support loading constructs. Preserve
  // normal Mermaid rules, colors, typography, local gradients and markers.
  if (/\\|@(?:import|font-face|namespace)\b|(?:-webkit-)?(?:image-set|cross-fade)\s*\(|\b(?:expression|element|paint|image|src)\s*\(|-moz-binding|\bbehavior\s*:/i.test(text)) {
    throw new DiagramSecurityError('Rendered diagram contains unsupported CSS.');
  }
  const remaining = text.replace(/\burl\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi, (_all, double, single, bare) => {
    if (!LOCAL_REFERENCE.test((double ?? single ?? bare ?? '').trim())) {
      throw new DiagramSecurityError('Rendered diagram contains a non-local resource.');
    }
    return '';
  });
  if (/\burl\s*\(/i.test(remaining)) throw new DiagramSecurityError('Invalid CSS resource reference.');
}

// Keep plain strings out of the preview/export path. Only brand the final
// serialized bytes after both HTML and XML checks.
declare const staticSvg: unique symbol;
export type ValidatedSvg = string & { readonly [staticSvg]: true };

// Validate the strict renderer's output in an inert template; do not mount it
// in the app DOM. XML serialization also makes HTML line breaks SVG-compatible.
// This is deliberately a restricted static SVG format, not a general-purpose
// sanitizer or permission to insert arbitrary SVG with innerHTML.
export function validateStaticSvg(svg: string): ValidatedSvg {
  if (/<!doctype|<\?xml-stylesheet/i.test(svg)) throw new DiagramSecurityError('Invalid SVG document.');
  const template = document.createElement('template');
  template.innerHTML = svg;
  const root = template.content.firstElementChild;
  if (!root || root.namespaceURI !== SVG_NS || root.localName !== 'svg'
    || template.content.children.length !== 1
    || Array.from(template.content.childNodes).some((node) => node !== root && (node.nodeType !== 3 || Boolean(node.textContent?.trim())))) {
    throw new DiagramSecurityError('Expected a single static SVG diagram.');
  }
  validateSvgTree(root, true);
  const serialized = new XMLSerializer().serializeToString(root);
  const parsed = new DOMParser().parseFromString(serialized, 'image/svg+xml');
  if (parsed.documentElement.namespaceURI !== SVG_NS || parsed.documentElement.localName !== 'svg'
    || parsed.getElementsByTagName('parsererror').length) {
    throw new DiagramSecurityError('Rendered diagram is not valid SVG XML.');
  }
  // Check the XML interpretation too: the HTML parser does not assign every
  // namespaced attribute the same way as an XML parser (e.g. xml:base).
  validateSvgTree(parsed.documentElement, false);
  return serialized as ValidatedSvg;
}

function validateSvgTree(root: Element, stripLinks: boolean) {
  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    const name = element.localName.toLowerCase();
    const allowed = element.namespaceURI === SVG_NS ? SVG_TAGS
      : element.namespaceURI === HTML_NS ? HTML_TAGS
        : element.namespaceURI === MATH_NS ? MATH_TAGS : null;
    if (!allowed?.has(name) || (element.namespaceURI !== SVG_NS && !element.closest('foreignObject'))) {
      throw new DiagramSecurityError(`Unsupported element in rendered diagram: ${name}.`);
    }
    if (name === 'style') assertSafeCss(element.textContent ?? '');
    for (const attribute of Array.from(element.attributes)) {
      const key = attribute.name.toLowerCase().split(':').at(-1) ?? '';
      if (attribute.namespaceURI === 'http://www.w3.org/2000/xmlns/'
        && ![SVG_NS, HTML_NS, MATH_NS, 'http://www.w3.org/1999/xlink'].includes(attribute.value)) {
        throw new DiagramSecurityError('Unexpected XML namespace.');
      }
      if (key.startsWith('on') || key === 'base' || RESOURCE_ATTRIBUTES.test(key)) {
        throw new DiagramSecurityError('Rendered diagram contains an active attribute.');
      }
      if (key === 'href') {
        // No navigation or external references in preview or downloaded SVG.
        if (name === 'a' && stripLinks) { element.removeAttributeNode(attribute); continue; }
        if (name === 'a') throw new DiagramSecurityError('Rendered diagram contains a navigation reference.');
        if (!LOCAL_REFERENCE.test(attribute.value)) throw new DiagramSecurityError('Rendered diagram contains a non-local reference.');
      }
      if (CSS_ATTRIBUTES.test(key) || /\burl\s*\(/i.test(attribute.value)) assertSafeCss(attribute.value);
    }
  }
}
