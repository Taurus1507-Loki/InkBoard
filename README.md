# InkBoard Studio

**InkBoard Studio** (configurable working name) is a **local-first, non-AI** web application / PWA combining:
- A **handwritten digital notebook** with vector ink tools, paper templates, and PDF annotation,
- An **infinite engineering whiteboard** for system architecture and vector diagramming,
- A **deterministic diagram-as-code** workspace (Mermaid + CodeMirror), and
- A **technical Markdown documentation** editor (Tiptap) with live stable-ID diagram embeds.

> **Core Guarantees**:
> - **Zero AI**: No LLMs, AI APIs, OCR, AI-generated diagrams, embeddings, or AI subscriptions.
> - **Local-First & Free**: Works offline without an account, API keys, or paid cloud services.
> - **Editable Data**: Ink, diagrams, annotations, and documents are stored as structured versioned data in IndexedDB, never flattened screenshots.

---

## Project Status

- **Current Stage**: **Phase 0 -> V0.1 -> V0.2 -> V0.3 -> V0.4 -> V0.5 (Offline PWA Release)** implemented and verified locally.
- **Upcoming**: **V1.0 (Opt-In Cloud Release)** & **V1.1+ (Advanced Options)** — awaiting explicit external cloud provider credentials and hosting approval before provisioning any cloud services.

---

## Project Documentation

| File | Purpose |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Permanent engineering rules & agent constraints |
| [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md) | Complete extracted master product specification |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | System architecture, canonical data model, storage, security & ADRs |
| [`ROADMAP.md`](ROADMAP.md) | Version-wise implementation roadmap & release gates |
| [`TASKS.md`](TASKS.md) | Live task checklist (pending & completed) |
| [`TESTING.md`](TESTING.md) | Testing matrix, verification strategy & benchmark criteria |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |
| [`docs/DEPENDENCIES_AND_LICENSES.md`](docs/DEPENDENCIES_AND_LICENSES.md) | Audited open-source dependency plan & licenses |
| [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) | Executed quality-gate logs & verification evidence |

---

## Prerequisites (Windows)

- **Node.js**: v20+ LTS or v24+ (verified on `v24.14.1`)
- **npm**: v10+ (verified on `11.11.0`)
- **Git**: v2.40+ (verified on `2.54.0`)

---

## Development Commands (Available Once Phase 0 Scaffold Is Installed)

```powershell
# Install dependencies
npm install

# Run local development server
npm run dev

# Quality gates
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```
