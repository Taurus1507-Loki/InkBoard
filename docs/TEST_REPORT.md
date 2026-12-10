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
