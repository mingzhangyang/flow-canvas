# FlowCanvas Next-Stage Development Plan

> Note: this historical planning snapshot is superseded by `docs/implementation-plan.md`, which tracks execution status.

## Context
This document consolidates the MVP evaluation into an execution plan for Stage 2 development.

- Date: April 22, 2026
- Product: FlowCanvas (Mermaid live editor and previewer)
- Current baseline:
  - Core editing + preview loop works
  - Build passes
  - Type-check does not pass
  - Test coverage and CI gates are missing

## Objectives
1. Stabilize quality gates and reduce scaffold drift.
2. Complete core user workflows beyond demo-level functionality.
3. Improve performance, accessibility, and reliability for beta release.

## Delivery Stages

### Stage 2A: Foundation Stabilization (Week 1)
Goal: Make the codebase reliable for iterative product work.

- Fix TypeScript errors and enforce clean `npm run lint`.
- Remove stale scaffold dependencies/config that are not used by product features.
- Refresh README and environment guidance to match the actual app.
- Add CI for install + type-check + production build.

Exit criteria:
- `npm run lint` passes locally and in CI.
- `npm run build` passes locally and in CI.
- No placeholder or stale setup instructions block onboarding.

### Stage 2B: Core Product Completion (Weeks 2-3)
Goal: Turn MVP into an end-to-end usable tool.

- Implement real Config tab controls (Mermaid theme/render options).
- Add file lifecycle operations: new/open/save `.mmd`.
- Add autosave and restore using local storage.
- Add shareable URL state and copy-link flow.
- Add SVG and PNG export options.

Exit criteria:
- User can author, save, restore, share, and export diagrams without data loss.

### Stage 2C: Performance and Accessibility (Weeks 4-5)
Goal: Improve startup speed and usability across device/input modes.

- Lazy-load heavy rendering paths where possible.
- Add keyboard shortcuts and accessible labels for icon-only controls.
- Persist theme and align default with system preference.
- Reduce initial bundle warnings and monitor critical path size.

Exit criteria:
- Initial loading feels responsive on average laptop/mobile devices.
- Core interactions are keyboard reachable and screen-reader friendly.

### Stage 2D: Beta Hardening (Week 6)
Goal: Prepare for external users with confidence.

- Add unit, integration, and end-to-end tests for key workflows.
- Add lightweight telemetry/error tracking.
- Run beta bug-bash and fix P0/P1 issues.

Exit criteria:
- Release checklist passes with no critical defects open.

## Work Breakdown for Immediate Kickoff
This section is the active plan for today (Stage 2A start).

1. Fix TS compile failure in `MermaidViewer`.
2. Remove unused imports and stale env injection from Vite config.
3. Prune unused dependencies from `package.json` and lockfile.
4. Update README + `.env.example` for current runtime assumptions.
5. Add GitHub Actions CI workflow (`lint` + `build`).
6. Re-run `npm run lint` and `npm run build` locally.

## Risks and Mitigations
- Risk: Cleanup breaks future AI/server experiments.
  - Mitigation: Keep cleanup limited to currently unused references and document any re-add path.
- Risk: Bundle size remains large after stabilization.
  - Mitigation: Schedule explicit code-splitting tasks in Stage 2C.

## Definition of Done (Next Checkpoint)
Stage 2A kickoff is complete when:

- Plan document exists and is committed.
- Type-check and build pass after cleanup.
- CI is active for every PR/push.
- Project docs reflect actual setup and scripts.
