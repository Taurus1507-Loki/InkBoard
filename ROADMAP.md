# Implementation Roadmap — InkBoard Studio

> Each version must be independently runnable, tested, and explicitly approved before advancing to the next version. No quality gates may be skipped.

---

## Phase 0 — Foundation & Project Setup
**Goal**: Establish complete project memory, architecture, dependency audit, strict TypeScript/Vite/React/Tailwind toolchain, testing harnesses, CI workflow, and clean shell routes/themes.

### Dependencies & Prerequisites
- Node.js 24.x (`npm` 11.x), Git initialized in workspace.
- Approved baseline packages (see [`docs/DEPENDENCIES_AND_LICENSES.md`](docs/DEPENDENCIES_AND_LICENSES.md)).

### Deliverables
- Complete documentation set: `AGENTS.md`, `PRODUCT_SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `TASKS.md`, `CHANGELOG.md`, `README.md`, `TESTING.md`, `.agents/rules/project-standards.md`, `docs/DEPENDENCIES_AND_LICENSES.md`, `docs/TEST_REPORT.md`.
- Git repository initialized with `.gitignore` and clean initial commit.
- Vite + React + TypeScript (`strict: true`) + Tailwind CSS scaffold matching the modular repository layout (`src/app`, `src/core`, `src/features`, `src/storage`, `src/ui`, `src/export`, `src/workers`, `src/tests`, `e2e`).
- Design tokens for Charcoal Dark (default: amber & lime presets, blue accent toolbar) and Clean Light themes, respecting `prefers-reduced-motion`.
- Configured ESLint, Prettier, TypeScript typecheck, Vitest (`jsdom` + `fake-indexeddb`), Playwright, and GitHub Actions CI workflow (`.github/workflows/ci.yml`).
- Canonical core data types and Zod validation schemas (`schemaVersion: 1`).
- Basic routed application shell (Dashboard route & Editor route with honest empty/loading states — no fake controls).

### Acceptance Gate (Phase 0)
- [ ] `npm install` succeeds cleanly on Windows with lockfile committed.
- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` all pass.
- [ ] Application renders locally with Charcoal Dark and Clean Light theme toggle verified in browser.
- [ ] Git checkpoint created and user approves advancing to V0.1.

---

## V0.1 — Drawing MVP
**Goal**: Deliver a responsive, editable vector ink engine with local IndexedDB autosave and reversible undo/redo.

### Dependencies
- Phase 0 gate passed.
- Packages: `konva`, `react-konva`, `perfect-freehand`, `zustand`, `dexie`, `zod`, `lucide-react`.

### Deliverables
- **Canvas Viewport**: World-to-screen / screen-to-world inverse transforms, pan (spacebar/hand tool/two-finger), zoom (wheel-to-cursor, pinch, zoom controls, fit), device-pixel-ratio clamping.
- **Pointer Engine**: Pointer Events (`setPointerCapture`, `getCoalescedEvents`), `requestAnimationFrame` live preview layer separated from committed scene, mouse pressure fallback, pen/touch distinction, best-effort palm rejection with explicit finger-drawing toggle, safe handling of `pointercancel` / lost capture.
- **Ink Engine**: Deterministic `perfect-freehand` presets — Ballpoint, Fountain-style, Pencil-style, Marker, Highlighter — with configurable color, width, opacity, smoothing, pressure response, optional straight-line constraint (`Shift`), stroke preview, default charcoal/amber/lime/custom palette, recent colors, and favorites.
- **Erasers**: Whole-stroke eraser AND partial stroke eraser (geometric splitting preserving original stroke styling).
- **Selection & Manipulation**: Click/tap selection, move, scale, rotate, duplicate, recolor, lock/unlock, delete.
- **Command History**: Command transactions with inverse patches (1 stroke or 1 drag = 1 undo action), bounded history, undo/redo UI + `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`.
- **Local Persistence**: Dexie/IndexedDB schema v1 storing files, pages, elements, settings, and camera state separately; debounced autosave with `saving` / `saved` / `error` status indicator; flush on safe boundaries (visibilitychange, route switch, command commit thresholds); storage persistence request + honest status notice.

### Acceptance Gate (V0.1)
- [ ] Unit tests pass for viewport transforms, stroke geometry, partial stroke splitting, command undo/redo, and serialization.
- [ ] Integration tests pass for Dexie IndexedDB save & reload recovery.
- [ ] E2E & browser tests verify: draw with mouse & simulated touch, partial/whole erase, undo/redo, zoom/pan, reload browser, and confirm zero ink loss.
- [ ] All quality commands (`lint`, `typecheck`, `test`, `build`, `test:e2e`) pass and recorded in `docs/TEST_REPORT.md`.
- [ ] Git checkpoint created and user approves advancing to V0.2.

---

## V0.2 — Notebook & PDF Annotation
**Goal**: Turn the drawing engine into a full multi-page digital notebook with organization dashboard, paper templates, PDF annotation, export, and teaching mode.

### Dependencies
- V0.1 gate passed.
- Packages: `pdfjs-dist`, `pdf-lib`, `jszip` (for exports if needed).

### Deliverables
- **Dashboard & Organization**: Workspaces, folders, notebooks, files — create, rename, duplicate, archive, restore, soft-delete trash with confirmation; recent files, pinned items, tags, sorting, breadcrumbs, grid/list views, search by title & typed content; starter demo files.
- **Notebook Page Engine**: Fixed-size pages (A4, Letter, custom; portrait/landscape), continuous vertical scroll & page-by-page modes; paper templates (blank, ruled, grid, dotted, Cornell, dark paper); add, duplicate, insert, drag-to-reorder, delete pages; thumbnails panel, bookmarks, page titles, numbering, per-page backgrounds; documented undo policy across page changes.
- **Notebook Tools**: Lasso selection, copy/paste, typed text boxes, image placement (stored as deduplicated `Asset` blobs), basic shapes on notebook pages.
- **PDF Import & Annotation**: Import PDFs via PDF.js; render PDF pages separately from editable annotation layers; retain original PDF bytes; page navigation; export annotated PDF via `pdf-lib` (preserving original pages + overlay annotations).
- **Export Pipeline (Phase 1)**: Export selection, current page, or all pages to PNG, SVG (vector ink where feasible), and PDF with solid/transparent background, theme, and resolution controls.
- **Teaching / Presentation Mode**: Full-screen canvas, collapsible chrome, temporary laser pointer trail, spotlight/zoom focus, optional browser screen recording (explicit user permission + honest browser support messaging).

### Acceptance Gate (V0.2)
- [ ] Multi-page PDF import, ink + text annotation across pages, browser reload, and full restoration of editable annotations verified by integration & E2E tests.
- [ ] Exported annotated PDF opens cleanly with preserved base pages and annotations.
- [ ] Dashboard CRUD, trash/restore, page reorder, and starter files verified.
- [ ] Full quality gate (`lint`, `typecheck`, `test`, `build`, `test:e2e`) passed and user approves advancing to V0.3.

---

## V0.3 — Engineering Canvas (Eraser-Style Visual Diagramming)
**Goal**: Deliver an infinite technical whiteboard with full vector diagramming, attached connectors, engineering icon libraries, deterministic auto-layout, and starter architecture templates.

### Dependencies
- V0.2 gate passed.
- Packages: `elkjs`, `dompurify` (for SVG sanitization), `rbush` (or custom R-tree spatial index).

### Deliverables
- **Vector Shapes**: Rectangle, rounded rectangle, ellipse, diamond, triangle, cylinder, cloud, line, arrow, sticky note, multiline text, image, frame, swimlane, group.
- **Styling Inspector**: Fill, stroke/border, dashed styles, corner radius, opacity, shadows, typography, alignment, distribution, z-order, lock/unlock (auto-hides during handwriting).
- **Port-Attached Connectors**: Straight, elbow, and curved connectors with arrowheads, labels, configurable routing, and automatic re-attachment on node move/resize.
- **Canvas Ergonomics**: Multi-select, marquee, grouping/nesting, snap-to-grid & smart alignment guides, keyboard nudging, spatial index hit-testing, viewport culling, minimap, frame navigation, label search, ordered-frame presentation mode.
- **Deterministic Auto-Layout**: ELK (`elkjs`) running in a Web Worker (with stale-request cancellation), preview before applying, and full undo support without overwriting manual layouts unexpectedly.
- **Engineering Icons & Templates**: Searchable icon library (servers, databases, queues, load balancers, API gateways, caches, clients, containers, networks, Kubernetes, generic cloud symbols with proper attribution), sanitized custom SVG import, favorites, reusable components, saved style presets; 14 editable manual templates (system architecture, C4 context/container, microservices, data pipelines, deployment topology, flowchart, ERD, sequence, UML class/state, BPMN, network topology, mind map, wireframe, roadmap).

### Acceptance Gate (V0.3)
- [ ] E2E & unit tests verify creating a multi-node architecture diagram with port connectors, moving/resizing connected nodes while keeping connectors attached, grouping, undo/redo, ELK auto-layout + undo, and exporting to PNG/SVG/PDF.
- [ ] Custom SVG import strips scripts/event handlers (security test).
- [ ] Full quality gate passed and user approves advancing to V0.4.

---

## V0.4 — Code Diagrams & Technical Documentation
**Goal**: Integrate deterministic Mermaid diagram-as-code blocks and a rich Tiptap Markdown documentation workspace with live stable-ID diagram embeds and portable export.

### Dependencies
- V0.3 gate passed.
- Packages: `mermaid`, `@codemirror/view`, `@codemirror/state`, `@codemirror/commands`, `@codemirror/language`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-code-block-lowlight`, `lowlight`, `dompurify`.

### Deliverables
- **Diagram-as-Code (Mermaid)**: Lazy-loaded CodeMirror editor with syntax highlighting, debounced live preview, manual render button, validation with error line numbers, safe Mermaid config (`securityLevel: 'strict'`) + DOMPurify SVG sanitization, last-valid-preview retention on parse error, theme selection, copy/download source, copy SVG, sample gallery (flowchart with decision, ERD with foreign keys, sequence diagram with request/response, class/state).
- **Source of Truth**: Canonical storage of source, format, renderer version, and theme; rendered block movable/resizable on canvas; editing code updates all references; explicit convert-to-freeform for supported subsets while preserving original code.
- **Technical Documentation (Tiptap/ProseMirror)**: Rich editor with Markdown import/export (documented subset + lossy conversion warnings), headings, bold/italic, links, lists, task lists, tables, blockquotes, dividers, syntax-highlighted code blocks, inline code, images, outline panel, slash commands, find/replace, word count, keyboard shortcuts.
- **Combined File & Split View**: Single file supporting Document + Canvas with resizable split view and independent viewport preservation.
- **Live Stable-ID Embeds & Internal Links**: Embed canvas objects, frames, or code diagrams by stable ID with live preview updates, caption, open-in-canvas jump, graceful missing-reference UI, static image export fallback; internal links to files/pages/frames/headings (and backlinks).
- **Engineering Doc Templates & Portable Export**: 8 templates (Technical Design Doc with all required sections, ADR, API Design, System Design Interview, Database Design, Incident Postmortem, Project Plan, Study Notes); `.md`/`.txt`/Mermaid/image import; Markdown + linked assets `.zip` export and native versioned JSON/zip bundle export.

### Acceptance Gate (V0.4)
- [ ] Acceptance examples pass: flowchart with decision, ERD with FKs, sequence diagram with request/response; live edit updates document embed; invalid code preserves last valid rendering; reload restores exact source & style.
- [ ] Exported technical design doc bundle contains valid Markdown + linked diagram assets and re-imports cleanly.
- [ ] Full quality gate passed and user approves advancing to V0.5.

---

## V0.5 — Offline Release (PWA, Backups, Migrations & Performance)
**Goal**: Harden InkBoard Studio into a rock-solid offline-first PWA with verified backups, schema migrations, accessibility compliance, and measured hardware benchmarks.

### Dependencies
- V0.4 gate passed.
- Packages: `vite-plugin-pwa` (Workbox).

### Deliverables
- **PWA & Offline Caching**: Versioned service worker, clean update prompt without losing unsaved work, full offline boot & reload.
- **Full Backup, Restore & Migrations**: Downloadable full workspace backup (`.zip` with manifest + versioned JSON + assets), clean restore tested in fresh browser context, soft-delete retention & asset garbage collection, automated schema migration tests from older versions, corrupt import rejection, quota exhaustion & interrupted-write recovery.
- **Performance Optimization & Real Benchmarks**: Profiling and tuning to hit 60 Hz ink responsiveness, zero long main-thread stalls during drawing, and smooth pan/zoom with 2,000 objects + 10,000 stroke points; culling, batched renders, lazy PDF rendering, thumbnails, Web Workers, DPR limits; real measured numbers recorded on documented hardware.
- **Accessibility & Security Audit**: Keyboard navigation across menus/docs/canvas outline, ARIA/screen-reader audit, contrast check, reduced motion check, CSP headers, `npm audit`, full regression suite.

### Acceptance Gate (V0.5)
- [ ] Offline reopen, interrupted-write recovery, clean fresh-browser restore, and schema migration tests pass.
- [ ] Real hardware benchmark results documented in `docs/TEST_REPORT.md`.
- [ ] Full regression suite passes and user approves V0.5 release / V1.0 cloud kickoff.

---

## V1.0 — Cloud Release (Opt-In Sync, Accounts & Sharing)
**Goal**: Introduce opt-in authenticated cloud sync, server-side authorization, sharing, revisions, and production deployment runbook (only upon explicit user approval).

### Dependencies
- V0.5 gate passed + explicit user approval for cloud provider/hosting.

### Deliverables
- **Auth & Cloud Backend**: Supabase Auth + PostgreSQL + private Object Storage (behind repository/sync interfaces; local-only mode remains 100% functional without login).
- **Schema & RLS**: Tables for `workspaces`, `memberships`, `files`, `pages`, `revisions`, `assets`, `share_links`, `comments`, `audit_events` with strict server-side Row-Level Security.
- **Sharing & Roles**: `owner`/`editor`/`viewer` roles, revocable scoped view links with optional expiry, invitations, member removal.
- **Sync & Version History**: Optimistic concurrency with base revisions, conflict detection & recoverable conflict copies, named snapshots, periodic revisions, restore-as-new-revision.
- **Privacy & Operations**: Explicit opt-in sync toggle, account export & deletion, session revocation, `.env.example`, DB migrations, backups, monitoring, security review, and rollback runbook.

### Acceptance Gate (V1.0)
- [ ] Cross-account isolation & RLS tests pass.
- [ ] Share-link revocation, conflict recovery, and staging smoke tests pass.
- [ ] Security review and deployment runbook verified and approved.

---

## V1.1+ — Advanced Options
Each feature requires its own ADR, compatibility test suite, and explicit release gate:
1. **Real-Time CRDT Collaboration**: Yjs over authenticated transport, persistent updates/snapshots, presence, cursors, per-user undo, explicit migration from revision-based sync.
2. **Anchored Review Comments**: Threaded comments anchored to document blocks or canvas elements, resolved status, mentions for authorized collaborators.
3. **Optional Git Integration**: Explicit user-authorized export of Markdown and diagram source to a user-controlled Git repository (no AI scanning).
4. **Additional Deterministic Code Formats**: Documented architecture DSL, BPMN layout support, and deterministic SQL DDL-to-ERD importer (strict dialect parser; never executes SQL).
5. **Interoperability**: `draw.io` XML and BPMN XML import/export for documented subsets.
6. **Optional Windows Desktop Packaging**: Tauri or Electron wrapper around the PWA build.
