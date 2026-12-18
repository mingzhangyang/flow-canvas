// FC3.3: diagram starters and common syntax, inserted into the current
// document. DOM-free and CodeMirror-free. Loaded on demand (snippet-loader.ts)
// when the menu opens; the menu sends the editor plans computed here.
import type { EditorCommand, EditPlan } from './commands';
export type { EditPlan };

export type DiagramKind = 'flowchart' | 'sequence' | 'class' | 'state' | 'er' | 'gantt' | 'pie' | 'mindmap';

export interface Snippet {
  label: string;
  /** Whole lines. Inner lines keep their indentation relative to the first. */
  text: string;
  /** Selected after inserting, so typing replaces it. The first occurrence in `text`. */
  select?: string;
}

export interface Starter {
  kind: DiagramKind;
  label: string;
  code: string;
}

export const DIAGRAM_LABELS: Record<DiagramKind, string> = {
  flowchart: 'Flowchart',
  sequence: 'Sequence',
  class: 'Class',
  state: 'State',
  er: 'Entity relationship',
  gantt: 'Gantt',
  pie: 'Pie',
  mindmap: 'Mindmap',
};

const starter = (kind: DiagramKind, lines: string[]): Starter => ({ kind, label: DIAGRAM_LABELS[kind], code: lines.join('\n') + '\n' });

export const STARTERS: readonly Starter[] = [
  starter('flowchart', ['flowchart TD', '    A[Start] --> B{Decision}', '    B -->|Yes| C[Do it]', '    B -->|No| D[Skip]']),
  starter('sequence', ['sequenceDiagram', '    participant A as Alice', '    participant B as Bob', '    A->>B: Hello', '    B-->>A: Hi']),
  starter('class', ['classDiagram', '    class Animal {', '        +String name', '        +move()', '    }', '    Animal <|-- Dog']),
  starter('state', ['stateDiagram-v2', '    [*] --> Idle', '    Idle --> Running : start', '    Running --> [*]']),
  starter('er', ['erDiagram', '    CUSTOMER ||--o{ ORDER : places', '    CUSTOMER {', '        string name', '    }']),
  starter('gantt', ['gantt', '    title Plan', '    dateFormat YYYY-MM-DD', '    section Phase 1', '    Task one :t1, 2026-01-05, 5d', '    Task two :after t1, 3d']),
  starter('pie', ['pie title Share', '    "First" : 60', '    "Second" : 40']),
  starter('mindmap', ['mindmap', '  root((Topic))', '    Idea A', '    Idea B']),
];

export const COMMENT_SNIPPET: Snippet = { label: 'Comment', text: '%% Note', select: 'Note' };

export const SNIPPETS: Record<DiagramKind, readonly Snippet[]> = {
  flowchart: [
    { label: 'Node', text: 'N1[Label]', select: 'Label' },
    { label: 'Decision', text: 'Q1{Question?}', select: 'Question?' },
    { label: 'Link', text: 'A --> B', select: 'B' },
    { label: 'Link with label', text: 'A -->|label| B', select: 'label' },
    { label: 'Subgraph', text: 'subgraph Group\n    A\nend', select: 'Group' },
    { label: 'Style class', text: 'classDef highlight fill:#fde68a,stroke:#b45309\nclass A highlight', select: 'A' },
  ],
  sequence: [
    { label: 'Participant', text: 'participant C as Carol', select: 'Carol' },
    { label: 'Message', text: 'A->>B: Message', select: 'Message' },
    { label: 'Reply', text: 'B-->>A: Reply', select: 'Reply' },
    { label: 'Note', text: 'Note right of A: Note', select: 'Note' },
    { label: 'Loop', text: 'loop Every minute\n    A->>B: Ping\nend', select: 'Every minute' },
    { label: 'Alternative', text: 'alt Success\n    B-->>A: OK\nelse Failure\n    B-->>A: Error\nend', select: 'Success' },
  ],
  class: [
    { label: 'Class', text: 'class Name {\n    +String field\n    +method()\n}', select: 'Name' },
    { label: 'Inheritance', text: 'Parent <|-- Child', select: 'Child' },
    { label: 'Composition', text: 'Whole *-- Part', select: 'Part' },
    { label: 'Association', text: 'A --> B : uses', select: 'uses' },
  ],
  state: [
    { label: 'State', text: 'S1 : Description', select: 'Description' },
    { label: 'Transition', text: 'S1 --> S2 : event', select: 'event' },
    { label: 'Start', text: '[*] --> S1', select: 'S1' },
    { label: 'End', text: 'S1 --> [*]', select: 'S1' },
    { label: 'Composite state', text: 'state Group {\n    [*] --> Inner\n}', select: 'Group' },
  ],
  er: [
    { label: 'Entity', text: 'ENTITY {\n    string name\n    int id PK\n}', select: 'ENTITY' },
    { label: 'One to many', text: 'A ||--o{ B : has', select: 'has' },
    { label: 'One to one', text: 'A ||--|| B : owns', select: 'owns' },
  ],
  gantt: [
    { label: 'Section', text: 'section Phase', select: 'Phase' },
    { label: 'Task', text: 'Task :t2, 2026-01-05, 5d', select: 'Task' },
    { label: 'Task after another', text: 'Next task :after t1, 3d', select: 'Next task' },
    { label: 'Milestone', text: 'Milestone :milestone, m1, 2026-02-01, 0d', select: 'Milestone' },
  ],
  pie: [
    { label: 'Slice', text: '"Label" : 10', select: 'Label' },
  ],
  mindmap: [
    { label: 'Node', text: 'Idea', select: 'Idea' },
    { label: 'Rounded node', text: '(Idea)', select: 'Idea' },
    { label: 'Square node', text: '[Idea]', select: 'Idea' },
  ],
};

const HEADERS: Array<[RegExp, DiagramKind]> = [
  [/^(?:graph|flowchart)(?:\s|$)/, 'flowchart'],
  [/^sequenceDiagram\b/, 'sequence'],
  [/^classDiagram(?:-v2)?\b/, 'class'],
  [/^stateDiagram(?:-v2)?\b/, 'state'],
  [/^erDiagram\b/, 'er'],
  [/^gantt\b/, 'gantt'],
  [/^pie\b/, 'pie'],
  [/^mindmap\b/, 'mindmap'],
];

/** The index of the diagram's header line: the first that is not blank, a comment or front matter. */
function headerLine(lines: readonly string[]) {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i += 1;
  if (lines[i]?.trim() === '---') {
    i += 1;
    while (i < lines.length && lines[i].trim() !== '---') i += 1;
    i += 1;
  }
  while (i < lines.length && (!lines[i].trim() || lines[i].trim().startsWith('%%'))) i += 1;
  return i < lines.length ? i : -1;
}

export function detectDiagramKind(code: string): DiagramKind | null {
  const lines = code.split('\n');
  const index = headerLine(lines);
  if (index < 0) return null;
  const header = lines[index].trim();
  return HEADERS.find(([pattern]) => pattern.test(header))?.[1] ?? null;
}

/** The snippets offered for a document: its kind's, then a comment. */
export function snippetsFor(kind: DiagramKind | null): readonly Snippet[] {
  return kind ? [...SNIPPETS[kind], COMMENT_SNIPPET] : [COMMENT_SNIPPET];
}

const indentOf = (line: string) => line.match(/^[ \t]*/)![0];
const DEFAULT_INDENT = '    ';

/**
 * Where and how a snippet goes: on a new line after the cursor's line, or in
 * place of the cursor's line when it is blank. Each line gets the indentation
 * of the nearest content line; below the diagram header, that of the next
 * content line, or 4 spaces.
 */
export function planInsertion(doc: string, head: number, snippet: Snippet): EditPlan {
  const lines = doc.split('\n');
  const text = snippet.text;
  if (!doc.trim()) {
    return withSelection({ from: 0, to: doc.length, insert: text }, 0, snippet);
  }
  const position = Math.max(0, Math.min(head, doc.length));
  const lineIndex = doc.slice(0, position).split('\n').length - 1;
  const lineStart = lines.slice(0, lineIndex).reduce((sum, line) => sum + line.length + 1, 0);
  const line = lines[lineIndex];
  const blank = !line.trim();

  let reference = lineIndex;
  while (reference >= 0 && !lines[reference].trim()) reference -= 1;
  const header = headerLine(lines);
  let indent: string;
  if (reference < 0 || reference <= header) {
    const next = lines.findIndex((candidate, index) => index > Math.max(lineIndex, header) && candidate.trim());
    indent = next >= 0 && indentOf(lines[next]) ? indentOf(lines[next]) : DEFAULT_INDENT;
  } else {
    indent = indentOf(lines[reference]);
  }
  const body = text.split('\n').map((part) => indent + part).join('\n');

  if (blank) {
    return withSelection({ from: lineStart, to: lineStart + line.length, insert: body }, lineStart, snippet, indent);
  }
  const lineEnd = lineStart + line.length;
  return withSelection({ from: lineEnd, to: lineEnd, insert: '\n' + body }, lineEnd + 1, snippet, indent);
}

function withSelection(edit: { from: number; to: number; insert: string }, bodyStart: number, snippet: Snippet, indent = ''): EditPlan {
  const end = edit.from + edit.insert.length;
  const offset = snippet.select ? snippet.text.indexOf(snippet.select) : -1;
  if (offset < 0) return { ...edit, anchor: end, head: end };
  // The selected text is on the snippet's first line or a later one; each line gained `indent`.
  const linesBefore = snippet.text.slice(0, offset).split('\n').length;
  const anchor = bodyStart + offset + indent.length * linesBefore;
  return { ...edit, anchor, head: anchor + snippet.select!.length };
}

/** A starter replaces the whole text, as one edit in the same document. */
export function planStarter(doc: string, starter: Starter): EditPlan {
  return { from: 0, to: doc.length, insert: starter.code, anchor: starter.code.length, head: starter.code.length };
}

/** The editor command for a snippet: inserted at the cursor. */
export function snippetCommand(snippet: Snippet): EditorCommand {
  return { kind: 'edit', label: snippet.label, plan: (doc, head) => planInsertion(doc, head, snippet) };
}

/**
 * The editor command for a starter in a blank document: it fills the text as
 * one undo step. A document with text gets the starter as a new document
 * instead (App, behind the same confirmation as Examples), so its file name
 * and library identity are never reused for different content.
 */
export function starterCommand(starter: Starter): EditorCommand {
  return { kind: 'edit', label: starter.label, plan: (doc) => planStarter(doc, starter) };
}
