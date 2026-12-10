---
description: Permanent engineering instructions, architectural constraints, and quality gates for InkBoard Studio.
---

# AGENTS.md — Permanent Project Instructions (InkBoard Studio)

This file governs all AI coding agents and sessions working in this repository across any model. Read this file and check `TASKS.md` and `ROADMAP.md` before making changes.

## 1. Mission & Non-Negotiable Boundaries
- **Product**: **InkBoard Studio** (configurable branding) — a local-first, production-ready digital handwritten notebook, infinite technical whiteboard, diagram-as-code editor, and Markdown documentation workspace.
- **STRICT NO-AI RULE**: Never introduce AI features, LLMs, AI APIs, OCR, AI-generated diagrams, AI assistants, embeddings, vector search, or AI subscriptions into the application. Diagram generation from authored code must be 100% deterministic.
- **LOCAL-FIRST & ZERO PAID SERVICES**: The app must work locally without an account, network connection after installation, or API keys. Never configure paid cloud services, external accounts, or public deployments without explicit user approval.
- **NO MOCKS OR FAKE CONTROLS**: Every visible button/control must perform real work. Never leave core workflows as TODO stubs or fake success handlers. If a capability is unavailable or out of scope for the current version, either omit it until its scheduled phase or disable it clearly and document why.
- **HONESTY & PRESERVATION**: Preserve user data, never overwrite unrelated user changes or reset git history, and never claim tests passed without running them.

## 2. Canonical Project Memory Files
Keep these files synchronized at the end of every milestone:
- `PRODUCT_SPEC.md` — Complete extracted master requirements (never silently drop requirements).
- `ARCHITECTURE.md` — System architecture, canonical data model, rendering/command design, storage/DB schema, security, and ADRs.
- `ROADMAP.md` — Version-wise plan (Phase 0 -> V0.1 -> V0.2 -> V0.3 -> V0.4 -> V0.5 -> V1.0 -> V1.1+) with release gates.
- `TASKS.md` — Live task checklist (pending, in-progress, completed).
- `CHANGELOG.md` — Version history and notable changes.
- `TESTING.md` — Test strategy, testing matrix, and commands.
- `docs/TEST_REPORT.md` — Recorded evidence of executed test gates, screenshots, hardware notes, and known limitations.
- `README.md` — Setup, Windows `npm` commands, and usage guide.

## 3. Architectural & Engineering Standards
- **Stack**: React + TypeScript (`strict: true`) + Vite, Tailwind CSS + accessible primitives, Konva (`react-konva`) for canvas, `perfect-freehand` for ink, Zustand for transient UI state, Dexie/IndexedDB for durable local persistence, Mermaid + CodeMirror for code diagrams, ELK (`elkjs`) for deterministic auto-layout, PDF.js + `pdf-lib` for PDF annotation, Tiptap for Markdown docs, Vitest + Playwright for testing.
- **No Redundant Engines**: Do not install duplicate canvas, state, or persistence engines. Any stack substitution requires an ADR in `ARCHITECTURE.md` (or `docs/`).
- **Decoupled Architecture**:
  - `src/core/` holds pure TypeScript domain models, geometry, command transactions, history, and serialization (zero React/DOM/Konva dependencies).
  - `src/storage/` abstracts IndexedDB/Dexie (and later cloud sync) behind repository interfaces.
  - `src/export/` is decoupled from live canvas rendering.
  - `src/features/` organizes domain modules (`notebooks`, `canvas`, `diagrams`, `documents`, `assets`, `sharing`).
- **Canonical Data Model**: Every persisted object carries a stable `id` and `schemaVersion`. Camera/viewport state is stored separately from content. Transient pointer previews are kept separate from committed state and never persisted.
- **Command-Based Undo/Redo**: Every user mutation (one stroke, one drag, one erase) commits as a single reversible command transaction in bounded history.
- **Security**: Sanitize all Markdown, HTML, and SVG. Restrict URL schemes. Validate all external imports with runtime schemas (Zod). Never execute user code or SQL. Reject path traversal and zip-bomb archive expansion. Never commit secrets.

## 4. Visual & UX Standards
- Default theme: **Charcoal dark canvas** with **amber** and **lime** ink presets and a **blue-accent** toolbar.
- Also provide a clean **light theme** with semantic CSS design tokens (colors, spacing, typography).
- Support mouse, touch, and active stylus via Pointer Events (`pointercapture`, `getCoalescedEvents`, `requestAnimationFrame`, best-effort palm rejection with explicit finger-drawing toggle).
- Accessible controls: visible focus rings, ARIA labels, keyboard navigation, tooltips, shortcut help, and `prefers-reduced-motion` support.

## 5. Development Workflow & Phase Gates
1. Work strictly in roadmap order: **Phase 0 -> V0.1 -> V0.2 -> V0.3 -> V0.4 -> V0.5 -> V1.0 -> V1.1+**.
2. Ask for explicit user approval before:
   - Installing new dependencies,
   - Advancing to the next version after a gate passes,
   - Running destructive actions or activating paid/cloud/public resources.
3. For every version gate, execute and record real results in `docs/TEST_REPORT.md`:
   - `npm run lint`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npm run test:e2e`
   - Live browser verification (interactive UI smoke test)
4. Update `TASKS.md`, `CHANGELOG.md`, `README.md`, and create a clean Git checkpoint commit only after the gate passes.
5. Never mark any task or feature complete until implemented AND verified by tests.
