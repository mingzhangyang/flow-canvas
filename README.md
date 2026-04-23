# FlowCanvas

FlowCanvas is a lightweight Mermaid editor with real-time preview.

## Features

- Live Mermaid syntax editing
- Instant rendered preview with syntax error feedback
- Zoom, pan, and reset controls
- SVG and PNG export
- New/Open/Save/Save As Mermaid text files (`.mmd`, `.mermaid`, `.txt`)
- Autosave and restore from local storage
- Share diagram state (code + render settings) through URL link copy
- Responsive editor/preview layout for desktop and mobile
- Built-in example diagrams
- Keyboard shortcuts (`Cmd/Ctrl+S`, `Cmd/Ctrl+Shift+S`, `Cmd/Ctrl+O`, `Cmd/Ctrl+N`, `Cmd/Ctrl+Shift+C`)

## Prerequisites

- Node.js 20+
- npm

## Local Development

1. Install dependencies:
   `npm ci`
2. Start the dev server:
   `npm run dev`
3. Open `http://localhost:3000`

No external API key is required for current MVP functionality.

## Scripts

- `npm run dev`: start Vite dev server on port 3000
- `npm run lint`: TypeScript type-check (`tsc --noEmit`)
- `npm run build`: production build
- `npm run build:check`: production build + entry bundle budget validation
- `npm run preview`: preview built output
- `npm run test:e2e`: Playwright end-to-end tests
- `npm run clean`: remove `dist/`

## End-to-End Testing Setup

Install Playwright Chromium once before running E2E locally:

`npx playwright install --with-deps chromium`

## Development Plan

Execution checklist and remaining backlog are tracked in:

- `docs/implementation-plan.md`
