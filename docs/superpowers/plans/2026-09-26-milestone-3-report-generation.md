# Milestone 3 Citation-Grounded Report Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert an owned case's completed persisted research evidence into a durable, independently verified, versioned legal-information report with inspectable citations and an authenticated deterministic PDF.

**Architecture:** PostgreSQL owns report jobs, attempts, leases, evidence snapshots, verified reports, claims, and citations. `after()` only triggers independently callable idempotent orchestration. Provider-neutral Gemini adapters receive bounded application-level evidence, verification runs in separate calls, React/PDF render only persisted verified content.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7, PostgreSQL, Zod 4, Gemini generateContent JSON schema API, PDFKit, Noto Unicode fonts, Vitest.

**Spec:** `docs/superpowers/specs/2026-09-26-milestone-3-report-generation-design.md`

## Global Constraints

- Preserve all 90 Milestone 1/2 tests (87 normal plus 3 opt-in integrations in the current baseline).
- Never search, retrieve, embed, or invoke pgvector during report generation.
- Report-job state and leases are durable truth; `after()` is only a trigger.
- Only atomic claim sets `GENERATING_REPORT`; completion/failure require the lease token.
- Raw Gemini output is never authoritative or rendered.
- Every completed substantive claim is supported and traceable to the exact generation snapshot.
- Gemini supplies evidence ids only; source metadata and URLs come from persisted documents.
- Previous reports remain immutable and survive failed regeneration.
- PDF generation uses persisted verified report data and never calls Gemini.
- No Redis, BullMQ, worker service, new research, public files, or future product features.
- This workspace has no Git metadata, so commit steps are focused green verification checkpoints.

## Review Focus

- Duplicate/stale workers cannot perform or commit duplicate provider work.
- Attempt evidence is a stable allow-list for every claim and citation.
- Unsupported/invalid claims cannot enter a completed report.
- A failed regeneration cannot replace the latest successful version.
- Report and PDF reads cannot cross case ownership.
- PDF text has no internal evidence ids, prompts, or debug data.

---

### Task 1: Dependencies and server environment contract

**Files:** `package.json`, `.env.example`, `src/lib/env/server.ts`, `src/lib/env/server.test.ts`

**Produces:** validated report provider/model, timeout, lease, evidence-budget, and one-repair configuration; PDF runtime dependencies.

- [ ] Add failing environment tests for valid defaults, missing Gemini secret/model, invalid evidence limits, and repair count above one.
- [ ] Run the focused test and observe RED.
- [ ] Add `pdfkit`, its types, and bundled Noto font dependencies; extend the strict Zod server environment.
- [ ] Run the focused test GREEN and record dependency versions.

### Task 2: Report domain schemas and state preservation

**Files:** create `src/domain/report.ts`, `src/domain/report.test.ts`; modify `src/domain/case-profile.ts`, profile service tests.

**Produces:** strict structured report/verification schemas, lifecycle types/rules, provider failure categories, and profile status preservation.

- [ ] Write failing tests for valid report, dangling/duplicate ids, legal claims without evidence, invalid quote links, missing required sections, malformed verifier output, and report-status preservation.
- [ ] Observe RED.
- [ ] Implement strict schemas/refinements and status helpers.
- [ ] Run domain/profile tests GREEN.

### Task 3: Prisma schema, migration, constraints, and RLS contract

**Files:** modify `prisma/schema.prisma`; create `prisma/migrations/20260926000000_milestone_3_reports/migration.sql`; create/update migration contract tests.

**Produces:** report enums/models, indexes/constraints, owner-following RLS, default-deny joins to corpus, and generated client.

- [ ] Write failing migration-contract assertions for report statuses, attempt/evidence uniqueness, immutable provenance foreign keys, current-version uniqueness, lease checks, and RLS.
- [ ] Observe RED.
- [ ] Add schema/models and hand-authored SQL migration.
- [ ] Generate Prisma client, validate schema, and run contract tests GREEN.

### Task 4: Repository contracts and durable report job repository

**Files:** modify `src/repositories/contracts.ts`; create `src/repositories/prisma/report-repository.ts` and tests.

**Produces:** owner-scoped start/read/retry/recover/regenerate, atomic claim/renew/fail/complete, attempt evidence recording, report reads, and PDF-view reads.

- [ ] Write transaction-shaped repository tests for not-ready/cross-user denial, idempotent start, conditional claim, lease-token guards, stale recovery, and explicit regeneration.
- [ ] Observe RED.
- [ ] Implement short-transaction Prisma operations without external calls.
- [ ] Verify focused repository tests GREEN.

### Task 5: Evidence preparation and profile provenance

**Files:** create `src/services/evidence-preparation-service.ts` and tests; add canonical hashing helper if needed.

**Produces:** deterministic bounded/diverse `ReportGenerationInput` plus persisted attempt snapshot rows.

- [ ] Write failing tests for stable selection, character/item budgets, no partial chunks, per-document cap, diverse first pass, broken trace rejection, foreign evidence rejection, and deterministic profile/snapshot hash.
- [ ] Observe RED.
- [ ] Implement whole-chunk selection and stable `E1...En` assignment.
- [ ] Run focused tests GREEN.

### Task 6: Gemini prompts and provider adapters

**Files:** create provider interfaces, `src/ai/prompts/legal-report.ts`, `src/ai/prompts/claim-verification.ts`, Gemini client/adapters, and tests.

**Produces:** provider-neutral generation/verification calls, JSON-schema constrained responses, validated usage, timeout/retry, and safe normalized errors.

- [ ] Write mocked-fetch tests for valid structured responses, separate verification request, malformed JSON/schema, invented/missing ids passing only to later validation, timeout, 429, auth, and unavailable errors.
- [ ] Observe RED.
- [ ] Implement fixed-origin server-only Gemini HTTP adapter and dedicated prompts.
- [ ] Verify adapter tests GREEN.

### Task 7: Claim verification and citation resolution

**Files:** create `src/services/claim-verification-service.ts`, `src/services/citation-service.ts`, and tests.

**Produces:** deterministic reference/source/quote gates, independent semantic verification, supported-only normalized result, and human citation numbering.

- [ ] Write failing tests for supported/partial/unsupported, invalid/out-of-context evidence, cross-result evidence, exact quote match/mismatch, verifier-invented ids, same-document citation deduplication, and trusted persisted URL resolution.
- [ ] Observe RED.
- [ ] Implement verification pipeline and citation view builder.
- [ ] Run focused tests GREEN.

### Task 8: Legal report orchestration and bounded repair

**Files:** create `src/services/legal-report-service.ts` and tests; update container/logger.

**Produces:** independently callable `runJob`, lease renewal, generate-verify-repair flow, completion gate, version persistence, and safe failures.

- [ ] Write failing service tests for readiness, duplicate invocation zero provider calls, stale recovery, provider failure, malformed output, repair once, repair-limit failure, successful completion, version increment, failed regeneration preserving current report, and PDF-independent completion.
- [ ] Observe RED.
- [ ] Implement orchestration using repository/provider interfaces and structured stage logs.
- [ ] Run focused orchestration tests GREEN.

### Task 9: Report APIs and best-effort triggers

**Files:** create report GET/POST, retry, recover, regenerate, and PDF route handlers plus tests; update safe error mapping if needed.

**Produces:** thin authenticated owner-scoped 202 triggers and safe reads/download boundary.

- [ ] Write failing route/service-boundary tests for auth, id validation, ownership, invalid lifecycle, duplicate start, and cross-user PDF denial.
- [ ] Observe RED.
- [ ] Implement handlers using existing auth/response conventions and `after()` only as trigger.
- [ ] Run focused route tests GREEN.

### Task 10: Persisted report view and deterministic PDF renderer

**Files:** create report-view DTO/mapper, `src/reports/pdf-report-renderer.ts`, bundled-font wiring, and tests.

**Produces:** safe structured UI/PDF view, first-appearance citations, disclaimer, and readable PDF bytes.

- [ ] Write failing tests that parse generated PDF and assert title/version/sections/sources/disclaimer while excluding `E17`, prompts, and debug data.
- [ ] Observe RED.
- [ ] Implement pagination, Unicode font, headings, claim citation markers, and source list.
- [ ] Generate and parse a real PDF in tests; verify focused tests GREEN.

### Task 11: Report UI and case workspace integration

**Files:** create report panel/page/components; modify case workspace/page/research panel as narrowly needed; add component tests where current harness supports behavior.

**Produces:** queued/generating/verifying/failed/recoverable/complete/stale states, version navigation, citation inspection, regeneration, and authenticated PDF download.

- [ ] Write failing pure/view-model tests for state labels/actions and citation disclosure data.
- [ ] Observe RED.
- [ ] Implement React structured text rendering without raw HTML.
- [ ] Run UI-focused tests and typecheck GREEN.

### Task 12: Database integration, RLS, complete flow, and documentation

**Files:** extend database integration tests; update `README.md` and `.env.example`.

**Produces:** executable migration/RLS/provenance/state-flow evidence and operator documentation.

- [ ] Add opt-in database tests for migration, owner/other-user RLS, direct corpus denial, claim/citation provenance, cascades, duplicate claim, stale recovery, version preservation, and `RESEARCH_COMPLETE -> REPORT_COMPLETE` with mocked providers but real PostgreSQL.
- [ ] Run against disposable PostgreSQL and fix failures.
- [ ] Document architecture, lifecycle, recovery, Gemini setup, evidence/verification policy, PDF behavior, security, and live smoke procedure.
- [ ] Run the entire normal and opt-in suites.

### Task 13: Final verification and whole-change review

- [ ] Run TypeScript, ESLint, complete Vitest, Prisma validate/generate, disposable migration, RLS tests, production build, startup/HTTP smoke, and real PDF smoke.
- [ ] If `GEMINI_API_KEY` and models are present, run one minimal live structured-generation and independent verification smoke; otherwise record exactly that it was not run.
- [ ] Exercise service-layer `RESEARCH_COMPLETE -> REPORT_COMPLETE` against real test-database evidence.
- [ ] Review the full changed surface for ownership, data leakage, unbounded content, and milestone scope.
- [ ] Record exact pass/skip counts and mocked-versus-real boundaries in the execution ledger for the final report.

