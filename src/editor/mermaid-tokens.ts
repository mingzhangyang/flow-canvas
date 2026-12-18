import type { StreamParser, StringStream } from '@codemirror/language';

// A small line tokenizer for Mermaid. Highlighting only: it never decides
// whether a diagram is valid, Mermaid does that during render.

const DIAGRAMS = new Set([
  'graph', 'flowchart', 'sequenceDiagram', 'classDiagram', 'classDiagram-v2', 'stateDiagram', 'stateDiagram-v2',
  'erDiagram', 'gantt', 'pie', 'journey', 'gitGraph', 'mindmap', 'timeline', 'quadrantChart', 'requirementDiagram',
  'C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment', 'sankey-beta', 'xychart-beta',
  'block-beta', 'packet-beta', 'architecture-beta', 'kanban', 'radar-beta', 'treemap-beta',
]);

const KEYWORDS = new Set([
  'subgraph', 'end', 'direction', 'participant', 'actor', 'note', 'Note', 'loop', 'alt', 'else', 'opt', 'par',
  'and', 'rect', 'critical', 'break', 'class', 'classDef', 'style', 'linkStyle', 'click', 'title', 'section',
  'state', 'as', 'autonumber', 'activate', 'deactivate', 'over', 'left', 'right', 'of', 'dateFormat',
  'axisFormat', 'excludes', 'accTitle', 'accDescr', 'commit', 'branch', 'checkout', 'merge', 'box',
]);

const DIRECTIONS = new Set(['TB', 'TD', 'BT', 'RL', 'LR']);

// Links in flowcharts (`-->`, `-.->`, `==>`, `<-->`, `~~~`), sequence messages
// (`->>`, `--x`, `-)`), class relations (`<|--`, `*--`, `..>`) and ER
// cardinalities (`||--o{`). Letter ends are left to the word rule unless they
// close a link, so a node named `x` stays a node.
const ARROW = /^(?:<\|?|\*|[}|][o|]?)?(?:-+\.*-*|={2,}|\.{2,}|~{3,})(?:o\{|\|\{|o\||\|\||\|>|>>|>|\)|[xo](?!\w))?/;

export interface MermaidTokenState {
  lineStart: boolean;
  afterDiagram: boolean;
}

export const mermaidStreamParser: StreamParser<MermaidTokenState> = {
  name: 'mermaid',
  startState: () => ({ lineStart: true, afterDiagram: false }),
  copyState: (state) => ({ ...state }),
  token(stream: StringStream, state: MermaidTokenState) {
    if (stream.sol()) {
      state.lineStart = true;
      state.afterDiagram = false;
    }
    if (stream.eatSpace()) return null;
    const first = state.lineStart;
    state.lineStart = false;

    if (stream.match(/^%%\{.*?\}%%/)) return 'meta';
    if (stream.match('%%')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^"[^"]*"?/)) return 'string';
    if (stream.match(/^-?\d+(?:\.\d+)?%?(?![\w-])/)) return 'number';
    if (stream.match(ARROW)) return 'operator';
    if (stream.match(/^\|[^|]*\|?/)) return 'string';

    // Hyphens join words (`stateDiagram-v2`) but never swallow an arrow (`Alice->>Bob`).
    const word = stream.match(/^[A-Za-z_]\w*(?:-(?=\w)\w*)*/) as RegExpMatchArray | null;
    if (word) {
      const text = word[0];
      if (first && DIAGRAMS.has(text)) {
        state.afterDiagram = true;
        return 'keyword';
      }
      if (state.afterDiagram && DIRECTIONS.has(text)) return 'atom';
      return KEYWORDS.has(text) ? 'keyword' : null;
    }
    if (stream.match(/^[[\](){}]/)) return 'bracket';
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: '%%' } },
};
