---
description: Persistent Antigravity workspace rules for InkBoard Studio — enforces non-AI, local-first, phased delivery, testing gates, and project memory maintenance.
---

# InkBoard Studio — Workspace Rules

1. **Read Project Memory First**: At the start of every session, read `AGENTS.md`, `TASKS.md`, and `ROADMAP.md` before proposing or making changes. Refer to `PRODUCT_SPEC.md` and `ARCHITECTURE.md` for canonical requirements and design decisions.
2. **Strict Non-AI Enforcement**: Do not add any AI/LLM/OCR/embedding SDKs, endpoints, prompts, or UI controls to the application. All diagram-as-code rendering and auto-layout must be 100% deterministic.
3. **Local-First & Zero Paid Services**: Keep the app fully usable offline without accounts, API keys, or cloud dependencies through V0.5. Obtain explicit user approval before adding dependencies, cloud infrastructure, paid services, or public deployments.
4. **No Fake Controls or Partial Stubs**: Every shipped UI control must work end-to-end. Do not mark tasks done until implemented, verified in the browser, and passing automated tests.
5. **Phase Gate Discipline**: Complete versions strictly in order (`Phase 0` -> `V0.1` -> `V0.2` -> `V0.3` -> `V0.4` -> `V0.5` -> `V1.0` -> `V1.1+`). Never advance to the next version until all acceptance criteria and test commands (`lint`, `typecheck`, `test`, `build`, `test:e2e`) pass, `docs/TEST_REPORT.md` + `TASKS.md` + `CHANGELOG.md` are updated, a Git checkpoint is created, and the user approves moving forward.
6. **Windows PowerShell Compatibility**: All documented setup, build, and test scripts must work cleanly via `npm` on Windows.
