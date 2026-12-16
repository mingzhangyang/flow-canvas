# FC1.5 — Persistence and navigation

## Saving

- Save and Save As download the source text. The timestamp records a download request. Browsers cannot confirm a completed disk write.
- A settings edit sets both `configDirty` and `isDirty`. A text download leaves those flags set and explains how to save the settings. A successful local library save of the current snapshot clears both. Loss of the linked full library snapshot (deletion or revision conflict) conservatively marks both flags dirty again. A confirmed replacement starts a new baseline.
- The optional field on the stored v2 record requires no database migration. An older dirty draft cannot identify which fields changed, so it retains an unsaved warning after export until a full save or confirmed replacement.
- Every IndexedDB operation waits for transaction completion. Updates and deletes compare the expected revision inside the write transaction. Refresh the local list before retrying a stale deletion.
- Browser autosave remains last-writer-wins across independent local editor tabs. Library revision checks protect the IndexedDB record.

## Navigation and search

Each new list request supersedes earlier reads in that panel. Public pagination uses the submitted search, even if the input has since changed. Local refreshes after writes reuse the current search. Leaving the panel invalidates pending selections.

A file read or publication belongs to the workspace and navigation that started it. Leaving and returning invalidates pending UI actions. A superseded or cross-route import cannot overwrite status; a still-active import cancelled by a document edit retains its cancellation message. Publication closes its initiating menu before awaiting the response. A publication already sent to the Worker may still complete on the server.

## Verification

Run `node --import tsx --test tests/unit/*.test.ts`, `npm run lint`, `npm run build:check` and `npm run test:e2e`. The library tests abort a real IndexedDB transaction after request success and exercise concurrent tabs. Navigation tests hold responses until newer actions complete. They use mocked API responses and require no production bindings.
