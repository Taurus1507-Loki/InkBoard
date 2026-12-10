export interface EngineeringDocTemplate {
  id: string;
  name: string;
  description: string;
  markdown: string;
}

export const ENGINEERING_DOC_TEMPLATES: EngineeringDocTemplate[] = [
  {
    id: 'doc-tdd',
    name: 'Technical Design Doc',
    description: 'Context, Goals/Non-Goals, Architecture, Data Model, API, Alternatives, Rollout, Risks & Open Questions',
    markdown: `# Technical Design Document

## Context
Summarize the problem space, background constraints, and why this change is needed now.

## Goals & Non-Goals
### Goals
- Deliver a deterministic, local-first workflow with sub-50ms interaction latency.
- Persist canonical versioned data safely in IndexedDB.

### Non-Goals
- No AI services, cloud lock-in, or proprietary binary formats.

## Architecture
Describe system boundaries, core modules, and embed live canvas or Mermaid diagrams below.

## Data Model
| Entity | Primary Key | Notes |
| --- | --- | --- |
| File | id (UUIDv7) | Workspace-scoped document/canvas |
| Page | id (UUIDv7) | Ordered fixed or infinite surface |

## API
Define local repository contracts and optional sync endpoints.

## Alternatives Considered
- Option A: Modular monolith (selected for cohesion and testability).
- Option B: Premature microservices (rejected due to operational overhead).

## Rollout
1. Run lint, typecheck, unit, integration, and E2E gates.
2. Verify offline reload and clean backup restore.

## Risks
- Browser storage eviction on low-disk devices (mitigated via persistent storage request and downloadable backups).

## Open Questions
- [ ] Confirm retention period for soft-deleted binary assets.
`,
  },
  {
    id: 'doc-adr',
    name: 'Architecture Decision Record (ADR)',
    description: 'Status, Context, Decision, Consequences, and Verification criteria',
    markdown: `# ADR-XXX: Decision Title

**Status**: Proposed

## Context
What technical or product forces are driving this architectural decision?

## Decision
State the decision clearly in active voice.

## Consequences
### Positive
- Clear boundaries and deterministic testability.

### Trade-offs
- Document any constraints or migration costs honestly.
`,
  },
  {
    id: 'doc-api',
    name: 'API Design',
    description: 'Authentication, endpoints, schemas, error model, and rate limits',
    markdown: `# API Design Specification

## Overview
Document resource conventions, versioning, and authorization model.

## Endpoints
| Method | Path | Role Required | Description |
| --- | --- | --- | --- |
| GET | /api/v1/files/:id | viewer | Fetch file metadata & latest revision |
| POST | /api/v1/files/:id/revisions | editor | Commit new revision with baseRevisionId |

## Error Handling
Return structured JSON errors with deterministic status codes (400, 401, 403, 409 Conflict).
`,
  },
  {
    id: 'doc-sdi',
    name: 'System Design Interview',
    description: 'Functional/Non-Functional requirements, Back-of-envelope estimates, High-level design & Deep dive',
    markdown: `# System Design Notes

## 1. Functional Requirements
- List core user journeys and constraints.

## 2. Non-Functional Requirements
- Availability, latency targets, durability, and consistency guarantees.

## 3. Capacity Estimation
- Daily active users, QPS, storage growth per year.

## 4. High-Level Architecture & Deep Dive
Embed your architecture whiteboard frame or Mermaid sequence diagram here.
`,
  },
  {
    id: 'doc-db',
    name: 'Database Design',
    description: 'Entities, indexes, partitioning, access policies, and migration plan',
    markdown: `# Database Design

## Schema Overview
List core tables, foreign-key invariants, and schemaVersion strategy.

## Indexing Strategy
- Composite indexes for hot query paths.
- Soft-delete columns for safe retention.

## Migration & Backup Plan
- Forward-only numbered migrations with automated fixture tests.
`,
  },
  {
    id: 'doc-postmortem',
    name: 'Incident Postmortem',
    description: 'Blameless timeline, root cause, impact, and concrete action items',
    markdown: `# Incident Postmortem

## Summary & Impact
- **Severity**: SEV-2
- **Duration**: HH:MM UTC – HH:MM UTC
- **User Impact**: Describe affected workflows objectively.

## Timeline
- 00:00 — Alert triggered.
- 00:15 — Mitigation deployed.

## Root Cause
Describe the underlying technical factor without blame.

## Action Items
- [ ] Add automated regression test covering failure condition.
- [ ] Improve observability and safe fallback handling.
`,
  },
  {
    id: 'doc-project-plan',
    name: 'Project Plan',
    description: 'Milestones, deliverables, dependencies, and release gates',
    markdown: `# Project Plan

## Objective
Define target outcomes and strict scope boundaries.

## Milestones
- [ ] Phase 1: Core implementation & unit tests
- [ ] Phase 2: Integration & browser E2E verification
- [ ] Phase 3: Performance benchmark & documentation sign-off
`,
  },
  {
    id: 'doc-study-notes',
    name: 'Study Notes',
    description: 'Key concepts, formulas, examples, and review checklist',
    markdown: `# Study Notes

## Topic Summary
Capture the central intuition in 2–3 sentences.

## Key Concepts
- **Concept 1**: Concise definition and example.
- **Concept 2**: How it relates to handwritten sketches on the canvas.

## Review Questions
- [ ] Can I explain this concept from first principles without looking at notes?
`,
  },
];
