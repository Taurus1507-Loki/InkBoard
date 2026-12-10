# Testing Strategy & Quality Gates — InkBoard Studio

> **Golden Rule**: Never mark a feature complete or claim a test passed without actually executing it and recording real outcomes in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

---

## 1. Standard Verification Commands

Every release gate runs all five automated verification scripts (defined in `package.json` starting in Phase 0) plus live browser verification:

```powershell
npm run lint        # ESLint static analysis (zero errors)
npm run typecheck   # tsc --noEmit (strict TypeScript, zero errors)
npm test            # Vitest unit & integration test suite
npm run build       # Production Vite build verification
npm run test:e2e    # Playwright end-to-end browser test suite
```

---

## 2. Testing Matrix

### A. Unit Tests (Vitest — `src/tests/unit/`)
Pure TypeScript tests targeting `src/core/`:
- **Viewport Transforms**: screen-to-world and world-to-screen round-trips, zoom-to-cursor invariance, DPR clamping, bounds culling.
- **Stroke Engine**: deterministic `perfect-freehand` output for ballpoint, fountain, pencil, marker, highlighter; mouse pressure fallback; straight-line constraint.
- **Partial Stroke Erase**: splitting a single stroke into 2+ segments, preserving original tool/style/layer, edge cuts, full-stroke removal.
- **Command History**: execute/undo/redo for add, move, scale, rotate, recolor, lock, erase, batch commands, bounded history eviction, and cross-page undo policy.
- **Connectors (V0.3+)**: port attachment coordinates, straight/elbow/curved routing, automatic update on node move/resize, fallback endpoints.
- **Serialization & Validation**: Zod schema acceptance/rejection, corrupt payload handling, versioned schema migration upgraders.
- **Security Utilities**: URL scheme validation, SVG/HTML sanitization, archive path-traversal & size-cap rejection.

### B. Integration Tests (Vitest + `fake-indexeddb` / `jsdom` — `src/tests/integration/`)
- **Local Persistence**: Dexie CRUD, debounced autosave, safe-boundary flush, reload hydration, camera state isolation from content, quota/transaction error recovery, schema migration from previous versions.
- **Export Pipeline (V0.2+)**: PNG/SVG/PDF generation, actual content bounds calculation, native JSON/zip bundle round-trip.
- **PDF Annotation (V0.2+)**: PDF byte retention separate from editable overlay annotations, annotated PDF export integrity.
- **Diagram-as-Code & Docs (V0.4+)**: Mermaid rendering + SVG sanitization, last-valid-preview retention on syntax error, Tiptap Markdown import/export subset & lossy warnings, stable-ID live embed updates.

### C. End-to-End Tests (Playwright — `e2e/`)
Automated Chromium browser tests verifying real user workflows:
- **Phase 0**: App loads cleanly, routes render without console errors, Dark/Light theme toggle persists.
- **V0.1**: Draw strokes with mouse and simulated touch, switch presets/colors/widths, whole-stroke & partial erase, undo/redo, zoom/pan, select/move/recolor/delete, reload page and assert zero ink loss.
- **V0.2**: Create workspace/notebook, add/reorder/delete pages, switch paper templates, lasso select, insert text/image, import multi-page PDF, annotate multiple pages, reload and verify editable annotations persist, export annotated PDF, toggle teaching/presentation mode.
- **V0.3**: Create architecture diagram with engineering icons & shapes, attach connectors to ports, drag/resize nodes verifying attached connectors follow, group/align/snap, run ELK auto-layout + undo, export PNG/SVG.
- **V0.4**: Create flowchart/ERD/sequence Mermaid diagrams, edit code verifying live embed update inside Tiptap doc, introduce syntax error verifying last valid render remains, export portable Markdown+assets zip and verify reload fidelity.
- **V0.5**: Service worker offline mode reload, interrupted-write recovery, full workspace backup export and clean restore in a fresh browser context, keyboard/accessibility checks.
- **V1.0 (Cloud)**: Auth flows, cross-account RLS isolation, share link scoping & revocation, concurrent edit conflict detection & recoverable copy creation.

### D. Interactive Browser Verification (Every Phase)
Before closing any version, launch the local dev/preview server and inspect the live running app in the browser agent to verify:
- Visual polish (Charcoal Dark default theme with amber/lime ink presets and blue-accent toolbar; Clean Light theme).
- Zero broken buttons, zero uncaught console errors, responsive layout without tiny touch targets.
- Capture verification screenshots for `docs/TEST_REPORT.md`.

### E. Manual Hardware & Cross-Browser Matrix (Documented Honestly)
Simulated Playwright input **does not prove real hardware stylus/palm support**. For real-device sign-off, test manually and record device specs in `docs/TEST_REPORT.md`:
- Active stylus pressure curves & tilt/coalesced smoothness (Windows Ink / Surface / Wacom / iPad Pencil).
- Palm rejection behavior vs. Finger Drawing toggle.
- Two-finger pinch-zoom & pan on touchscreen.
- Cross-browser PDF/PNG/SVG export inspection (Edge, Chrome, Firefox, Safari).

### F. Performance Benchmarks (V0.5 Gate — Measured, Never Invented)
Record exact CPU, RAM, OS, browser version, and measured results for:
1. Live ink frame timing at 60 Hz (target: <=16.6 ms average frame, 0 long tasks >50 ms during drawing).
2. Pan/zoom FPS with **2,000 simple vector objects** + **10,000 stroke points**.
3. Cold load time & IndexedDB reload time for multi-page notebooks.

---

## 3. Reporting Format (`docs/TEST_REPORT.md`)
Each phase appends a timestamped entry containing:
1. Environment & hardware details.
2. Exact commands executed and real pass/fail output summaries.
3. Files created/modified.
4. Screenshots or browser verification notes.
5. Known limitations & manual hardware checks pending.
6. Explicit gate verdict (`PASS` / `FAIL`) and next phase readiness.
