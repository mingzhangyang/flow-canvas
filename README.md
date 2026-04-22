# FlowCanvas

FlowCanvas is a lightweight Mermaid editor with real-time preview.

## Features

- Live Mermaid syntax editing
- Instant rendered preview with syntax error feedback
- Zoom, pan, and reset controls
- SVG export
- New/Open/Save Mermaid text files (`.mmd`, `.mermaid`, `.txt`)
- Autosave and restore from local storage
- Share diagram state through URL link copy
- Responsive editor/preview layout for desktop and mobile
- Built-in example diagrams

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
- `npm run preview`: preview built output
- `npm run test:e2e`: Playwright end-to-end tests
- `npm run clean`: remove `dist/`

## Development Plan

The consolidated next-stage roadmap is tracked in:

- `docs/next-stage-development-plan.md`
