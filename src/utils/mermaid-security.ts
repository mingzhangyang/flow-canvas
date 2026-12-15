import { normalizeRenderConfig } from '../config/mermaid-config';

// Keep the application's source ceiling and Mermaid's fallback threshold aligned.
export const MAX_DIAGRAM_TEXT_SIZE = 50_000;

// The editor, not a document, owns Mermaid configuration. The secure keys
// extend Mermaid's defaults; the source gate rejects configuration directives
// before Mermaid parses them. Never pass unvalidated configuration through.
export function createSecureMermaidConfig(input: unknown, kind: 'svg' | 'png') {
  const config = normalizeRenderConfig(input);
  const htmlLabels = kind === 'svg' && config.htmlLabels;
  // An SVG image does not inherit the app's CSS font family. Make the
  // default portable instead of falling back to the SVG viewer's serif font.
  const fontFamily = config.fontFamily === 'inherit' ? 'system-ui, sans-serif' : config.fontFamily;
  return {
    startOnLoad: false,
    suppressErrorRendering: true,
    maxTextSize: MAX_DIAGRAM_TEXT_SIZE,
    securityLevel: 'strict' as const,
    secure: [
      'secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges',
      'suppressErrorRendering', 'dompurifyConfig', 'themeCSS', 'theme',
      'themeVariables', 'fontFamily', 'htmlLabels', 'flowchart',
      'arrowMarkerAbsolute',
    ],
    theme: config.theme,
    fontFamily,
    themeVariables: { fontFamily },
    htmlLabels,
    flowchart: { htmlLabels },
    arrowMarkerAbsolute: false,
  };
}

export class DiagramSecurityError extends Error {
  constructor(message: string) {
    super(`Security policy: ${message}`);
    this.name = 'DiagramSecurityError';
  }
}

// This is a conservative product policy, not an HTML/CSS sanitizer. Mermaid
// strict mode, the inert image preview, output validation and production CSP
// remain independent layers. Preserve the original source in the document.
export function prepareMermaidSource(input: string): string {
  if (input.length > MAX_DIAGRAM_TEXT_SIZE) throw new DiagramSecurityError('The diagram is too large.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input)) {
    throw new DiagramSecurityError('Unsupported control characters in diagram.');
  }
  let code = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/%%\s*\{/.test(code)) {
    throw new DiagramSecurityError('Embedded Mermaid directives are not allowed. Use the Config panel.');
  }
  // Support a title-only front matter block without passing arbitrary YAML to
  // Mermaid. Re-encode its value as a single JSON/YAML string. Reject unknown,
  // duplicate and multiline fields (including config, aliases and tags).
  if (/^\s*---[^\S\n]*(?:\n|$)/.test(code)) {
    const match = code.match(/^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
    const field = match?.[1].match(/^[ \t]*title[ \t]*:[ \t]*([^\n]+?)[ \t]*$/);
    if (!match || !field) {
      throw new DiagramSecurityError('Only a single title field is allowed in front matter. Use the Config panel.');
    }
    let title = field[1].trim();
    if (title.startsWith('"')) {
      try { title = JSON.parse(title); } catch { throw new DiagramSecurityError('Invalid quoted title.'); }
    } else if (title.startsWith("'")) {
      if (!/^'(?:[^']|'')*'$/.test(title)) throw new DiagramSecurityError('Invalid quoted title.');
      title = title.slice(1, -1).replace(/''/g, "'");
    } else if (/^[&*!|>{[\]@`]/.test(title)) {
      throw new DiagramSecurityError('Use a plain or quoted title.');
    }
    if (typeof title !== 'string' || !title.trim() || title.length > 240 || /[<>\x00-\x1f\x7f]/.test(title)) {
      throw new DiagramSecurityError('Invalid front matter title.');
    }
    code = `---\ntitle: ${JSON.stringify(title)}\n---\n${code.slice(match[0].length)}`;
  }
  // Reject active/raw markup and common automatic resource-loading syntax
  // before the library creates measurement elements in the document.
  const withoutBreaks = code.replace(/<br\s*\/?\s*>/gi, '').replace(/<<[a-z][a-z0-9 _-]*>>/gi, '');
  if (/<\/?[a-z][a-z0-9:-]*(?:\s|\/?>)/i.test(withoutBreaks) || /<!--|<!doctype|<\?/i.test(withoutBreaks)) {
    throw new DiagramSecurityError('Raw HTML is not allowed (line breaks are supported).');
  }
  // Mermaid parses node metadata as YAML and can load an image before its SVG
  // is available for validation. Reject the entire unvalidated syntax, not
  // individual key spellings (quoted, escaped, multiline, etc.).
  if (/@\s*\{/.test(code)) {
    throw new DiagramSecurityError('Extended node/edge metadata is not supported.');
  }
  if (/\burl\s*\(|@(?:import|font-face)\b|(?:-webkit-)?image-set\s*\(|!\[[^\]]*\]\s*\(/i.test(code)) {
    throw new DiagramSecurityError('External images, fonts and CSS resources are not allowed.');
  }
  // Title re-encoding can grow the source. Mermaid 11.14 preprocessing then
  // removes front matter/comments or makes length-preserving substitutions.
  if (code.length > MAX_DIAGRAM_TEXT_SIZE) throw new DiagramSecurityError('The diagram is too large.');
  return code;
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

// Validate the strict renderer's output in an inert template; do not mount it
// in the app DOM. XML serialization also makes HTML line breaks SVG-compatible.
// This is deliberately a restricted static SVG format, not a general-purpose
// sanitizer or permission to insert arbitrary SVG with innerHTML.
export function validateStaticSvg(svg: string): string {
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
  return serialized;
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
