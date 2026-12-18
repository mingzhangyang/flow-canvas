// FC4.2: the template library is a chunk of its own, loaded when the menu
// opens, like the FC3.3 snippets.
type TemplateModule = typeof import('./library');

let pending: Promise<TemplateModule> | null = null;

export function loadTemplates() {
  pending ??= import('./library').catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
