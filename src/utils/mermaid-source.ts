// Keep the application's source ceiling and Mermaid's fallback threshold aligned.
export const MAX_DIAGRAM_TEXT_SIZE = 50_000;
/** FC4.2: gallery thumbnails render only diagrams up to this length, public and local alike. */
export const THUMBNAIL_CODE_MAX = 8000;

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
    const field = match?.[1].match(/^[ \t]*title[ \t]*:([^\n]+)$/);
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
  // Restart at nested image openers so unfinished labels cannot rescan the entire suffix.
  if (/\burl\s*\(|@(?:import|font-face)\b|(?:-webkit-)?image-set\s*\(|!\[(?:[^\]!]|!(?!\[))*\]\s*\(/i.test(code)) {
    throw new DiagramSecurityError('External images, fonts and CSS resources are not allowed.');
  }
  // Title re-encoding can grow the source. Mermaid 11.14 preprocessing then
  // removes front matter/comments or makes length-preserving substitutions.
  if (code.length > MAX_DIAGRAM_TEXT_SIZE) throw new DiagramSecurityError('The diagram is too large.');
  return code;
}
