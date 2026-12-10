# Test & Verification Report — InkBoard Studio

> **Policy**: Only record commands that were actually executed and observed. Never claim a test passed if it was not run.

---

## Baseline Environment Inspection — 2026-12-10

- **Operating System**: Microsoft Windows NT 10.0.26300.0
- **Node.js**: `v24.14.1` (`C:\Program Files\nodejs\node.exe`)
- **npm**: `11.11.0`
- **Git**: `2.54.0.windows.1` (workspace not yet initialized with `.git`; global user configured)
- **Python**: `3.14.7` (used locally to extract `docs/Codex_Notebook_Eraser_Master_Prompt.docx` cleanly via stdlib `zipfile` + `xml.etree.ElementTree`)
- **Package Managers Missing**: `pnpm`, `yarn` (not required — master spec specifies Windows `npm` workflow)
- **Test Status**: No application code or test runner installed yet; awaiting user approval to install dependencies and begin Phase 0 & V0.1.

---

## Phase 0 — Foundation Gate — 2026-12-10 — PASS

- **Commands Executed & Real Results**:
  - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings)
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
  - `npm test` (`vitest run`): **PASS** — 2 test files, 5/5 tests passed (`model.test.ts` 4 tests, `db.test.ts` 1 test) in 2.61s
  - `npm run build` (`tsc --noEmit && vite build`): **PASS** — built in 4.07s (`dist/assets/index-*.js` 273.90 kB gzip 86.71 kB)
  - `npm run test:e2e` (`playwright test`): **PASS** — 1/1 Chromium E2E test passed (`e2e/phase0-smoke.spec.ts`: dashboard load, default dark theme, light theme toggle + reload persistence, editor route navigation, 0 console/page errors)
- **Environment Resolution (ADR-007)**: Windows Smart App Control blocked unsigned native `.node` binaries (`@rollup/rollup-win32-x64-msvc`, `@tailwindcss/oxide-win32-x64-msvc`). Resolved cleanly via official `@rollup/wasm-node` override and pure-JS Tailwind CSS v3.4 (`postcss` + `autoprefixer`).
- **Known Limitations**: Phase 0 is the foundation shell; canvas drawing engine begins in V0.1.
- **Verdict**: **PASS** — Proceeding to V0.1 (Drawing MVP).

---

## V0.1 — Drawing MVP Gate — 2026-12-10 — PASS

- **Commands Executed & Real Results**:
  - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings)
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
  - `npm test` (`vitest run`): **PASS** — 4 test files, 14/14 tests passed (`model.test.ts` 4, `geometry.test.ts` 8, `db.test.ts` 1, `autosave.test.ts` 1)
  - `npm run build` (`tsc --noEmit && vite build`): **PASS** (6.85s)
  - `npm run test:e2e` (`playwright test`): **PASS** — 2/2 Chromium E2E tests passed (`phase0-smoke.spec.ts`, `v01-drawing-mvp.spec.ts` verifying mouse + touch ink, partial erase splitting 1->2 strokes, undo/redo, zoom, IndexedDB reload persistence, 0 page errors)
- **Visual Verification**:
  - Host Chrome DevTools remote debugging (`DevToolsActivePort`) was unavailable for the browser subagent; visual UI verification was performed using real Chromium screenshots captured by Playwright (`docs/screenshots/v01-drawing-mvp.png`).
- **Known Limitations / Manual Hardware Pending**:
  - Real active stylus pressure/palm rejection requires manual physical hardware testing (Windows Ink / Surface / iPad / Wacom); simulated Playwright pointer events verify event plumbing only.
- **Verdict**: **PASS** — Proceeding to V0.2 (Notebook & PDF Annotation).

---

## V0.2 — Notebook & PDF Annotation Gate — 2026-12-10 — PASS

- **Commands Executed & Real Results**:
  - `npm run lint`: **PASS** (0 errors)
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test`: **PASS** — 6 test files, 19/19 tests passed (`model`, `geometry`, `lasso-export` including `pdf-lib` annotated PDF round-trip, `db`, `autosave`, `workspace` CRUD/search/SHA-256 asset dedup)
  - `npm run build`: **PASS** (8.00s, local bundled `pdf.worker.min.mjs`)
  - `npm run test:e2e`: **PASS** — 3/3 Chromium E2E tests passed (`phase0-smoke`, `v01-drawing-mvp`, `v02-notebook-pdf`: imported real 2-page PDF, annotated both pages, reloaded browser, verified both PDF pages and editable annotations restored with 0 errors)
- **Visual Verification**: Inspected `docs/screenshots/v02-notebook-pdf.png` — single-row floating ink pill, collapsible Pages (3) panel with drag handles & page settings, clean PDF background + Lime ink overlay.
- **Verdict**: **PASS** — Proceeding to V0.3 (Engineering Canvas).

---

## V0.3 — Engineering Canvas Gate — 2026-12-10 — PASS

- **Commands Executed & Real Results**:
  - `npm run lint`: **PASS** (0 errors)
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test`: **PASS** — 7 test files, 23/23 tests passed (including live port-connector tracking, RBush spatial index, align/distribute, DOMPurify SVG XSS stripping, all 14 Zod-validated templates, and deterministic ELK layout)
  - `npm run build`: **PASS** (code-split lazy `elk.bundled-*.js` chunk)
  - `npm run test:e2e`: **PASS** — 4/4 Chromium E2E tests passed (`phase0-smoke`, `v01-drawing-mvp`, `v02-notebook-pdf`, `v03-engineering-canvas`: System Architecture template insert, ELK Preview -> Apply -> Undo, Kubernetes engineering icon insert, Minimap & Export SVG check, 0 errors)
- **Visual Verification**: Inspected `docs/screenshots/v03-engineering-canvas.png` — Eraser-inspired dark floating vertical left rail, System Architecture nodes + elbow connectors + cylinder DB, Right Inspector, and live Minimap rendering cleanly.
- **Verdict**: **PASS** — Proceeding to V0.4 (Code Diagrams & Technical Documentation).

---

## V0.4 — Code Diagrams & Technical Documentation Gate — 2026-12-10 — PASS

- **Commands Executed & Real Results**:
  - `npm run lint`: **PASS** (0 errors, 0 warnings)
  - `npm run typecheck`: **PASS** (0 errors)
  - `npm test`: **PASS** — 8 test files, 27/27 tests passed (including all 8 engineering doc templates, Markdown <-> safe HTML codec & unsafe URL blocking, Mermaid samples & deterministic flowchart-to-freeform converter, and portable Markdown+SVG ZIP export)
  - `npm run build`: **PASS** (lazy code-split chunks for Mermaid diagrams, CodeMirror 6, and ELK)
  - `npm run test:e2e`: **PASS** — 5/5 Chromium E2E tests passed (`phase0-smoke`, `v01-drawing-mvp`, `v02-notebook-pdf`, `v03-engineering-canvas`, `v04-code-diagrams-docs`: Mermaid Flowchart rendering, invalid-syntax error recovery retaining last valid SVG, Sequence diagram save, live stable-ID doc embed + live update on edit, reload fidelity, 0 errors)
- **Visual Verification**: Inspected `docs/screenshots/v04-code-diagrams-docs.png` and applied high-contrast `#f8fafc` preview surface + crisp Tiptap heading/list/table typography tokens.
- **Verdict**: **PASS** — Proceeding to V0.5 (Offline Release).
