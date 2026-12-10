# Changelog — InkBoard Studio

All notable changes to this project will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), aligned with the versioned roadmap in [`ROADMAP.md`](ROADMAP.md).

## [0.2.0] — V0.2: Notebook, Multi-Page PDF Annotation & Export (2026-12-10)

### Added
- **Dashboard & Organization** (`src/features/notebooks/Dashboard.tsx`, `src/storage/local/workspaceRepository.ts`): Workspaces, folders, breadcrumbs, All/Recent/Pinned/Archived/Trash views, search across titles/tags/typed content, tag editing, sorting, Grid/List views, template creation modal, destructive confirmations, and 3 starter demo files.
- **Notebook Pages & Templates** (`src/features/notebooks/PageSidebar.tsx`): Fixed-size A4/Letter/custom portrait & landscape pages, Blank/Ruled/Grid/Dotted/Cornell/Dark paper templates, drag-to-reorder page thumbnails, add/duplicate/delete/bookmark pages, and cross-page undo notifications.
- **Notebook Tools**: Freehand Lasso polygon selection (`src/core/geometry/lasso.ts`), copy/paste (`Ctrl+C`/`Ctrl+V`), inline-editable typed text boxes (`T`), SHA-256 content-addressed image uploads (`src/storage/local/assetRepository.ts`), and basic shapes (`R`/`O`).
- **Multi-Page PDF Import & Annotation** (`src/features/notebooks/pdfService.ts`): Local bundled PDF.js worker rendering PDF pages separately from editable vector annotations, preserving original PDF bytes in Dexie IndexedDB across reloads.
- **Export Pipeline** (`src/export/exportService.ts`): Export selection, current page, or all pages to PNG (2x solid/transparent), vector SVG, and Annotated PDF via `pdf-lib` (preserving original PDF pages + overlaying editable ink/text/shapes).
- **Teaching / Presentation Mode**: Distraction-free full-canvas mode with fading Laser Pointer trail, Spotlight mask, and optional browser screen recording (`getDisplayMedia` + `MediaRecorder`).

## [0.1.0] — V0.1: Drawing MVP (2026-12-10)

### Added
- **Viewport & Geometry Core** (`src/core/geometry/viewport.ts`, `strokeEngine.ts`, `partialErase.ts`): World/screen inverse transforms, zoom-to-cursor, fit viewport, DPR clamping, 5 deterministic `perfect-freehand` ink presets (Ballpoint, Fountain, Pencil, Marker, Highlighter), straight-line constraint, and geometric partial stroke splitting preserving styling.
- **Command History** (`src/core/history/CommandHistory.ts`): Bounded command transactions (`Add`, `Remove`, `Replace`) where one stroke, drag, or erase equals one undo/redo action, with cross-page target tracking.
- **Konva 3-Layer Canvas Engine** (`src/features/canvas/InkCanvas.tsx`): Separated grid, committed vector ink, and `requestAnimationFrame` live transient preview layer; Pointer Events with `setPointerCapture`, `getCoalescedEvents`, mouse velocity pressure fallback, two-finger pinch-zoom/pan, best-effort palm rejection + explicit Touch Draw/Pan toggle, and cancellation safety.
- **Goodnotes-Inspired Editor UI** (`src/features/canvas/EditorWorkspace.tsx`): Blue-accent top bar with inline title, save status pill, undo/redo, primary tools; floating charcoal ink pill with 5 presets, thickness dots, Amber/Lime/Warm Cream/Sky/Coral/White swatches, custom picker, favorites, recent colors, live SVG stroke preview, opacity/smoothing sliders; partial/whole eraser pill; selection transform/recolor/duplicate/lock/delete bar; keyboard shortcut help modal.
- **Local Dexie Persistence** (`src/storage/local/fileRepository.ts`): Atomic IndexedDB element persistence, separate camera state persistence, debounced `AutosaveCoordinator` with safe-boundary flushes (`visibilitychange`, `pagehide`), and persistent storage request status.
- **Tests**: 14 unit & integration tests (Vitest) + Playwright Chromium E2E test (`e2e/v01-drawing-mvp.spec.ts`) covering mouse & touch drawing, partial erase split, undo/redo, zoom, and reload persistence.

## [0.0.1] — Phase 0: Foundation & Project Setup (2026-12-10)

### Added
- Extracted complete 11-section master specification from `docs/Codex_Notebook_Eraser_Master_Prompt.docx` into `PRODUCT_SPEC.md` and archived visual references in `docs/reference-notebook.jpg` and `docs/reference-diagram-toolbar.png`.
- Established permanent project documentation (`AGENTS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `TASKS.md`, `TESTING.md`, `README.md`, `docs/DEPENDENCIES_AND_LICENSES.md`, `docs/TEST_REPORT.md`) and persistent Antigravity workspace rules (`.agents/rules/project-standards.md`).
- Scaffolded strict TypeScript + React 19 + Vite 6 + Tailwind CSS 3.4 + Dexie + Zod + Vitest + Playwright toolchain with GitHub Actions CI (`.github/workflows/ci.yml`).
- Added ADR-007 using official `@rollup/wasm-node` and pure-JS Tailwind v3.4 for clean compatibility with Windows Smart App Control.
- Implemented canonical domain data models (`src/core/model/`), Zod schemas, URL scheme validation, Dexie IndexedDB v1 schema (`src/storage/local/db.ts`), local-only sync port (`src/storage/sync/types.ts`), and Charcoal Dark / Clean Light design tokens (`src/styles/tokens.css`).
- Verified Phase 0 gate: `lint`, `typecheck`, `test` (5/5), `build`, and `test:e2e` (Playwright Chromium) passing.
