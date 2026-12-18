// FC3.3: the snippet data is about 2 KiB gzip, so it is a chunk of its own,
// loaded when the menu opens instead of with the entry bundle.
type SnippetModule = typeof import('./snippets');

let pending: Promise<SnippetModule> | null = null;

export function loadSnippets() {
  pending ??= import('./snippets').catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
