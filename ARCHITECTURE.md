# System Architecture — InkBoard Studio

> **Architecture Style**: Local-first Modular Monolith (Web App / PWA) with clean dependency inversion so rendering, persistence, export, and optional V1.0 cloud sync remain strictly decoupled.
> **Strict Constraint**: Zero AI services, LLMs, OCR, or paid external APIs anywhere in the architecture.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph UI["Presentation Layer (React + TypeScript + Tailwind)"]
        Shell["App Shell & Router (src/app)"]
        Dashboard["Dashboard & Org (src/features/notebooks)"]
        CanvasUI["Canvas & Ink Workspace (src/features/canvas)"]
        DiagramUI["Mermaid + CodeMirror (src/features/diagrams)"]
        DocUI["Tiptap Markdown Docs (src/features/documents)"]
        DesignSys["Accessible Primitives & Theme Tokens (src/ui)"]
    end

    subgraph State["Transient UI State"]
        Zustand["Zustand Stores (active tool, selection, camera, live preview)"]
    end

    subgraph Core["Pure Domain Core (src/core — Zero React/DOM/Konva)"]
        Model["Canonical Model & Zod Schemas (schemaVersion)"]
        Geometry["Transforms, Hit-Testing, Spatial Index, Partial Erase"]
        Commands["Command Transactions & Bounded Undo/Redo History"]
        Serial["Versioned JSON & Bundle Serialization"]
    end

    subgraph Engine["Rendering, Workers & Export"]
        Konva["Konva / react-konva Scene Renderer"]
        Ink["perfect-freehand Deterministic Stroke Engine"]
        Workers["Web Workers (ELK Layout, Mermaid/Parse, Heavy Export)"]
        Exporters["Export Pipeline (PNG, SVG, PDF, Markdown+Zip, Native Bundle)"]
        PDF["PDF.js Renderer & pdf-lib Annotator"]
    end

    subgraph Storage["Persistence Layer (Repository Interfaces)"]
        LocalRepo["Dexie / IndexedDB Local Store (src/storage/local)"]
        Migrations["Versioned Schema Migrations (src/storage/migrations)"]
        SyncPort["Optional Sync Interface (V1.0+) (src/storage/sync)"]
    end

    subgraph Cloud["Opt-In Cloud Backend (V1.0+ Only)"]
        Auth["Supabase Auth"]
        PG["PostgreSQL + Row-Level Security (RLS)"]
        ObjStore["Private Object Storage + Signed URLs"]
    end

    UI --> State
    UI --> Core
    CanvasUI --> Konva
    CanvasUI --> Ink
    CanvasUI --> PDF
    DiagramUI --> Workers
    CanvasUI --> Workers
    UI --> Exporters
    Exporters --> Core
    Core --> Storage
    LocalRepo --> Migrations
    SyncPort -. "Opt-In V1.0+" .-> Cloud
```

---

## 2. Repository Structure & Module Boundaries

| Directory | Responsibility | Allowed Dependencies |
|---|---|---|
| `src/app/` | Routes, top-level layout, theme provider, error boundaries, keyboard shortcut dispatcher | `features`, `ui`, `storage`, `core` |
| `src/core/model/` | Canonical entity types, ID generators, Zod runtime schemas, defaults | Pure TS + `zod` only |
| `src/core/geometry/` | World/screen transforms, bounding boxes, R-tree spatial index, stroke smoothing/splitting, connector routing | Pure TS + `perfect-freehand` |
| `src/core/commands/` | Immutable command definitions (`execute`, `invert`, `merge`) | `core/model`, `core/geometry` |
| `src/core/history/` | Bounded undo/redo stack, page-change undo policy, transaction batching | `core/commands` |
| `src/core/serialization/` | Versioned project import/export, schema validation, migration pipeline | `core/model` |
| `src/storage/local/` | Repository implementations backed by Dexie/IndexedDB, autosave coordinator | `core/model`, `dexie` |
| `src/storage/migrations/` | Local Dexie and document `schemaVersion` upgraders | `core/model`, `dexie` |
| `src/storage/sync/` | Sync engine interfaces, pending op queue, V1.0 cloud adapter (noop in local-only mode) | `core/model`, `storage/local` |
| `src/features/notebooks/` | Dashboard, workspaces, folders, notebooks, pages, templates, PDF import | `core`, `storage`, `ui` |
| `src/features/canvas/` | Konva stage, pointer controller, ink tools, erasers, selection, shapes, connectors, minimap | `core`, `storage`, `ui`, `konva` |
| `src/features/diagrams/` | Lazy-loaded CodeMirror editor, safe Mermaid renderer, SVG sanitizer | `core`, `ui`, `mermaid`, `codemirror` |
| `src/features/documents/` | Tiptap editor, Markdown serializer, live diagram embed node, templates | `core`, `ui`, `tiptap` |
| `src/features/assets/` | Content-addressed blob storage, hashing (SHA-256), thumbnails, SVG sanitization | `core`, `storage` |
| `src/features/sharing/` | V1.0+ auth UI, share links, workspace roles, revision history & conflict resolution | `core`, `storage/sync`, `ui` |
| `src/ui/` | Design tokens, accessible buttons/dialogs/toolbars/popovers, theme switcher | React, Tailwind, accessible primitives |
| `src/export/` | Decoupled PNG, SVG, PDF (`pdf-lib`), Markdown+zip, and native bundle exporters | `core`, `storage` |
| `src/workers/` | Web Workers for ELK auto-layout, heavy parsing, and large export tiling | `core`, `elkjs` |
| `src/tests/` | Unit and integration tests (Vitest) | All `src/*` |
| `e2e/` | Playwright end-to-end browser test suites | Runs against built/dev app |
| `public/templates/` | Static starter templates and engineering SVG icon packs (with attribution) | Static assets |
| `infrastructure/` | V1.0+ SQL migrations, RLS policies, deployment manifests (added in V1.0) | Ops only |

---

## 3. Canonical Data Model & Entity Relationships

Every persistent entity includes:
- `id: string` (UUIDv7 / ULID for sortable, collision-free client generation)
- `schemaVersion: number` (initially `1`)
- `createdAt: number` / `updatedAt: number` (epoch ms)
- `deletedAt?: number | null` (soft delete for trash & retention-safe GC)

Camera/viewport state (`CameraState`) is **strictly separated** from document content so panning or zooming never dirties document revisions or triggers false autosave conflicts.

```mermaid
erDiagram
    WORKSPACE ||--o{ FOLDER : contains
    WORKSPACE ||--o{ FILE : owns
    FOLDER ||--o{ FILE : groups
    FILE ||--o{ PAGE : has
    FILE ||--o{ DOCUMENT_BLOCK : contains
    FILE ||--o{ REVISION : snapshots
    PAGE ||--o{ ELEMENT : holds
    ELEMENT ||--o{ ELEMENT : "parentId (Group/Frame)"
    ELEMENT }o--o| ASSET : references
    DOCUMENT_BLOCK }o--o| ELEMENT : "stableRefId (live embed)"
    DOCUMENT_BLOCK }o--o| PAGE : "internalLink"
    WORKSPACE ||--o{ ASSET : stores
```

### Core Entity Definitions

1. **`Workspace`**: `{ id, schemaVersion, name, icon?, settings, createdAt, updatedAt, deletedAt }`
2. **`Folder`**: `{ id, schemaVersion, workspaceId, parentFolderId?, name, color?, order, createdAt, updatedAt, deletedAt }`
3. **`File`**: `{ id, schemaVersion, workspaceId, folderId?, title, mode: 'notebook' | 'whiteboard' | 'document' | 'hybrid', tags: string[], pinned: boolean, archived: boolean, activePageId?, baseRevisionId?, createdAt, updatedAt, deletedAt }`
4. **`Page`**: `{ id, schemaVersion, fileId, order, title?, bookmarked: boolean, kind: 'fixed' | 'infinite', sizePreset?: 'A4' | 'Letter' | 'custom', width, height, orientation?: 'portrait' | 'landscape', template: 'blank' | 'ruled' | 'grid' | 'dotted' | 'cornell' | 'dark', backgroundColor, pdfAssetId?, pdfPageIndex?, createdAt, updatedAt }`
5. **`Element` (Discriminated Union Base)**:
   - Common fields: `{ id, schemaVersion, fileId, pageId, type, parentId: string | null, zIndex: number, locked: boolean, visible: boolean, transform: { x, y, width, height, rotation, scaleX, scaleY }, style: ElementStyle, meta?: Record<string, unknown>, createdAt, updatedAt }`
   - Concrete element subtypes (`type`):
     - **`Stroke`** (`type: 'stroke'`): `{ tool: 'ballpoint' | 'fountain' | 'pencil' | 'marker' | 'highlighter', points: Array<[x, y, pressure, time?]>, strokeOptions: { size, thinning, smoothing, streamline, opacity, color, simulatePressure }, bbox: [minX, minY, maxX, maxY] }`
     - **`Shape`** (`type: 'shape'`): `{ shapeKind: 'rectangle' | 'rounded-rect' | 'ellipse' | 'diamond' | 'triangle' | 'cylinder' | 'cloud' | 'line' | 'arrow' | 'sticky' | 'swimlane' | 'icon', label?: RichLabel, iconId?, cornerRadius?, dash?: number[], shadow?: ShadowStyle, ports: PortDef[] }`
     - **`Connector`** (`type: 'connector'`): `{ routing: 'straight' | 'elbow' | 'curved', startBinding: { elementId?: string, portId?: string, fallbackPoint: Point }, endBinding: { elementId?: string, portId?: string, fallbackPoint: Point }, waypoints: Point[], startArrow: ArrowHead, endArrow: ArrowHead, label?: string }`
     - **`Group`** (`type: 'group'`): `{ childIds: string[] }` (elements also carry `parentId`)
     - **`Frame`** (`type: 'frame'`): `{ title: string, presentationOrder?: number, clipContent: boolean }`
     - **`Text`** (`type: 'text'`): `{ content: string, fontFamily, fontSize, fontWeight, align, lineHeight, color }`
     - **`Image`** (`type: 'image'`): `{ assetId: string, naturalWidth, naturalHeight, crop?, alt?: string }`
     - **`CodeDiagram`** (`type: 'code-diagram'`): `{ format: 'mermaid', source: string, rendererVersion: string, theme: string, lastValidSvgHash?: string, lastValidSvg?: string, originalSourcePreserved?: string }`
6. **`DocumentBlock`**: `{ id, schemaVersion, fileId, order, tiptapJson: Record<string, unknown>, plainTextIndex: string, diagramRefs: Array<{ refId: string, targetType: 'element' | 'frame' | 'code-diagram' | 'page', targetId: string, caption?: string }>, updatedAt }`
7. **`Asset`**: `{ id, schemaVersion, workspaceId, sha256Hash: string, mimeType: string, byteLength: number, storageKey: string, width?, height?, thumbnailAssetId?, refCount?: number, createdAt, deletedAt? }`
8. **`Revision`**: `{ id, schemaVersion, fileId, parentRevisionId?, name?, kind: 'periodic' | 'named' | 'conflict-backup', snapshotBlobKey: string, createdAt }`
9. **`CameraState` (Non-Content UI Persistence)**: `{ fileId, pageId?, x, y, zoom, splitRatio, viewMode: 'canvas' | 'document' | 'split', updatedAt }`

---

## 4. Handwriting & Canvas Drawing Engine

### Coordinate System & Viewport Transforms
- All committed geometry is stored in **world coordinates** (for fixed notebook pages: top-left `(0, 0)` to `(pageWidth, pageHeight)` in CSS points/px; for infinite whiteboard: unbounded floating-point 2D space).
- Screen-to-world inverse transform:
  $$\text{world}_x = \frac{\text{screen}_x - \text{camera}_x}{\text{zoom}}, \quad \text{world}_y = \frac{\text{screen}_y - \text{camera}_y}{\text{zoom}}$$
- Zoom-to-cursor keeps the world point beneath the pointer stationary while clamping zoom within `[0.1, 8.0]`.

### Pointer Pipeline & Palm Rejection
1. Listen to standard **Pointer Events** (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `lostpointercapture`) on the canvas host.
2. Call `setPointerCapture(e.pointerId)` on stroke start.
3. Track active pointers by `pointerId` and `pointerType` (`'pen' | 'touch' | 'mouse'`):
   - **Active Stylus Priority (Best-Effort Palm Rejection)**: When a `pen` pointer is active (or within a short 350 ms cooldown after pen lift), ignore `touch` stroke starts unless the user explicitly toggles **Finger Drawing = On**. (UI honestly documents this as best-effort browser palm rejection, not OS-level rejection.)
   - **Two-Finger Pan/Zoom**: When 2 `touch` pointers are active simultaneously, cancel any uncommitted transient touch stroke and transition to pinch-zoom / two-finger pan.
   - **High-Frequency Sampling**: Consume `e.getCoalescedEvents?.()` when available to capture 120 Hz–240 Hz stylus points without dropping curves.
   - **Mouse Pressure Fallback**: When `pointerType === 'mouse'` or `pressure === 0.5` constant, compute deterministic velocity-based simulated pressure in `perfect-freehand`.
   - **Straight-Line Constraint**: Holding `Shift` (or enabling line-lock toggle) constrains the transient stroke to a straight segment from start point to current point.
   - **Interrupt Safety**: On `pointercancel` or `lostpointercapture`, finalize or cleanly discard the transient preview without leaving stuck capture state.

### Layered Konva Rendering Pipeline
To guarantee 60 Hz ink responsiveness without re-rendering committed strokes on every pointer event:
1. **Layer 0 — Background / Paper / PDF Layer** (`listening: false`): Renders paper template (grid/ruled/dotted/Cornell/dark) or cached PDF.js page bitmap.
2. **Layer 1 — Committed Scene Layer**: Renders visible shapes, connectors, images, code diagrams, and committed vector strokes (using viewport frustum culling via R-tree spatial index and `perfect-freehand` polygon caching).
3. **Layer 2 — Transient Live Ink & Interaction Layer**: Renders ONLY the active in-progress stroke inside a `requestAnimationFrame` loop, plus selection handles, marquee box, snap guides, and temporary laser pointer trail.
4. **DPR Cap**: Cap Konva `pixelRatio` at `Math.min(window.devicePixelRatio || 1, 2)` to protect tablet GPU memory.

### Deterministic Ink Presets (`perfect-freehand`)
| Preset | Characteristics |
|---|---|
| **Ballpoint** | Low thinning (`0.15`), crisp uniform edges, high streamline, full opacity |
| **Fountain-style** | Higher thinning (`0.65`), pressure-sensitive taper, slight nib dynamics |
| **Pencil-style** | Moderate opacity (`0.72`), pressure-sensitive width, textured/soft edge stroke |
| **Marker** | Bold width, flat/chisel taper, `0.88` opacity, low thinning (`0.1`) |
| **Highlighter** | Wide flat stroke, `0.35` opacity, `globalCompositeOperation: 'multiply'` (light) / `'screen'` or translucent overlay (dark) so text/ink beneath remains legible |

### Partial Stroke Eraser Algorithm
- **Whole-Stroke Eraser**: Query spatial index along the eraser segment; remove intersecting strokes in one batch command on `pointerup`.
- **Partial Eraser**:
  1. Intersect the eraser capsule/circle against each segment `[P_i, P_{i+1}]` of intersecting `Stroke`s.
  2. Split the stroke's point array into contiguous surviving sub-polylines (`length >= 2`, inserting interpolated boundary points where cut).
  3. Generate new `Stroke` elements inheriting the exact original `tool`, `strokeOptions`, `style`, `layer`, and `parentId`.
  4. Commit removal of original stroke(s) + creation of split fragments as a **single reversible command transaction**.

---

## 5. Command Transactions, State Machine & Undo Policy

### Drawing & Autosave Sequence Flow

```mermaid
sequenceDiagram
    participant User
    participant Pointer as PointerController
    participant Live as TransientLayer (rAF)
    participant Hist as CommandHistory
    participant Scene as SceneStore
    participant Auto as AutosaveCoordinator
    participant DB as Dexie/IndexedDB

    User->>Pointer: pointerdown (pen/mouse)
    Pointer->>Live: startStroke(worldPt)
    loop Every pointermove / coalesced event
        User->>Pointer: pointermove
        Pointer->>Live: appendPoints -> rAF redraw
    end
    User->>Pointer: pointerup
    Pointer->>Live: clearTransientStroke()
    Pointer->>Hist: execute(AddStrokeCommand)
    Hist->>Scene: apply forward patch (1 undo step)
    Hist->>Auto: markDirty(fileId, pageId)
    Auto-->>User: status = "Saving..."
    Note over Auto: Debounce 600ms OR immediate flush on visibilitychange/route leave
    Auto->>DB: transaction(put elements + file.updatedAt)
    DB-->>Auto: commit OK
    Auto-->>User: status = "Saved"
```

### Editor Interaction State Machine
- `IDLE` -> `DRAWING_STROKE` (on pen/mouse down with ink tool) -> `IDLE` (commit command)
- `IDLE` -> `ERASING` (on down with eraser; accumulates batch deletions/splits) -> `IDLE` (commit single batch command)
- `IDLE` -> `PANNING` (spacebar / hand tool / middle click / two-finger touch) -> `IDLE`
- `IDLE` -> `SELECTING_MARQUEE` / `SELECTING_LASSO` -> `SELECTED`
- `SELECTED` -> `TRANSFORMING` (drag/resize/rotate; previews live transform) -> `SELECTED` (commit single transform command)

### Undo Policy Across Page Changes (Documented Specification)
- Undo/redo stacks are **per-file** and bounded (default **100** commands).
- Each command records its target `pageId`.
- When the user triggers **Undo/Redo** on a command targeting a different page than the currently focused page:
  1. The command is applied deterministically to that target page, AND
  2. The viewport automatically switches/scrolls to the affected `pageId` with a brief non-intrusive toast (`"Undid action on Page N"`), ensuring the user always sees what changed and never suffers silent off-screen mutations.
- Page structural commands (Add Page, Delete Page, Reorder Pages) are themselves reversible commands on the file's undo stack.

---

## 6. Storage System, Database Schema & Cloud Sync (V1.0+)

### Local Persistence (Dexie / IndexedDB — Phases V0.1–V0.5)
Tables in database `InkBoardStudioDB`:
- `workspaces`: `&id, updatedAt, deletedAt`
- `folders`: `&id, workspaceId, parentFolderId, deletedAt`
- `files`: `&id, workspaceId, folderId, mode, updatedAt, pinned, archived, deletedAt`
- `pages`: `&id, fileId, [fileId+order]`
- `elements`: `&id, fileId, pageId, type, parentId, [pageId+zIndex]`
- `documentBlocks`: `&id, fileId, [fileId+order]`
- `assets`: `&id, workspaceId, sha256Hash, deletedAt` (stores `Blob` locally)
- `revisions`: `&id, fileId, createdAt`
- `cameraStates`: `&fileId`
- `settings`: `&key`
- `pendingOps`: `++seq, fileId, status, createdAt` (prepared for V1.0 sync queue)

**Resilience & Persistence Guarantees**:
- Debounced writes (600 ms) + forced flush on `document.visibilitychange` (`hidden`), `pagehide`, route navigation, and every N commands.
- Wrap every Dexie transaction with explicit handling for `QuotaExceededError` and `AbortError` -> surface actionable banner + offer backup export without losing in-memory edits.
- Call `navigator.storage?.persist?.()` on first user save and display honest persistence badge (`Persistent storage granted` vs `Best-effort browser storage — export periodic backups`).
- Explicit versioned Dexie `.version(n).upgrade(...)` plus document-level `schemaVersion` migrators tested against fixture files.

### Cloud Database Schema (PostgreSQL + Supabase — V1.0+ Opt-In)
```sql
-- Conceptual schema (actual migrations live in infrastructure/migrations/ in V1.0)
workspaces (id uuid PK, owner_id uuid NOT NULL, name text, settings jsonb, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz)
memberships (workspace_id uuid FK, user_id uuid, role text CHECK (role IN ('owner','editor','viewer')), invited_by uuid, created_at timestamptz, PK(workspace_id, user_id))
files (id uuid PK, workspace_id uuid FK, folder_id uuid, title text, mode text, current_revision_id uuid, metadata jsonb, updated_at timestamptz, deleted_at timestamptz)
pages (id uuid PK, file_id uuid FK, page_order int, spec jsonb, updated_at timestamptz)
revisions (id uuid PK, file_id uuid FK, base_revision_id uuid, author_id uuid, name text, kind text, payload_storage_key text, created_at timestamptz)
assets (id uuid PK, workspace_id uuid FK, sha256_hash text, mime_type text, byte_length bigint, storage_key text, created_at timestamptz, deleted_at timestamptz)
share_links (id uuid PK, file_id uuid FK, token_hash text UNIQUE, scope text CHECK (scope IN ('viewer')), expires_at timestamptz, revoked_at timestamptz, created_by uuid, created_at timestamptz)
comments (id uuid PK, file_id uuid FK, anchor jsonb, author_id uuid, body text, resolved_at timestamptz, created_at timestamptz)
audit_events (id uuid PK, workspace_id uuid FK, actor_id uuid, action text, target_id uuid, metadata jsonb, created_at timestamptz)
```
- **Row-Level Security (RLS)**: Enabled on every table; every `SELECT`/`INSERT`/`UPDATE`/`DELETE` checks `memberships` (`owner`/`editor`/`viewer`) or valid non-revoked, non-expired `share_links` token hash server-side.
- **Private Assets**: Stored in private object storage bucket; short-lived signed URLs issued only after server-side membership/share verification.

### Cloud Sync & Conflict Resolution Flow (V1.0+)

```mermaid
sequenceDiagram
    participant Client
    participant LocalDB as IndexedDB
    participant API as Cloud Sync API (RLS)
    participant PG as PostgreSQL

    Client->>LocalDB: Read file + baseRevisionId + local delta
    Client->>API: POST /api/v1/files/:id/revisions (baseRevisionId, payload)
    API->>PG: Verify membership role (owner/editor) & compare current_revision_id
    alt Base revision matches
        PG-->>API: Commit new revisionId
        API-->>Client: 200 OK { revisionId }
        Client->>LocalDB: Update baseRevisionId & clear pendingOps
    else Conflict (409 — remote moved ahead)
        API-->>Client: 409 Conflict { remoteRevisionId, remoteSnapshotUrl }
        Client->>LocalDB: Save local work as recoverable "Conflict Copy" revision
        Client-->>User: Show Conflict Banner (Keep Remote / Keep Copy / Compare)
    end
```

### Planned API Contract Surface (V1.0+)
- `POST /api/v1/auth/session` / `DELETE /api/v1/auth/session` (session & revocation)
- `GET/POST /api/v1/workspaces`, `POST/DELETE /api/v1/workspaces/:id/members`
- `GET/POST/PATCH/DELETE /api/v1/files/:id`
- `GET/POST /api/v1/files/:id/revisions` (optimistic concurrency via `If-Match` / `baseRevisionId`)
- `POST /api/v1/assets/upload-url`, `GET /api/v1/assets/:id/signed-url`
- `POST/DELETE /api/v1/files/:id/share-links`
- `GET /api/v1/account/export`, `DELETE /api/v1/account`

---

## 7. Security Model & Threat Model

| Threat | Mitigation Control |
|---|---|
| **XSS via Markdown / Rich Text / Paste** | Sanitize pasted HTML and rendered Markdown via `DOMPurify`; Tiptap schema whitelists only safe nodes/marks; restrict link/image URL schemes to `https:`, `http:`, `mailto:`, and safe internal references (`javascript:`, `vbscript:`, `data:text/html` rejected). |
| **XSS via Mermaid or Custom SVG Import** | Configure Mermaid with `securityLevel: 'strict'`; run all rendered and imported SVGs through `DOMPurify` (`USE_PROFILES: { svg: true }`, stripping `<script>`, `<foreignObject>`, `on*` event attributes, external entity refs). |
| **Malicious Archives / Zip Bombs / Path Traversal** | Enforce strict max file size, max uncompressed total size, max entry count, and compression ratio caps during `.zip`/project import; reject `..`, absolute paths, symlinks, and executable extensions (`.exe`, `.bat`, `.ps1`, `.sh`, `.js`, `.html`). |
| **Code / SQL Execution** | Never call `eval`, `new Function`, or execute user-supplied diagram code or SQL DDL (future DDL importer uses pure static parser only). |
| **Corrupt / Tampered Imports** | Validate every JSON/bundle import with strict Zod runtime schemas before mutating IndexedDB; reject cleanly with user-friendly error without corrupting existing data. |
| **Credential / Content Leakage** | Never commit `.env` secrets; log errors without document contents, titles, or tokens; enforce CSP (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`); run `npm audit` in CI. |
| **Unauthorized Cloud Access (V1.0+)** | Server-side PostgreSQL RLS on all tables, role checks (`owner`/`editor`/`viewer`), revocable hashed share tokens, short-lived signed URLs, rate limits, and audit events. |

---

## 8. Performance Budgets & Optimization Strategy

- **Reference Targets**:
  - Live ink latency/cadence: **60 Hz** responsive rendering on normal Windows laptop & representative tablet.
  - Main thread: **zero long stalls (>50 ms)** during continuous handwriting.
  - Large canvas: workable pan/zoom with **2,000 simple objects** and **10,000 stroke points**.
- **Engineering Controls**:
  - R-tree spatial index for $O(\log n)$ hit-testing and viewport frustum culling.
  - Separated Konva transient layer + `requestAnimationFrame` coalescing.
  - Off-main-thread Web Workers for ELK auto-layout, Mermaid/heavy parsing, and large export generation, with AbortController/request-ID cancellation for stale jobs.
  - Lazy-rendered PDF.js pages (render visible page ±1 buffer; release far-away canvases).
  - Pre-generated image & page thumbnails; DPR capped at `2`.
  - Real benchmarks measured and logged in `docs/TEST_REPORT.md` — never fabricated.

---

## 9. Deployment Strategy

- **Local Development (Windows)**: Standard `npm install`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`. Zero cloud dependencies or `.env` required.
- **CI Pipeline (`.github/workflows/ci.yml`)**: Runs on every push/PR — `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and Playwright E2E smoke tests.
- **Static PWA Hosting (V0.5 — upon user approval)**: Deploy static `dist/` over HTTPS with strict CSP headers and versioned service worker caching.
- **Cloud Rollout (V1.0 — upon user approval)**: Versioned SQL migrations, RLS verification suite, automated DB backups, structured error monitoring (content-free), staging smoke tests, and documented rollback runbook.

---

## 10. Architecture Decision Records (ADRs)

### ADR-001: React + TypeScript + Vite + Tailwind CSS
- **Decision**: Use React 19 (or latest stable React 18/19 compatible with `react-konva` & Tiptap — verified before install), TypeScript (`strict: true`), Vite, and Tailwind CSS.
- **Rationale**: Matches master spec, fast Windows HMR, strong static typing, broad ecosystem support, MIT licenses.
- **Trade-off**: Verify `react-konva` and `@tiptap/react` peer dependency alignment with React major version during Phase 0 install.

### ADR-002: Konva (`react-konva`) + `perfect-freehand` for Canvas & Ink
- **Decision**: Single unified canvas engine using Konva layered canvas + `perfect-freehand` for deterministic vector ink polygons.
- **Rationale**: Supports both fixed-page notebooks and infinite engineering whiteboards on one canonical model without redundant canvas engines; supports high-FPS transient layer separation and clean vector export.

### ADR-003: Zustand (Transient UI) + Dexie/IndexedDB (Durable Storage)
- **Decision**: Keep transient interaction state (active tool, selection, camera, transient preview) in Zustand, while all durable data lives in IndexedDB via Dexie behind repository interfaces.
- **Rationale**: Prevents UI re-render storms during 60 Hz drawing while guaranteeing offline durability and clean future V1.0 cloud sync abstraction.

### ADR-004: Pure Domain Core (`src/core/`) with Command Transactions
- **Decision**: Place canonical models, geometry, partial stroke splitting, command history, and Zod schemas in framework-free TypeScript modules.
- **Rationale**: Enables fast, deterministic unit tests in Vitest without DOM/canvas overhead and keeps rendering, persistence, and export cleanly decoupled.

### ADR-005: Deterministic Diagram-as-Code (Mermaid + CodeMirror) & Auto-Layout (ELK)
- **Decision**: Use Mermaid (`securityLevel: 'strict'` + DOMPurify) with lazy-loaded CodeMirror for diagram-as-code, and `elkjs` in a Web Worker for deterministic graph auto-layout.
- **Rationale**: Zero AI dependency, fully offline, open-source, reproducible layouts.

### ADR-006: Deferred Cloud & CRDT Until Respective Phases
- **Decision**: Do not install Supabase or Yjs in Phase 0–V0.5. Model clean repository/sync interfaces now so V1.0 optimistic-concurrency sync and V1.1+ Yjs CRDT can plug in cleanly without mixing incompatible revision/CRDT models.

### ADR-007: Pure-JS / WASM Build Toolchain for Windows Application Control
- **Decision**: Use official `@rollup/wasm-node` (via `package.json` `overrides`) and Tailwind CSS v3.4 (`tailwindcss` + `postcss` + `autoprefixer`) instead of native unsigned `.node` addons (`@rollup/rollup-win32-x64-msvc`, `@tailwindcss/oxide-win32-x64-msvc`).
- **Rationale**: Windows 11 Smart App Control / Application Control policies block unsigned native `.node` DLLs in `node_modules`. Using official WASM Rollup and pure-JS Tailwind v3 eliminates native DLL load errors while keeping identical Vite/Vitest/Tailwind functionality across Windows machines.

### ADR-008: Lazy-Loaded Three.js WebGL Engine for 3D Film Storyboard Stage
- **Decision**: Add `three` (and `@types/three`, MIT) behind a `React.lazy()` code-split boundary for the optional **3D Stage** film pre-visualization workspace (`src/features/stage3d/`), using its built-in `OrbitControls`, `TransformControls`, and `GLTFLoader`.
- **Rationale**: Keeps the 2D Konva notebook/whiteboard completely untouched and fast (zero 3D code downloaded/parsed until the user opens **3D Stage**), works 100% offline on PC and tablets without AI or external services, and integrates cleanly with the 2D canvas via one-click framed shot capture and Dexie local asset storage (`.glb`/`.gltf`).
