# FC1.2 — Document data safety and draft recovery

Baseline: main `d9408086f6f83e9c072facf9dcca401330dcb7a5` (PR #1 merged).

## Persistence contract

- The local draft is a single versioned `flowcanvas.draft.v2` LocalStorage record containing source, Mermaid config, filename, local library identity, last saved timestamp, and dirty flag. An empty source is valid. V1 code/config keys are read only as fallback; they are not deleted or rewritten. A successful explicit mutation migrates to V2. Opening a document without editing does not write the local record; merely viewing a published share does not create a stored copy either.
- Permanent shares, versioned URL state and legacy code links are distinct tab-scoped working copies. SessionStorage keys include the canonical share URL. Once edited or explicitly saved, the copy survives reload in the same tab and can be revisited through the share URL. It is not a durable cross-tab/cross-session save. The persistent shared-copy notice explains this and offers Return to local draft. Export or save to the local library for durable retention.
- A pending or failed permanent share displays an empty external workspace, never the private draft. Retry is available. The pending response may apply only to its original workspace while its share URL is active; edits, replacement actions or workspace changes invalidate obsolete work. Asynchronous file reads and local library save completions also check document identity.
- A storage exception does not crash the editor or destroy the last committed record. Failed writes produce a persistent warning and a before-unload guard; explicit workspace switches warn before discarding in-memory-only work. A subsequent successful write clears the warning. Corrupt snapshots are retained on read, with a warning and legacy/default fallback.
- Navigation back to the editor from info/gallery retains the active workspace in the current page. Browser back/forward between editor share identities restores the corresponding snapshot, rather than blindly reusing the previous document.

## Tests

Run after installing dependencies:

```sh
node --import tsx --test tests/unit/draft-persistence.test.ts
npm run lint
npm run build:check
npm run test:e2e
```

Unit tests cover blank migration, atomic snapshot round trip, share isolation, write failure, blocked storage and corrupt data. Browser tests cover permanent/query/legacy share isolation, delayed responses, retries, reload recovery and file identity, library identity, storage errors and delayed file import.

## Scope limits

- FC1.3 owns Mermaid trust policy and external-content sanitization; this change isolates persistence, not rendering trust.
- FC1.5 owns full navigation/search concurrency, IndexedDB transaction durability, and `.mmd` versus config dirty-state semantics. LocalStorage is still last-writer-wins across independent local editor tabs; cross-tab conflict resolution is not introduced here.
- Shared working copies are tab-scoped by design; closing the tab can discard them. Browser storage eviction/private mode is not durable storage. Users are directed to save a file or a local library copy.
