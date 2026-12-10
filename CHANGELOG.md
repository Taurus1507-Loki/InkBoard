# Changelog — InkBoard Studio

All notable changes to this project will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), aligned with the versioned roadmap in [`ROADMAP.md`](ROADMAP.md).

## [0.0.1] — Phase 0: Foundation & Project Setup (2026-12-10)

### Added
- Extracted complete 11-section master specification from `docs/Codex_Notebook_Eraser_Master_Prompt.docx` into `PRODUCT_SPEC.md` and archived visual references in `docs/reference-notebook.jpg` and `docs/reference-diagram-toolbar.png`.
- Established permanent project documentation (`AGENTS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `TASKS.md`, `TESTING.md`, `README.md`, `docs/DEPENDENCIES_AND_LICENSES.md`, `docs/TEST_REPORT.md`) and persistent Antigravity workspace rules (`.agents/rules/project-standards.md`).
- Scaffolded strict TypeScript + React 19 + Vite 6 + Tailwind CSS 3.4 + Dexie + Zod + Vitest + Playwright toolchain with GitHub Actions CI (`.github/workflows/ci.yml`).
- Added ADR-007 using official `@rollup/wasm-node` and pure-JS Tailwind v3.4 for clean compatibility with Windows Smart App Control.
- Implemented canonical domain data models (`src/core/model/`), Zod schemas, URL scheme validation, Dexie IndexedDB v1 schema (`src/storage/local/db.ts`), local-only sync port (`src/storage/sync/types.ts`), and Charcoal Dark / Clean Light design tokens (`src/styles/tokens.css`).
- Verified Phase 0 gate: `lint`, `typecheck`, `test` (5/5), `build`, and `test:e2e` (Playwright Chromium) passing.
