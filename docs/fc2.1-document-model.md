# FC2.1 — Document model and state transitions

Based on main `700dcd4` (FC1.5, PR #5).

## Ownership

- `src/domain/document.ts` owns the recoverable DocumentSnapshot and immutable DiagramDocument transitions. New files, examples and opened files retain the editor's effective settings. Library and gallery loads supply their own settings. Only library loads establish a record link.
- `src/utils/persistence.ts` selects the local or tab-scoped workspace, decodes stored data and restores the document. Workspace fields track share path, pending loads, errors and volatile edits. App installs the whole workspace synchronously in its ref before updating React state. It still coordinates navigation, confirmation, time, file operations and asynchronous I/O.
- View state stays in React. Panels, mobile mode, viewport transforms, editor selection and application dark mode have no document version. The Mermaid theme affects rendered content.

## Identity and saves

Opening or restoring creates a fresh symbol even for the same record. Within that lineage, contentVersion starts at zero and increases once per changed source or effective normalized settings update. Equivalent updates return the same object. Metadata transitions preserve both render inputs, so the existing preview dependencies remain sufficient.

Save and Save As record the requested download time and filename. They clear text dirtiness, leaving isDirty equal to configDirty. Browser autosave only backs up the workspace. Only a committed library write of the current snapshot clears both flags and adopts the returned record, including on Save Copy.

The submitted immutable object captures both content and metadata. After later edits or downloads, a successful update may advance only localDiagramRevision when lineage, ID and expected revision still match. Late copy and insert results cannot attach themselves to changed documents. A matching conflict or deletion detaches the record and marks settings dirty. IndexedDB still compares revisions inside write transactions and resolves on completion. File timestamps never authorize updates.

## Compatibility and security

The v2 writer explicitly selects stored fields. Neither runtime field survives reload. Empty source remains valid. Missing settings dirtiness falls back to legacy dirtiness. A missing revision stays unknown and the next update fails closed. Legacy v1 code and configuration remain fallback inputs. No IndexedDB or D1 migration is required.

`?state=`, `?code=` and `/d/:id` keep distinct session copies isolated from `flowcanvas.draft.v2`. Failed writes keep the in-memory document and surface a warning. Independent local tabs retain last-writer-wins draft behavior.

The DOM-free config module owns MermaidRenderConfig, the allowlist and strict normalization. The Worker public validation, serialized rendering, error recovery and SVG checks before preview and export remain in place.

## Verification and follow-up

The unit suite covers transitions and legacy recovery. Chromium exercises real IndexedDB aborts, concurrent tabs, stale loads, share isolation, render recovery and downloads.

FC2.2 should move effect orchestration and navigation guards behind explicit controller interfaces while retaining synchronous snapshot capture. FC2.3 can measure render latency and queue behavior using lineage and contentVersion. FC2.4 owns export extraction. FC2.5 should compare end-to-end behavior and performance against these baselines.

### Local acceptance

- Dependency installation, TypeScript and whitespace checks passed.
- All 37 unit tests passed, including 24 existing and 13 new cases.
- All 54 Chromium tests discovered on the merged baseline passed in a complete run. An earlier Delete click timed out once. Three isolated repeats passed before the full rerun. No assertion or timeout changes were made.
- Production entry gzip measured 171.17 KiB against the supplied 170.91 KiB reference and the 220 KiB budget. No dedicated latency benchmark was added in this phase.
