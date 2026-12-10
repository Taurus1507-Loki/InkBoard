# Product Specification — InkBoard Studio

> **Source**: Extracted verbatim in scope and requirements from [`docs/Codex_Notebook_Eraser_Master_Prompt.docx`](docs/Codex_Notebook_Eraser_Master_Prompt.docx) (11 pages).
> **Document Type**: Master Build Specification | Local-first, non-AI digital notebook & engineering workspace.
> **Rule**: Every requirement, feature, constraint, development phase, and acceptance criterion below is canonical. Do not silently remove, weaken, or simplify any requirement.

---

## 01 / Mission and Boundaries

Build a real, maintainable application combining:
1. A **handwritten digital notebook** (inspired by Goodnotes-style ink tools and the supplied dark notebook reference aesthetic),
2. An **infinite technical whiteboard** (inspired by the non-AI workflows of Eraser.io), and
3. A **Markdown documentation workspace** with live embedded diagram references.

Use original branding, layouts, and assets; do not reproduce proprietary code or claim exact product parity.

### Core Mandates & Constraints
- **Target Users & Input Devices**: Support students, teachers, software engineers, architects, and teams. Make the app usable with a mouse, touch screen, and active stylus.
- **Platform Strategy**: Create a web app / PWA first, optimized for desktop and tablet; optional Windows desktop packaging comes later.
- **Strict Non-AI Boundary**: **No AI features, LLMs, AI APIs, OCR, AI-generated diagrams, AI assistants, embeddings, or AI subscriptions inside the application.** Diagram generation from explicitly authored code must be deterministic. Coding agents are only development tools.
- **Zero-Cost Local-First Baseline**: Start without paid services; local use must work without an account, network connection after installation, or API keys. Cloud hosting may incur costs later and requires explicit user approval.
- **No Mockups**: Do not build a mockup. All shipped controls must work. Preserve user data and document unsupported capabilities honestly.

### Working Product Name & Theme Direction
- **Working Name**: **InkBoard Studio** (temporary name; keep branding configurable).
- **Default Theme**: Charcoal canvas with amber and lime ink presets and a blue-accent toolbar.
- **Light Theme**: Also support a clean light theme.

---

## 02 / Product Experience

Build a consistent, keyboard-friendly interface with accessible controls and clear tool states.

### Dashboard and Organization
- Create, rename, duplicate, archive, restore, and delete workspaces, folders, notebooks, and files.
- Support recent files, pinned items, search by title and typed content, tags, sorting, breadcrumbs, grid/list views, and trash.
- Allow notebook templates and drag-to-reorder pages.
- Confirm destructive operations and provide restore.

### Editor Layout
- **Top bar**: File name, save/sync status, undo/redo, export, share, and view mode.
- **Left panel** (collapsible): Notebooks, page thumbnails, outline, and assets.
- **Center**: Canvas, document, or split view with adjustable divider.
- **Floating tools**: Selection, hand, pen, highlighter, eraser, text, shapes, connector, image, sticky note, frame, and laser pointer.
- **Right inspector**: Properties, layers, alignment, and styles; hide automatically/easily when handwriting.
- **Bottom bar**: Zoom, page navigation, fit, and presentation controls.

### Three Document Modes
1. **Notebook**: Fixed-size portrait/landscape pages, continuous vertical scroll or page-by-page.
2. **Whiteboard**: Infinite pan/zoom canvas for diagrams and brainstorming.
3. **Technical Document**: Rich Markdown editor with embedded live diagram references.
- **Combined File Capability**: Allow a file to contain both a document and a canvas, with split/full views and a shared title.
- **State Preservation**: Preserve each mode's viewport and editor state.

### Interaction and Accessibility
- Support mouse, touch, and pen; distinguish pointer types.
- Provide tooltips, shortcut help, visible focus, labeled buttons, keyboard navigation, sensible contrast, and reduced motion support.
- Adapt toolbar to smaller screens without tiny touch targets.
- Use accessible DOM controls; provide a textual outline of canvas objects and keyboard selection where feasible.

### Visual Quality
- Use an original design system with light/dark themes, spacing, and typography tokens.
- Avoid huge headers, unnecessary gradients, and clutter.
- Provide empty states, loading states, offline feedback, and error feedback.
- Create starter files demonstrating:
  1. Handwritten notes,
  2. A system architecture diagram, and
  3. A technical design document.

---

## 03 / Handwriting & Notebook Engine

Treat ink as editable vector/sample data, not a flat screenshot. Drawing must stay responsive even when notebooks contain many pages.

### Ink Tools
- Implement **ballpoint**, **fountain-style**, **pencil-style**, **marker**, and **highlighter** presets using deterministic stroke algorithms.
- Offer customizable color, width, opacity, smoothing, and pressure response.
- Store `x`, `y`, `pressure`, and optional `time` per sample; use sensible pressure fallback for mouse input.
- Support stroke previews, favorites, recent colors, custom palette, and optional straight-line constraint.

### Pointer Handling
- Use Pointer Events, pointer capture, and `getCoalescedEvents()` when supported.
- Map screen coordinates through inverse viewport transforms.
- Use `requestAnimationFrame` for live strokes.
- Separate pen input from two-finger pan/zoom.
- Implement best-effort palm rejection by ignoring touch while a pen is active, with an explicit toggle for finger drawing. Do **not** promise OS-level palm rejection.
- Handle pointer cancellation, lost pointer capture, and interrupted strokes safely.

### Editing and History
- Provide **whole-stroke** and **partial** erasers.
- Provide **lasso selection**, move, scale, rotate, duplicate, recolor, copy/paste, lock, and delete.
- Partial erase splits stroke geometry and preserves its styling.
- Use command transactions for undo/redo; one stroke or drag equals one undo action.
- Undo after page changes must follow a documented policy.

### Page Tools
- Support **A4**, **Letter**, and **custom sizes**, in **portrait** and **landscape** orientations.
- Support paper templates: **blank**, **ruled**, **grid**, **dotted**, **Cornell**, and **dark paper**.
- Add, duplicate, reorder, insert, and delete pages.
- Allow page thumbnails, bookmarks, titles, page numbering, and per-page backgrounds.
- Support images, typed text, and simple shapes on notebook pages.

### PDF Annotation and Teaching Mode
- Import PDFs with **PDF.js**; render page backgrounds separately from annotation layers.
- Keep original PDF bytes and editable annotations separately.
- Provide page navigation and export annotated copies.
- **Teaching / Presentation Mode**: Full-screen canvas, hide panels, temporary laser trail, spotlight/zoom, and optional screen recording only through explicit browser permissions; explain device limitations honestly.

---

## 04 / Eraser-Style Visual Diagramming

Implement a general-purpose vector diagram editor, separate from diagram-as-code blocks but sharing the canonical canvas model.

### Objects and Connectors
- **Shapes & Elements**: Rectangle, rounded rectangle, ellipse, diamond, triangle, cylinder, cloud, line, arrow, sticky note, text, image, frame, swimlane, and group.
- **Styling**: Labels, multiline text, fill, border, dashed strokes, corner radius, opacity, and shadows.
- **Connectors**: Connect nodes through ports using straight, elbow, or curved lines, arrowheads, labels, and configurable routing. Connections must remain attached during move and resize.

### Editing and Layout
- Multi-select, marquee selection, drag/resize/rotate, grouping and nesting, lock/unlock, z-order, duplicate, align, distribute, snap to grid and objects, smart guides, and keyboard nudging.
- Use spatial indexing and hit testing.
- Offer deterministic auto-layout (**ELK** or equivalent) for supported graph types, with preview and undo. Manual layout must not be overwritten unexpectedly.

### Engineering Shapes and Icons
- Create searchable libraries for: servers, databases, queues, load balancers, API gateways, caches, clients, containers, networks, Kubernetes, and cloud services.
- Use properly licensed icons or original generic symbols, preserve required attribution, and allow custom SVG imports after sanitization.
- Support favorites, reusable components, and saved style presets.

### Templates
- Ship editable starter diagrams:
  - System architecture
  - C4 context / container
  - Microservices
  - Data pipelines
  - Deployment topology
  - Flowchart
  - ERD
  - Sequence diagram
  - UML class / state
  - BPMN process
  - Network topology
  - Mind map
  - Wireframe
  - Basic roadmap
- Clearly separate manually editable templates from formats supported by the diagram-as-code renderer.

### Canvas Navigation
- Unlimited logical workspace coordinates.
- Zoom to cursor, fit selection, fit all, minimap, pan with spacebar, frame navigation, grid toggle, object search by label, and presentation by ordered frames.
- Render visible objects only when practical (viewport culling); avoid allocating one giant bitmap for the infinite canvas.

---

## 05 / Diagram as Code

Build deterministic text-to-diagram rendering without AI. Users explicitly describe nodes and relationships in supported syntax.

### Editor and Rendering
- Use **Mermaid** as the initial code format with a lazy-loaded code editor (**CodeMirror** or equivalent).
- Provide syntax highlighting, validation, error line numbers where available, examples, live debounced preview, manual render trigger, and theme selection.
- Use safe rendering configuration; sanitize SVG and prohibit arbitrary HTML/scripts.
- Keep the last valid preview if parsing fails.

### Supported Types
- Validate flowcharts, sequence diagrams, entity relationship diagrams (ERD), class/state diagrams, and other stable types supported by the installed renderer.
- Add deterministic architecture DSL or BPMN support later using a documented grammar and compatible layout engine; do **not** claim Mermaid supports every Eraser format.
- Include sample code, supported syntax documentation, and version compatibility notes.

### Source of Truth
- Preserve original source, format, renderer version, and theme as canonical data.
- Treat the rendered result as a movable/resizable diagram block on the canvas.
- Editing code updates every reference to that diagram block.
- Do **not** promise arbitrary visual changes can round-trip into source; provide an explicit convert-to-freeform operation only for supported subsets, and preserve the original code.

### Technical Content
- Support typed diagram labels, cardinalities, relationships, grouped architecture components, and interaction participants.
- Add a deterministic SQL DDL-to-ERD importer only for explicitly supported dialects as a later feature; validate input and **never** execute imported SQL.
- Offer copy source, download source, and copy rendered SVG.

### Acceptance Examples
- Create:
  1. A flowchart with a decision,
  2. An ERD with foreign-key relationships, and
  3. A sequence diagram with request/response messages.
- Verify:
  - Code changes update previews,
  - Invalid code retains the last valid rendering, and
  - Reopening a file restores the exact source and style.
- Document unsupported syntax rather than silently dropping elements.

---

## 06 / Technical Documentation

Bring notes and system design diagrams into the same workspace.

### Markdown Workspace
- Implement a rich text editor using a suitable open-source **Tiptap / ProseMirror** configuration, with Markdown import/export.
- Provide headings, paragraphs, bold/italic, links, lists, task lists, tables, blockquotes, dividers, code blocks with language highlighting, images, and inline code.
- Add outline navigation, slash commands, find/replace, word count, and keyboard shortcuts.
- Keep a documented Markdown subset; warn on lossy conversion.

### Diagram Embedding
- Insert live references to canvas objects, frames, or code diagrams inside the document.
- Store references by **stable IDs**, not static screenshots.
- Show a preview, caption, and open-in-canvas action.
- Changes to the source update previews automatically.
- Handle missing references gracefully and offer static image export for portability.

### Engineering Templates
- Provide starter document templates:
  - Technical Design Doc (must include: Context, Goals/Non-Goals, Architecture, Data Model, API, Alternatives, Rollout, Risks, and Open Questions)
  - Architecture Decision Record (ADR)
  - API Design
  - System Design Interview
  - Database Design
  - Incident Postmortem
  - Project Plan
  - Study Notes

### Review and Links
- Add internal links to files, pages, frames, and headings; backlinks if feasible.
- Later support anchored comments with threads, resolved status, and mentions for authorized collaborators.
- Provide read-only presentation and printable document views.
- Keep Markdown and exported assets portable with relative paths.

### Import and Export Behavior
- Import `.md`, `.txt`, supported Mermaid source, and images.
- Paste plain text, Markdown, or supported rich content safely.
- Export Markdown with diagrams as source blocks or linked assets as appropriate.
- Use a `.zip` bundle for Markdown plus images, and preserve native editable projects as versioned JSON or `.zip`.

---

## 07 / Storage, Accounts & Collaboration

Start local-only. Add cloud services behind explicit interfaces, never as a prerequisite for drawing.

### Local Persistence
- Use **IndexedDB** (**Dexie** is an option) for files, pages, elements, assets, settings, and pending operations.
- Debounce autosave after mutations and show `saving` / `saved` / `error` states.
- Flush at safe boundaries; do not rely solely on `beforeunload` / `unload` events.
- Handle quota errors, transaction failure, and schema migrations gracefully.
- Request persistent browser storage (`navigator.storage.persist()`) where available and explain honestly that persistence is not guaranteed.

### Cloud Phase (V1.0+)
- Introduce authenticated sync using **Supabase Auth**, **PostgreSQL**, and **object storage** (or an equivalent documented provider).
- Keep private assets access-controlled; use signed URLs when needed.
- Model workspaces, memberships, files, pages, revisions, assets, share links, comments, and audit events.
- Enforce row-level authorization (RLS), membership, and roles server-side for every access.

### Sharing and Collaboration
- Implement `owner` / `editor` / `viewer` roles, revocable scoped view links, optional expiry, invitations, and member removal.
- Add optimistic concurrency with base revisions first; detect conflicts and offer recoverable copies.
- Later (V1.1+) add real-time collaboration using **Yjs** or another tested CRDT with authenticated transport, persistent updates/snapshots, presence, cursors, and per-user undo.
- Do not mix incompatible revision and CRDT schemes without an explicit migration.

### Version History and Backup
- Record named snapshots and periodic revisions, show history, and allow restore as a new revision.
- Provide downloadable full workspace backups with assets.
- Soft delete and garbage-collect unreferenced assets only after a safe retention period.
- Test restore in a fresh browser.
- Optional Git integration (V1.1+): export Markdown and diagram source to a user-controlled repository with explicit authorization; no AI repo scanning.

### Privacy
- Local-first documents must **not** be uploaded until the user explicitly enables cloud sync.
- Do not collect note contents in telemetry.
- Provide account data export and deletion, session revocation, and clear local/cloud storage status.

---

## 08 / Technical Architecture

Use a modular TypeScript application. Verify dependency licenses, maintenance, and compatibility before installing; record actual versions in the lockfile.

### Recommended Stack
- **Core UI**: React + TypeScript + Vite; Tailwind CSS and accessible component primitives.
- **Canvas & Ink**: Konva / `react-konva` for canvas; `perfect-freehand` for ink.
- **State & Persistence**: Zustand for transient UI; Dexie / IndexedDB for durable local storage.
- **Diagrams & Layout**: Mermaid + CodeMirror for diagram-as-code; ELK (`elkjs`) for deterministic auto-layout.
- **PDF & Docs**: PDF.js + `pdf-lib` for PDF workflows; Tiptap for technical documents.
- **Testing & PWA**: Vitest + Playwright for testing; PWA service worker with safe versioned cache updates.
- **Discipline**: Do not install redundant engines; document any substitution with an ADR.

### Repository Layout
- `src/app/` — routes and shell
- `src/features/` — `notebooks`, `canvas`, `diagrams`, `documents`, `assets`, `sharing`
- `src/core/` — `model`, `geometry`, `commands`, `history`, `serialization`
- `src/storage/` — `local`, `migrations`, `sync`
- `src/ui/` — shared design system primitives
- `src/workers/` — web workers for layout/parsing/export
- `src/export/` — PNG/SVG/PDF/Markdown/native bundle exporters
- `src/tests/` — unit and integration test suites
- Additional directories as required: `docs/`, `e2e/`, `public/templates/`, `infrastructure/`
- Use clear boundaries and dependency inversion for repositories and rendering.

### Canonical Data Model
- Entities: `Workspace`, `File`, `Page`, `Element`, `Stroke`, `Shape`, `Connector`, `Group`, `Frame`, `Text`, `Image`, `CodeDiagram`, `DocumentBlock`, `Asset`, and `Revision`.
- Every persistent object has a **stable ID** and `schemaVersion`.
- Every `Element` includes `transform`, `style`, `layer`/`order`, and `parentId`.
- `Connector` references node/port IDs plus fallback endpoints.
- `Asset` stores `hash`, `mimeType`, `byteLength`, and `storageKey`.
- Store **camera state** separately from document content.
- Validate all imports with runtime schemas (e.g., Zod).

### Rendering and Commands
- Use world coordinates, viewport transforms, and an abstract scene model; separate transient pointer previews from committed state.
- Use command transactions with inverse operations or patches and bounded history.
- Persist only committed content.
- Keep rendering, persistence, and export decoupled.
- Use web workers for expensive layout or parsing when possible, and cancel stale requests.

### Documentation Artifacts
- Create architecture diagrams, ERD, sequence flows for drawing/autosave/sync, state-machine descriptions, API contracts, and threat model in `ARCHITECTURE.md` / `docs/`.
- Provide ADRs explaining choices and trade-offs.
- Avoid premature microservices; begin with a modular monolith and split only if justified.

---

## 09 / Export, Performance & Security

These are **release requirements**, not optional polish.

### Export Pipeline
- Export selected elements, current page, all pages, frame, or full canvas to **PNG**, **SVG**, and **PDF** where supported.
- Support transparent/solid backgrounds, theme selection, and configurable resolution.
- Use actual content bounds and safe maximum dimensions; tile large raster exports if needed.
- SVG should retain vector geometry where feasible; disclose rasterized PDF/image layers honestly.
- Offer native editable project bundle and Markdown with linked assets.
- Add `draw.io` import/export and BPMN XML only for documented subsets in later phases (V1.1+); do not claim Visio or PowerPoint support unless tested.

### Performance Budgets
- Benchmark on a normal Windows laptop and representative tablet; report actual hardware and real measurements.
- Targets:
  - Responsive ink at **60 Hz** on reference hardware,
  - No long main-thread stalls during normal drawing,
  - Workable pan/zoom with **2,000 simple objects** and **10,000 stroke points**.
- Techniques: viewport culling, batched updates, lazy PDF pages, image thumbnails, worker jobs, memory cleanup, and device-pixel-ratio limits.
- Record failures and tune rather than inventing metrics.

### Security Controls
- Sanitize Markdown, HTML, and SVG; restrict URL schemes (`http:`, `https:`, `mailto:`, safe relative paths — never `javascript:`, `data:text/html`, etc.).
- Validate imported files, enforce size limits and archive expansion limits (zip bomb protection); reject path traversal and executable content.
- Never execute user code or SQL.
- Enforce CSP, secure cookies/tokens where applicable, rate limits, server-side authorization checks, least privilege, environment variables, and dependency audits.
- Never commit credentials. Treat all external imports as untrusted.

### Reliability and Accessibility
- Test reload, offline mode, interrupted saves, corrupt imports, quota exhaustion, failed sync, conflict recovery, and migration from older files.
- Provide usable keyboard controls and screen-reader labels for menus and document editing.
- Log errors without leaking document content or secrets.

### Deployment
- Local setup must work on Windows using documented `npm` commands.
- Provide `.env.example` only for optional cloud features.
- CI runs `lint`, `typecheck`, `tests`, and production `build`.
- Deploy static PWA to a suitable host with HTTPS; cloud phase adds migrations, access policies, backups, monitoring, and rollback instructions.
- Do not activate paid services or deploy publicly without explicit user approval.

---

## 10 / Implementation Roadmap

Build in order. Each version must be independently runnable. Do not skip quality gates to reach the next version.

| Phase / Version | Scope Summary | Release Gate |
|---|---|---|
| **Phase 0 / Foundation** | Inspect repository and screenshot; create product spec, architecture plan, versioned roadmap, dependency/license notes, data model, test plan, and ADRs. Initialize Git only if needed; preserve existing work. Scaffold routes, themes, lint, formatting, tests, and CI. | Clean install and build on documented environment. |
| **V0.1 / Drawing MVP** | Implement canvas viewport, stroke engine, pen/highlighter/eraser, palette, thickness, undo/redo, selection, and local autosave. | Draw, erase, undo, zoom, and reopen without losing ink; mouse and touch tests. |
| **V0.2 / Notebook** | Implement dashboard, notebooks, pages, templates, thumbnails, lasso, text/images, PDF import, annotation, export, and presentation mode. | Annotate a multi-page PDF and restore editable notes after reload. |
| **V0.3 / Engineering Canvas** | Implement shape library, connectors, groups, layers, snapping, alignment, frames, minimap, icons, and manual templates. | Create an architecture diagram, move connected nodes, undo edits, and export. |
| **V0.4 / Code Diagrams & Docs** | Implement Mermaid editor, validation, previews, Markdown documents, split view, stable diagram references, template documents, and portable export. | Live diagram update, invalid-code recovery, and exported design doc. |
| **V0.5 / Offline Release** | Implement PWA caching, backups/restore, migrations, performance optimization, accessibility, and full regression tests. | Offline reopen, recovery from interrupted writes, successful clean restore, and documented benchmarks. |
| **V1.0 / Cloud Release** | Implement auth, private storage, workspace roles, sync, share links, revisions, security review, monitoring, and deployment runbook. | Cross-account isolation tests, revocation, conflict recovery, and staging smoke tests. |
| **V1.1+ / Advanced Options** | Implement real-time CRDT collaboration, anchored comments, Git export, additional code formats, draw.io/BPMN interoperability, and optional desktop packaging. | Separate ADR, compatibility tests, and explicit release gate per feature. |

---

## 11 / Execution Contract & Quality Gates

### Before Editing
- Read the repository, package manifests, current git diff, and `AGENTS.md`.
- Identify existing functionality and constraints.
- Maintain `AGENTS.md` with project rules.
- Write a short implementation plan and acceptance checklist for the active phase.
- Use any supplied visual reference as inspiration, not a literal clone.

### While Implementing
- Work in small coherent changes. Use actual files, run commands, and inspect errors.
- Never overwrite unrelated user changes, delete data, or reset git history.
- Avoid unnecessary dependencies and paid services.
- Keep TypeScript strict and modules focused.
- Do not leave core workflows as TODOs or fake buttons. If a feature cannot be implemented, disable it clearly and report the blocker.

### Testing Matrix
- **Unit**: Transforms, stroke geometry, partial erase, commands, connectors, serialization, migrations, validation.
- **Integration**: IndexedDB save/reload, export, PDF annotation, Markdown references, code rendering.
- **E2E**: Create notebook, draw, undo, reload, create diagram, edit source, export, restore.
- **Cloud**: Roles, RLS, access revocation, sync conflicts, concurrent updates.
- **Manual**: Real stylus pressure, palm behavior, gestures, cross-browser exports (simulated input does not prove hardware support).

### Release Gate & Reporting
- Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.
- Record commands, real outcomes, failures, files changed, screenshots where available, known limitations, manual checks, and next phase.
- Maintain `README.md`, `ROADMAP.md`, `TASKS.md`, `CHANGELOG.md`, `TESTING.md`, and `docs/TEST_REPORT.md`.
- Never claim tests passed if not actually run.
- Pause for explicit user approval before paid resources, public deployment, external account access, destructive actions, or transitioning to the next version.

### Reference Notes
- Non-AI feature inspiration checked against Eraser documentation:
  - https://docs.eraser.io/diagram-as-code
  - https://docs.eraser.io/freeform-diagrams
  - https://docs.eraser.io/export
  - https://docs.eraser.io/what-is-eraser
- The stack, implementation choices, and release gates above are project requirements, not claims about Eraser's internal implementation.
