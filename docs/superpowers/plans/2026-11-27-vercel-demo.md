# Vercel Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Publish v2 on Vercel and verify two synthetic cases through report and PDF.

**Architecture:** Existing Supabase persistence and auth, preloaded public corpus, local BGE query inference, Groq intake, Gemini generation and verification. Preserve application ownership and evidence boundaries.

**Tech Stack:** Node 22, Next.js 16.3.5, Prisma 7, PostgreSQL/pgvector, Transformers.js.

**Spec:** docs/superpowers/specs/2026-11-27-vercel-demo-design.md (approved by user).

## Global Constraints
- Existing Vercel account; no plan purchase.
- Secrets stay outside source control.
- Two synthetic examples must use authentic source documents.
- No weakening of auth or report verification.

## Review Focus
- Clean install lacks generated Prisma client: verify build generates it.
- Serverless code cannot write to node_modules: exercise temporary cache selection.
- PDF fonts absent from file tracing: inspect production trace for all four fonts.
- Background work may exceed defaults: explicitly configure 300-second functions.
- Stored corpus may be empty: inspect coverage before choosing demonstration prompts.

## Task 1: Make the deployment portable
Files: package.json, next.config.ts, vercel.json, src/ai/embeddings/transformers-js-embedding-provider.ts, src/ai/embeddings/embedding-provider.test.ts.
- [x] Add a failing provider test that verifies Vercel inference passes a writable temporary cache to Transformers; local inference retains default cache behavior.
- [x] Set the optional pipeline cache_dir under node:os tmpdir only on Vercel; keep the existing injection seam.
- [x] Generate Prisma in the build command. Add PDF font tracing and 300-second Vercel API function duration.
- [x] Run targeted tests, typecheck, lint, full tests, real model test, and production build. Inspect font trace entries.

## Task 2: Prepare and deploy
Files: README.md plus ignored corpus-private files only if additional ingestion is needed.
- [x] Wait for user Vercel authorization and Supabase restoration; inspect applied migrations, document metadata and vector counts using read-only SQL.
- [x] Choose two synthetic scenarios matching actual coverage; use existing ingestion CLI if authentic additional documents are required.
- [x] Link a Vercel project, configure production secrets without printing them, and deploy.
- [x] Verify public homepage, auth, intake, confirmation, research, report, citations, PDF, and persistence for each example. Record only synthetic demo data and actual source links in demo instructions.
- [x] Deliver URL and copyable demo walkthrough; explicitly identify any remaining external blocker.

## Execution notes
- Vercel account authorized; project `nyaayvaad-v2` created on Hobby with Node 22 and Fluid compute.
- Supabase restored; six migrations applied, no pending migrations. Two older failed migration attempts are marked rolled back.
- Corpus verified: five PUBLIC/INGESTED documents; all 105 active chunks have BGE vectors.
- Direct hostname is unreachable from this local network; verified session-mode pooler on port 5432 and updated the ignored local migration URL plus hosting secret.
- Verification: 270 standard tests passed, eight integration tests skipped; actual BGE inference passed separately; lint/typecheck/build passed; all four PDF fonts appear in the trace.
- Read-only review found no actionable code defects.
- Initial remote build succeeded but deployment hit the 12-function Hobby limit. Local Vercel build emits five real functions. Linux ONNX installer defaults to downloading CUDA libraries; configured production `ONNXRUNTIME_NODE_INSTALL=skip` and started a clean redeployment. This diagnosis remains subject to deployment verification.
- Existing-account browser sign-in is pending; synthetic scenario prompts are in `docs/demo-walkthrough.md`, not yet end-to-end verified.
- Deployment is live at https://nyaayvaad-v2.vercel.app. Public homepage/login 200; protected APIs401. ONNX GPU download disabled to keep function grouping within Hobby limits.
- Production PDF import crash fixed by lazy-loading and externalizing pdf-parse; upload trace now includes canvas/native bindings and worker. Isolated traced extraction passed.
- Full signed-in demo verification remains pending user sign-in. No UI redesign undertaken.

## Final outcome
- Both saved synthetic cases completed intake, confirmation, preloaded corpus research, independently verified reports, source inspection, authenticated PDF download, and persistence checks.
- Tenancy: current report v2, 7 supported claims. Theft: report v1, 8 supported claims.
- Final deployment dpl_4vkmLmXe13igdEHMMArFEwZfCedq is READY; final downloaded PDFs have correct two-page pagination and footer clearance.
- Tests:287standard pass;2livegrounding checks pass;lint/build pass. Supabase callbacks verifiedsaved;owner sign-in works. Public self-service signup still requires custom SMTP beyond Supabase built-in sender restrictions.
- Minimal presentation fixes: exhaustive case status labels and PDF pagination. No general UI redesign was performed.
