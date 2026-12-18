# Task Tracker — InkBoard Studio

> **Policy**: Tasks may only be checked `[x]` after implementation AND real verification (tests/browser check).

---

## Pre-Implementation & Planning (Completed for Review)
- [x] Inspect workspace files, Windows OS, Node/npm, Python, and Git environment
- [x] Extract complete master specification from `docs/Codex_Notebook_Eraser_Master_Prompt.docx` into `PRODUCT_SPEC.md`
- [x] Inspect `docs/image.png` (project memory structure reference; noted `docs/reference.jpg` is not yet present)
- [x] Create permanent project documentation (`AGENTS.md`, `PRODUCT_SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `TASKS.md`, `CHANGELOG.md`, `README.md`, `TESTING.md`)
- [x] Configure persistent Antigravity workspace rules (`.agents/rules/project-standards.md` + `AGENTS.md`)
- [x] Audit planned open-source dependencies & licenses (`docs/DEPENDENCIES_AND_LICENSES.md`)
- [x] **User approved** sequential execution across roadmap phases with quality gates

---

## Phase 0 — Foundation & Project Setup
- [x] Initialize Git repository (`git init`) and configure `.gitignore`
- [x] Install approved Phase 0 + V0.1 dependencies (`react`, `react-dom`, `typescript`, `vite`, `tailwindcss` v3.4 + `postcss`/`autoprefixer`, `@rollup/wasm-node` override per ADR-007, `konva`, `react-konva`, `perfect-freehand`, `zustand`, `dexie`, `zod`, `lucide-react`, `eslint`, `prettier`, `vitest`, `@testing-library/react`, `fake-indexeddb`, `@playwright/test` + Chromium)
- [x] Scaffold modular directory layout (`src/app`, `src/core/*`, `src/features/*`, `src/storage/*`, `src/ui`, `src/export`, `src/workers`, `src/tests`, `e2e`, `public/templates`)
- [x] Configure strict TypeScript (`tsconfig.json`), ESLint, Prettier, Tailwind CSS, Vitest, and Playwright
- [x] Implement design token system (Charcoal Dark default theme with amber/lime ink presets + blue-accent toolbar; Clean Light theme; `prefers-reduced-motion` support)
- [x] Implement canonical core data models (`src/core/model/`) and Zod validation schemas (`schemaVersion: 1`)
- [x] Implement basic routed shell (Dashboard & Editor routes with theme switcher and honest empty states)
- [x] Add GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Run Phase 0 gate (`lint`, `typecheck`, `test`, `build`, `test:e2e`), log in `docs/TEST_REPORT.md`, and create Git checkpoint

---

## V0.1 — Drawing MVP
- [x] Implement world/screen coordinate transforms, pan/zoom-to-cursor, DPR clamping, and viewport controller (`src/core/geometry/` + `src/features/canvas/`)
- [x] Implement Pointer Events pipeline (`setPointerCapture`, `getCoalescedEvents`, `requestAnimationFrame` transient layer, mouse pressure fallback, two-finger pan/zoom, best-effort palm rejection + finger-drawing toggle, `pointercancel` safety)
- [x] Implement deterministic `perfect-freehand` ink presets: Ballpoint, Fountain-style, Pencil-style, Marker, Highlighter (color, width, opacity, smoothing, pressure response, straight-line constraint, stroke previews)
- [x] Implement color palette (charcoal/amber/lime defaults, custom color picker, recent colors, favorites) and thickness/opacity controls
- [x] Implement whole-stroke eraser AND partial stroke eraser (geometric stroke splitting preserving styling)
- [x] Implement selection tool (select, move, scale, rotate, duplicate, recolor, lock/unlock, delete)
- [x] Implement command transaction engine & bounded undo/redo stack (1 stroke or 1 drag = 1 undo action) + keyboard shortcuts
- [x] Implement Dexie/IndexedDB local storage (`src/storage/local/`), debounced autosave with `saving`/`saved`/`error` states, safe-boundary flushes, camera-state separation, and persistent storage request/notice
- [x] Write unit tests (transforms, strokes, partial erase, commands, serialization), integration tests (Dexie save/reload), and Playwright E2E tests (mouse + simulated touch draw, erase, undo, zoom, reload persistence)
- [x] Verify in Chromium (Playwright E2E + visual screenshot check), record real results in `docs/TEST_REPORT.md`, update docs, and create Git checkpoint

---

## Upcoming Versions (Tracked in Detail Upon Approval)
- [x] **V0.2 — Notebook & PDF Annotation** (Dashboard CRUD, workspaces/folders/notebooks/pages, templates, thumbnails, lasso, text/images, PDF.js import & `pdf-lib` export, PNG/SVG/PDF export, teaching/presentation mode) — Verified via 19 unit/integration tests + 3 E2E Chromium tests + screenshot review!
- [x] **V0.3 — Engineering Canvas** (Vector shapes, port-attached connectors, grouping/nesting, layers, snapping/alignment/guides, frames, minimap, engineering icon library, sanitized SVG import, ELK auto-layout worker, 14 manual templates) — Verified via 23 unit/integration tests + 4 E2E Chromium tests + screenshot review!
- [x] **V0.4 — Code Diagrams & Technical Docs** (Lazy CodeMirror + safe Mermaid editor/renderer, Tiptap Markdown workspace, split view, live stable-ID diagram embeds, 8 engineering doc templates, portable Markdown+zip & native bundle export) — Verified via 27 unit/integration tests + 5 E2E Chromium tests + screenshot review!
- [x] **V0.5 — Offline Release** (PWA service worker caching, full workspace backup/restore `.zip`, schema migrations, version history snapshots, safe asset GC, performance optimization & real hardware benchmarks, accessibility & security regression audit) — Verified via 32 unit/integration tests + 8/8 E2E Chromium tests + offline PWA & fresh-browser restore verification!
- [x] **V0.5.2 — Local-First Completion & UX Polish** (Live rendered page thumbnails, Continuous vertical/horizontal + Single-Page toggle, custom page dimensions, `/` slash command menu in Docs, cross-file `#file/` links & Backlinks panel, user-saved Style Presets & Reusable Components, dedicated ELK Web Worker, Word-style single-line text bar with bundled offline Excalifont/Virgil fonts, right-click Radial Tool Meter, figure + line/arrow rotation, editable pastel sticky notes, 2× high-DPI PDF/PNG export parity, typed-PDF click-to-edit) — Verified via 40/40 Vitest tests + production PWA build (78 precached assets) + 8/8 Playwright Chromium E2E tests!
- [x] **V0.5.3 — Personal Tablet/Phone PWA, GitHub Pages Auto-Deploy & S-Pen Side Button** (PNG PWA icons, responsive mobile/tablet drawers, GitHub Pages HTTPS auto-deploy workflow, automatic SW update reload, Samsung S-Pen side button → Radial Tool Meter) — Verified via `e2e/mobile-tablet-pwa.spec.ts` + live GitHub Pages deployment!
- [x] **V0.6.0 — Offline 3D Film Storyboard Stage (Phases 1, 2 & 3)** (Lazy Three.js WebGL stage, poseable Men/Women with swappable Casual/Dress/Suit/Jacket outfits + live color editing + 7 poses + 11 joint sliders, 21 categorized film props/set walls/cinema gear, 3 starter film sets, offline `.glb`/`.gltf` import in IndexedDB, cinema lens `24–135mm` & `16:9 / 2.39:1 / 4:3 / 9:16` viewfinder masks, 4 lighting moods, `Capture Shot → Canvas` PNG workflow, `.zip` backup/restore + asset GC protection) — Verified via 44/44 Vitest tests + production PWA build (85 precached assets) + Playwright Chromium E2E (`stage3d-storyboard`, `phase0-smoke`, `mobile-tablet-pwa`)!
- [ ] **V1.0 — Cloud Release** *(STOPPED AT CREDENTIAL / CLOUD BOUNDARY: requires external Supabase project URL, anon key, and explicit cloud hosting approval before provisioning)*
- [ ] **V1.1+ — Advanced Options** *(Pending V1.0 cloud baseline & per-feature ADR approval)*
