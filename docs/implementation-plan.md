# FlowCanvas Implementation Plan (Execution Tracker)

Date: April 22, 2026

This document converts the review findings into an executable plan and tracks what has already been implemented.

## Stage 1 - Reliability and Data Safety

- [x] Prevent shared URL loads from overwriting local autosave on initial render.
- [x] Move sharing to versioned URL state payload (`?state=`) and include Mermaid render config.
- [x] Add unsaved-change prompts for `New`, `Open`, and example selection.
- [x] Keep initial-load persistence behavior explicit to avoid silent data loss.

## Stage 2 - Core UX and Accessibility

- [x] Persist UI theme and initialize from system preference when no saved preference exists.
- [x] Add explicit accessibility labels for icon-only controls in preview toolbar.
- [x] Add `aria-pressed` state for mobile editor/preview toggle buttons.
- [x] Improve syntax error readability by removing truncation and allowing scroll.
- [x] Surface export status/failure messages to users instead of console-only failure logging.

## Stage 3 - Testing and CI

- [x] Update E2E tests to align with current menu-based interactions.
- [x] Add E2E coverage for the "share link should not overwrite autosave" regression.
- [x] Run E2E in CI by installing Playwright Chromium dependencies.

## Stage 4 - Remaining Backlog

- [x] Implement true file identity tracking (`filename`, `dirty`, `last saved`) with "Save As".
- [x] Add keyboard shortcuts (`Cmd/Ctrl+S`, `Cmd/Ctrl+O`, `Cmd/Ctrl+N`, `Cmd/Ctrl+Shift+C`).
- [x] Improve mobile menu focus management with a full focus trap.
- [x] Lazy-load Mermaid rendering path and enforce bundle-size budget checks.
- [x] Expand E2E coverage for export flows and mobile-specific interactions.

## Stage FC1 - Reliability and security

- [x] FC1.1 — Recover from Mermaid render failures.
- [x] FC1.2 — [Protect local drafts and shared copies](fc1.2-draft-recovery.md).
- [x] FC1.3 — [Require strict rendering and validate exports](fc1.3-render-security.md).
- [x] FC1.4 — [Harden public Worker routes and D1 access](fc1.4-worker-api-hardening.md).
- [x] FC1.5 — [Confirm local transactions, preserve unsaved settings and guard navigation and search](fc1.5-persistence-navigation.md).
- [ ] Before public rollout, check namespace isolation, review legacy rows, and measure D1 reads and throttling under representative traffic.

## Stage FC2 - Document state and rendering architecture

- [x] FC2.1 — [Unify the document model and state transitions](fc2.1-document-model.md).
- [x] FC2.2 — [Extract document actions and workspace orchestration from App](fc2.2-controllers.md).
- [x] FC2.3 — [Refine render scheduling](fc2.3-render-scheduler.md) and [establish performance baselines](render-performance-baseline.md).
- [x] FC2.4 — [Extract the export service and retain the SVG trust boundary](fc2.4-export-service.md).
- [x] FC2.5 — [Verify architecture, behavior and performance across workflows](fc2.5-verification.md).
  - [x] Follow-up — [Firefox/WebKit download tests and per-keystroke baseline for FC3.1](fc2.5-follow-up.md).
