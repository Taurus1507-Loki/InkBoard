# Dependencies & License Audit — InkBoard Studio

> **Policy**: Only install free, open-source, actively maintained dependencies with permissive licenses. Verify peer compatibility (especially React major version compatibility with `react-konva` and `@tiptap/react`) before committing lockfiles. Do **not** install redundant engines or any AI SDKs.

---

## Planned Dependencies by Phase

### Phase 0 & V0.1 (Immediate Approval Requested)

| Package | Role | License | Scope |
|---|---|---|---|
| `react`, `react-dom` | UI framework (target React 18.3.x or 19.x — verify `react-konva` peer range at install) | MIT | Runtime |
| `react-router-dom` (or lightweight hash/browser router) | App routing (Dashboard, Editor) | MIT | Runtime |
| `konva`, `react-konva` | Unified 2D canvas engine (notebook + infinite whiteboard) | MIT | Runtime |
| `perfect-freehand` | Deterministic pressure-sensitive vector ink polygon generator | MIT | Runtime |
| `zustand` | Transient UI, tool, camera, and selection state | MIT | Runtime |
| `dexie` | Structured IndexedDB wrapper for local-first persistence & migrations | Apache-2.0 | Runtime |
| `zod` | Runtime schema validation for imports, storage & migrations | MIT | Runtime |
| `lucide-react` | Clean open-source UI icon set | ISC | Runtime |
| `vite`, `@vitejs/plugin-react` | Build tool & Windows HMR dev server | MIT | Dev |
| `typescript` | Strict TypeScript compiler (`strict: true`) | Apache-2.0 | Dev |
| `tailwindcss`, `postcss`, `autoprefixer` | Utility-first styling & design tokens (pure-JS Tailwind v3.4 per ADR-007 for Windows Application Control) | MIT | Dev |
| `@rollup/wasm-node` (via `overrides.rollup`) | Official WebAssembly Rollup build replacing unsigned native `.node` addon (ADR-007) | MIT | Dev |
| `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh` | Linting | MIT | Dev |
| `prettier` | Code formatting | MIT | Dev |
| `vitest`, `@vitest/ui`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `fake-indexeddb` | Unit & IndexedDB integration testing | MIT / Apache-2.0 | Dev |
| `@playwright/test` | End-to-end Chromium browser testing | Apache-2.0 | Dev |

### V0.2 (Notebook & PDF Annotation — Deferred Until V0.2 Approval)

| Package | Role | License |
|---|---|---|
| `pdfjs-dist` | Client-side PDF page rendering (separate from annotation layers) | Apache-2.0 |
| `pdf-lib` | Client-side annotated PDF export preserving original PDF pages | MIT |
| `jszip` | Portable `.zip` bundle export/import with zip-bomb validation | MIT / GPL-3.0 (dual, MIT selected) |

### V0.3 (Engineering Canvas — Deferred Until V0.3 Approval)

| Package | Role | License |
|---|---|---|
| `elkjs` | Deterministic graph auto-layout in Web Worker | EPL-2.0 |
| `dompurify` (`@types/dompurify`) | Strict SVG & HTML sanitization | Apache-2.0 / MPL-2.0 |
| `rbush` (`@types/rbush`) | R-tree 2D spatial indexing for hit-testing & viewport culling | MIT |

### V0.4 (Diagram-as-Code & Docs — Deferred Until V0.4 Approval)

| Package | Role | License |
|---|---|---|
| `mermaid` | Deterministic diagram-as-code renderer (`securityLevel: 'strict'`) | MIT |
| `@codemirror/view`, `@codemirror/state`, `@codemirror/commands`, `@codemirror/language` | Lazy-loaded diagram code editor | MIT |
| `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-code-block-lowlight`, `lowlight` | Rich Markdown documentation editor | MIT |

### V0.5 (Offline PWA Release — Deferred Until V0.5 Approval)

| Package | Role | License |
|---|---|---|
| `vite-plugin-pwa` | Versioned Workbox service worker & offline PWA manifest | MIT |
| `Excalifont` & `Virgil` (`public/fonts/*.woff2`) | Local offline-bundled hand-drawn notebook webfonts | SIL OFL 1.1 |
| `three` (`@types/three`) | Lazy-loaded WebGL 3D Film Storyboard Stage (`OrbitControls`, `TransformControls`, `GLTFLoader`; ADR-008) | MIT |

### V1.0+ (Cloud & Advanced — Deferred Until Explicit User Approval)

| Package | Role | License |
|---|---|---|
| `@supabase/supabase-js` | Opt-in cloud auth, PostgreSQL RLS sync, private object storage | MIT |
| `yjs` (V1.1+) | Real-time CRDT collaboration (separate ADR required) | MIT |

---

## Explicitly Prohibited Categories
- Any AI / LLM / OCR / vector-embedding client libraries or hosted API keys.
- Redundant canvas engines (e.g., Fabric.js, Excalidraw, tldraw alongside Konva).
- Paid closed-source SDKs or telemetry libraries collecting document contents.
