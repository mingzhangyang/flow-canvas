# FC2.2 — Document and workspace controllers

Baseline `c48e044` includes the [FC2.1 document model](fc2.1-document-model.md) from PR #6.

## Ownership

| Module | Responsibility |
| --- | --- |
| App | Compose controllers and pages. Own theme, tabs, mobile layout, shortcuts and status display. |
| useWorkspaceController | Own the workspace snapshot, browser history, recovery, share loading, retry, discard decisions and storage warnings. |
| useDocumentController | Coordinate source and configuration edits, examples, file actions, library saves and publication. |
| useEditorFileActions | Read files, initiate downloads and copy share URLs. |
| hooks/workspace | Define the controller contracts and commit a changed snapshot through an injected persistence function. |
| domain/document | Apply the existing transition rules for identity, content version, revision and dirty flags. |

App supplies stable callbacks for view changes. The workspace controller exposes a rendered snapshot and a limited set of document actions. The document controller cannot replace a workspace or access its mutable refs.

## Commit and recovery

1. Read the latest document in the event handler. Apply a domain transition.
2. If the object is unchanged, preserve the workspace and any pending load. Otherwise write once to the active workspace's storage path outside React state updaters.
3. Install the entire workspace in the ref before scheduling React state. A failed write keeps the new document in memory, marks it volatile and enables the unload warning. The next successful write clears that warning.

Opening a share selects its session copy first. Returning to the local draft reloads from local storage. A navigation or recovery operation installs a workspace without writing the previous document into it. No storage formats, Worker routes, renderer or export policies changed.

## Asynchronous work

- File import tracks request order, navigation and the starting workspace separately. An intervening edit can show cancellation feedback. Leaving and returning invalidates the previous action.
- Share loading checks the pending workspace, location and effect lifetime on both success and failure.
- Publication and sharing recheck the initiating editor before reporting clipboard results or showing a fallback prompt. The browser may still finish an already requested clipboard write. An accepted publication can still complete on the server.
- A library transaction can outlive an edit. Pass its submitted document and the latest document to FC2.1's finishLibrarySave. This allows a matching update to advance its revision while keeping later edits dirty.

## Verification

Workspace unit tests exercise no-op commits, isolated share writes and recovery after storage failure. The new Chromium test holds a clipboard promise, creates a replacement document and rejects the old promise. A fallback prompt would expose the previous document's URL.

FC2.3 can measure rendering independently of controller operations. Keep preview scheduling and export extraction in their respective phases.

### Local results

Dependency installation, TypeScript, 40 unit tests and the production build passed. Entry gzip measured 171.50 KiB (+0.33 KiB from FC2.1, budget 220 KiB). All 55 Chromium cases passed in a complete standalone run. In the first run overlapping the build, one library refresh click timed out during a navigation. The same case passed in 7.1 seconds on rerun. No original test assertions or timeouts changed.
