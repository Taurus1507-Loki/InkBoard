# Changelog — InkBoard Studio

All notable changes to this project will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), aligned with the versioned roadmap in [`ROADMAP.md`](ROADMAP.md).

## [0.6.0] — Offline 3D Film Storyboard Stage (Phases 1, 2 & 3) (2026-12-18)

### Added
- **Dedicated Offline 3D Film Storyboard Workspace (`3D Stage`)** (`src/features/stage3d/Stage3DWorkspace.tsx`, `src/core/model/scene3d.ts`, `src/storage/local/scene3dRepository.ts`, ADR-008):
  - Lazy-loaded Three.js WebGL stage (separate code-split chunk precached in Workbox for 100% offline PC & Samsung tablet PWA use; zero AI, zero cloud).
  - Interactive Orbit / Pan / Pinch-Zoom camera controls, click-to-select raycasting, 3D `TransformControls` gizmo (`Move [W]`, `Rotate [E]`, `Scale [R]`), 50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), and debounced Dexie IndexedDB autosave + `.zip` backup/restore (`scenes3d.json`) + `.glb` asset GC protection.
- **Poseable 3D Men & Women + Live Wardrobe & Color Editor** (`src/features/stage3d/characterBuilder.ts`):
  - Articulated 3D **Man** and **Woman** figures grounded at floor level with swappable outfits (`Casual`, `Dress` with A-line skirt, `Suit` with tie, `Jacket`), 4 hair styles (`Short`, `Long`, `Bun`, `Bald`), facial gaze cues, and instant live color pickers + quick swatches for skin, hair, top, bottom, dress, jacket, and shoes.
  - 7 instant film blocking pose presets (`Idle`, `Walk`, `Sit`, `Run`, `Talk`, `Point`, `Action`) plus 11 fine-tune joint sliders (head, shoulders, elbows, torso, hips, knees) and height/scale controls.
- **21 Film Props, Set Walls & Cinema Gear + Starter Sets** (`src/features/stage3d/propBuilder.ts`):
  - 21 categorized recolorable 3D items across **Indoor** (Chair, Dining Table, Sofa, Desk, Bed, Doorway, Laptop, Coffee Cup, Briefcase), **Set Walls** (Wall, Window Wall, Floor Rug), **Outdoor** (Car, Street Lamp, Tree, Bench, Crate), and **Film Gear** (Cinema Camera on Tripod, Studio Key Light, Boom Mic, Clapperboard).
  - 3 one-click starter film sets: *Café Dialogue*, *Night Street Confrontation*, and *Studio Set & Gear*.
- **Cinema Viewfinder, Lighting Moods, `.GLB/.GLTF` Import & Capture Shot → 2D Canvas**:
  - 35mm cinema lens focal length selector (`24mm`, `35mm`, `50mm`, `85mm`, `135mm`), aspect ratio letterbox masks (`16:9`, `2.39:1`, `4:3`, `9:16`), Rule of Thirds overlay, 5 camera angle presets (`Wide`, `Medium`, `Close-Up`, `Over-Shoulder`, `Top-Down`), and 4 lighting presets (`Day`, `Golden Hour`, `Night`, `Studio`) with live sun elevation/azimuth, intensity, and background color controls.
  - Offline `.glb`/`.gltf` custom 3D model import stored in IndexedDB (`db.assets`, up to 25 MB, auto-normalized and grounded) with optional tinting.
  - **`Capture Shot → Canvas`**: hides grid & gizmos, crops to the active cinema aspect ratio, and inserts a crisp PNG storyboard frame directly onto the active 2D InkBoard page for S-Pen sketching and callout annotations.

## [0.5.3] — Mobile/Tablet Personal PWA, GitHub Pages Auto-Deploy & Samsung S-Pen Side Button (2026-12-11)

### Added & Improved
- **Mobile & Tablet Personal PWA** (`vite.config.ts`, `index.html`, `public/icons/*`, `.github/workflows/deploy-pages.yml`): PNG app icons, `100dvh` safe-area layout, responsive slide-over drawers on `< 768px`, one-tap Install App prompt, subpath-safe GitHub Pages HTTPS auto-deploy, and automatic service worker reload on new deployments (`src/main.tsx`).
- **Samsung S-Pen Side Button → Radial Tool Meter** (`src/features/canvas/InkCanvas.tsx`, `radialMenuConfig.ts`): Mapped Android S-Pen side button (`button: 5`/`2`, `buttons & 32`/`2`), early `pointermove` promotion, hover-hold, `contextmenu` tap-to-pick fallback, and `lostpointercapture` guard.

## [0.5.2] — Local-First Feature Completion & UX Polish (2026-12-11)

### Added
- **Live Mini Page Thumbnails & Continuous/Single View Toggle** (`src/features/notebooks/PageThumbnailPreview.tsx`, `PageSidebar.tsx`, `src/core/geometry/pageLayout.ts`): Real debounced `<canvas>` miniature previews of handwriting, shapes, text, templates, and PDF pages in the left sidebar; continuous multi-page main canvas layout (vertical in Portrait mode, horizontal in Landscape mode) with a **Continuous / Single Page** toggle and custom page `Width × Height` + Slide/Wide/Square/Infinite presets.
- **Quick `/` Slash Command Menu in Technical Docs** (`src/features/documents/DocumentWorkspace.tsx`): Typing `/` anywhere in a Markdown document opens a keyboard-navigable menu (`↑`/`↓`/`Enter`/`Esc`) to insert Headings 1–3, Lists, Checklists, Tables, Code Blocks, Blockquotes, Dividers, Mermaid Diagrams, or Internal Note Links.
- **Cross-File Internal Note Links & Backlinks** (`src/storage/local/documentRepository.ts`, `DocumentWorkspace.tsx`, `EditorWorkspace.tsx`): Insert clickable `#file/<id>` and `#page/<id>` links across notebooks/docs with one-click navigation and a live **Backlinks** panel showing every note linking to the current document.
- **User-Saved Style Presets & Reusable Components** (`src/features/canvas/customLibrary.ts`, `RightInspector.tsx`, `canvasStore.ts`): Save any element's border/fill/dash/radius/shadow as a custom style preset and save any selected shape/group as a normalized reusable component to stamp onto any page in one click.
- **Dedicated ELK Background Web Worker** (`src/workers/elk.worker.ts`, `src/workers/elkLayout.ts`): Offloads deterministic ELK auto-layout onto a module Web Worker in browsers (zero UI stutter) with stale-request cancellation and graceful in-process fallback for non-Worker test environments.
- **Rich Canvas UX & Export Parity**: Single-line Word-style text formatting bar with bundled offline SIL OFL webfonts (`Excalifont` default + `Virgil` + 14 fonts), free-flow borderless text editing, adaptive Black/White contrast, right-click Radial Tool Meter (with Shapes & Colors sub-arcs + Pan + auto-select Delete/Undo), figure & line/arrow rotation handles, direct sticky-note inline editing with pastel paper colors, dark dotted/lined/grid templates, persistent per-tool settings, pan-only desk margin outside fixed pages, 2× high-DPI pixel-identical PNG/PDF exports, and deterministic typed-PDF click-to-edit overlays.

## [0.5.1] — UX Polish from Live Testing (2026-12-10)

### Fixed & Improved
- **Text Tool (`T`)**: Fixed pointer-capture focus interruption so clicking with `T` reliably focuses the inline text editor, isolates typing from canvas shortcuts, commits on blur/`Ctrl+Enter`, and cleans up empty cancelled text boxes.
- **Direct Corner & Edge Resize Handles**: Added live 8-point corner/edge drag resize handles (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) directly on selected shapes, text, frames, images, code diagrams, and strokes (with live connector tracking & undoable commit), removing the `-10%`/`+10%` buttons.
- **Ballpoint Default for Freehand Draw (`D`/`P`)**: Selecting Freehand Draw now defaults cleanly to the Ballpoint ink preset.
- **Deduplicated Top Toolbar**: Removed redundant Rectangle, Ellipse, and Text icons from the top blue bar (they live on the floating left Diagram Rail) and eliminated horizontal toolbar scroll overflow.
- **Square Lasso Selection**: Switched Lasso to a crisp dashed-square icon (`BoxSelect`) and rectangular box selection drag.

## [0.5.0] — V0.5: Offline PWA Release, Backups, Migrations & Benchmarks (2026-12-10)

### Added
- **Offline PWA Support** (`vite.config.ts`, `public/icon.svg`, `src/app/App.tsx`): Configured `vite-plugin-pwa` with Workbox precaching (73 assets including local PDF.js worker, ELK, and Mermaid chunks), standalone web app manifest, automatic cleanup of outdated caches, and live Online/Offline status indicator.
- **Full Workspace Backup & Clean Restore** (`src/storage/local/backupService.ts`, `src/features/notebooks/Dashboard.tsx`): Downloadable `.zip` full workspace backup including binary assets + manifest, atomic clean restore with strict security guards (path-traversal rejection, executable/script rejection, entry-count cap, zip-bomb uncompressed size cap, and Zod schema validation).
- **Schema Migrations & Asset Garbage Collection** (`src/storage/migrations/index.ts`, `src/storage/local/backupService.ts`): Legacy `schemaVersion: 0 -> 1` forward migrator, future schema version rejection, and retention-safe soft-delete + purge garbage collection for unreferenced binary assets.
- **Local Version History & Named Snapshots** (`src/storage/local/revisionRepository.ts`, `src/features/canvas/EditorWorkspace.tsx`): Save named snapshots, browse revision history, and restore any prior snapshot non-destructively as a new revision.
- **Optional Cloud Environment Template**: Added `.env.example` (zero cloud credentials or paid services enabled by default).
- **Full Regression & Real Hardware Benchmarks**: 32 unit/integration tests + 8/8 Playwright Chromium E2E tests covering offline reopen, fresh-browser zip restore, and 2,000-shape + 10,000-stroke-point stress benchmark.

## [0.4.0] — V0.4: Code Diagrams & Technical Documentation (2026-12-10)

### Added
- **Diagram-as-Code (Mermaid + Lazy CodeMirror 6)** (`src/features/diagrams/mermaidService.ts`, `CodeDiagramModal.tsx`): Deterministic Mermaid rendering (`securityLevel: 'strict'` + DOMPurify SVG sanitization), lazy-loaded CodeMirror 6 editor with line numbers, debounced live preview, manual render, theme switcher, error line-number extraction, strict retention of last valid SVG on parse error, copy/download source & SVG, 5 acceptance samples (Flowchart with decision, ERD with foreign keys, Sequence request/response, Class, State), and deterministic Flowchart-to-Freeform converter preserving original code.
- **Technical Documentation Workspace (Tiptap / ProseMirror)** (`src/features/documents/DocumentWorkspace.tsx`, `docTemplates.ts`, `markdownCodec.ts`, `src/storage/local/documentRepository.ts`): Rich Markdown editor with headings, bold/italic, safe URL-validated links, bullet/ordered/task lists, tables, blockquotes, syntax-highlighted code blocks (`lowlight`), heading outline, find/replace, word count, read-only/printable view, `.md`/`.txt`/`.mmd` import, documented Markdown subset with lossy conversion warnings, and all 8 engineering templates (Technical Design Doc, ADR, API Design, System Design Interview, Database Design, Incident Postmortem, Project Plan, Study Notes).
- **Combined File Split View & Live Stable-ID Embeds**: View switcher (`Canvas` | `Split` | `Doc`) with draggable split divider, persisted splitRatio/viewMode, movable Mermaid canvas blocks, and live stable-ID document embeds that automatically update on source edits and gracefully report missing references.
- **Portable Export** (`src/export/portableExport.ts`): Export Markdown + fenced Mermaid source + linked `./assets/*.svg` diagrams as a portable `.zip` bundle via JSZip.

## [0.3.0] — V0.3: Engineering Canvas (Eraser-Style Visual Diagramming) (2026-12-10)

### Added
- **Eraser-Style Vertical Left Rail** (`src/features/canvas/DiagramToolbarRail.tsx`): Floating dark rail with shortcut badges (`+ /`, `V`, `R`, `O`, `A`, `L`, `D`, `T`, `I`, `F`; zero AI controls), shape picker (rectangle, rounded-rect, ellipse, diamond, triangle, cylinder, cloud, sticky note, swimlane), searchable engineering icon library (13 generic symbols across Servers, Databases, Queues, Load Balancers, API Gateways, Caches, Clients, Containers, Networks, Kubernetes, Cloud Services), favorites, and DOMPurify-sanitized custom SVG import.
- **14 Editable Manual Starter Templates** (`src/features/canvas/diagramTemplates.ts`): System Architecture, C4 Context/Container, Microservices, Data Pipelines, Deployment Topology, Flowchart, ERD, Sequence Diagram, UML Class/State, BPMN Process, Network Topology, Mind Map, Wireframe, and Basic Roadmap.
- **Port-Attached Connectors & Layout Core** (`src/core/geometry/connectors.ts`, `spatialIndex.ts`, `alignment.ts`, `svgSanitizer.ts`): Live port resolution keeping straight/elbow/curved connectors attached during move/resize, `rbush` spatial indexing & viewport culling, alignment/distribution, smart snap guides, marquee selection, grouping/ungrouping, z-order, keyboard nudging, and Frame containers.
- **Deterministic ELK Auto-Layout** (`src/workers/elkLayout.ts`): Lazy-loaded `elkjs` layered layout with preview overlay, stale-request cancellation, and single-step command undo.
- **Right Properties & Outline Inspector + Minimap** (`src/features/canvas/RightInspector.tsx`, `Minimap.tsx`): Editable labels, style presets, dashed/shadow/fill/border controls, auto-hides during handwriting, searchable accessible object outline, frame jump navigation, and clickable minimap.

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
