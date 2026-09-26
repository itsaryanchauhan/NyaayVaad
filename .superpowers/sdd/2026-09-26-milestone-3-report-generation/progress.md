# SDD ledger — plan: docs/superpowers/plans/2026-09-26-milestone-3-report-generation.md

Baseline: `npm run test:run` passed 87 tests with 3 opt-in integration tests skipped (90 total).

Workspace ruling: this directory is not a Git repository, so worktrees, commits, task-start, task-done, and git review packages are unavailable. Focused RED/GREEN runs and this ledger are the durable checkpoints.

Pre-flight interfaces:
- Tasks 1-3 produce environment, domain, and Prisma types consumed by Tasks 4-13; the specification is authoritative for names and invariants.
- Task 4 repository operations are consumed by Tasks 5, 8-10; ownership and lease guards stay in the repository boundary.
- Task 5 produces the exact attempt evidence allow-list consumed by Tasks 6-8.
- Task 6 provider outputs are untrusted inputs consumed by Task 7 verification.
- Task 7 produces supported-only content consumed by Task 8 persistence and Task 10 rendering.
- Task 8 completion produces immutable report versions consumed by API, UI, and PDF tasks.

Task 1: complete (RED: 5 intended failures; GREEN: 12/12 env tests). Installed pdfkit 0.20.2, @types/pdfkit 0.17.6, and @fontsource/noto-sans-devanagari 5.3.0. Verification uses Node 22 from `/opt/homebrew/opt/node@22/bin` because the login-shell default is Node 20.

Task 2: complete (RED: missing report domain module; GREEN: 18/18 report/research/profile tests). Strict report structure rejects dangling claims, absent evidence, invalid quote links, URLs, HTML, and missing sections; report states are profile-maintenance safe.

Task 3: complete (RED: missing migration; GREEN: 4/4 migration contract tests). Prisma schema validation and client generation passed with an explicit disposable `DIRECT_URL`. Ruling: PDF is on-demand and therefore not a report-job stage; a PDF failure cannot invalidate a verified report.

Task 4: complete. Added the owner-scoped Prisma report repository and explicit report job service with atomic `PENDING -> RUNNING` claims, leases, stale recovery, retries, regenerations, immutable successful versions, and safe previous-report preservation. Real PostgreSQL tests exercise concurrent duplicate claims and stale recovery.

Task 5: complete (6 evidence-preparation tests). Evidence selection is deterministic, bounded by whole chunks and item/character caps, diversified across documents, capped per document, and persisted as the exact generation allow-list with a snapshot hash.

Task 6: complete (5 Gemini-adapter tests). Added provider-neutral generation and verification interfaces plus Gemini REST adapters with strict JSON-schema mode, Zod revalidation, timeouts, rate-limit/auth/provider classification, and usage metadata. No raw provider response is persisted.

Task 7: complete (7 claim-verification tests). The separate verification pass enforces generation-context membership, case/source provenance, exact quote substring checks, verifier evidence-subset checks, and structured supported/partial/unsupported/invalid-reference results.

Task 8: complete (6 orchestration tests plus real database flow). `LegalReportService.runJob(jobId)` is independently callable and idempotent, renews leases between slow stages, reparses provider output at the service boundary, performs at most one repair, reverifies repaired output, and refuses completion with unsupported displayed claims.

Task 9: complete. Added thin authenticated start/read/retry/recover/regenerate routes, safe ID parsing/error mapping, best-effort `after()` triggers, and a server-composed report container. PostgreSQL remains authoritative; recovery is explicit and independently callable.

Task 10: complete. Added structured report panel and report reader with version selection, stale-profile warning, trusted source metadata, citation inspection, and no raw HTML rendering or arbitrary corpus endpoint.

Task 11: complete (2 renderer tests plus 2 PDF-route tests). PDFKit renders the persisted verified report on demand with Noto Latin/Devanagari fonts, report metadata, numbered citations, sources, disclaimer, and no internal evidence IDs. The PDF endpoint performs an owner-scoped lookup before rendering and returns private/no-store responses.

Task 12: complete. README and `.env.example` document lifecycle, provider separation, evidence budgeting, verification policy, versioning, PDF behavior, security/RLS assumptions, live smoke steps, and explicitly deferred work.

Task 13: complete. Final fresh verification on 2026-09-26 used Node 22.23.2 and npm 10.9.8:
- clean disposable PostgreSQL/pgvector database: all three migrations applied successfully, including the finalized deferred provenance constraints;
- complete opt-in Vitest suite: 35 files, 148/148 tests passed (90 prior tests retained; 58 net-new tests);
- actual local `Xenova/bge-small-en-v1.5`: 384-dimensional finite normalized query embedding;
- real PostgreSQL integration: pgvector similarity, report state flow, concurrent claim, stale recovery, immutable regeneration, citation provenance, and non-superuser RLS all passed;
- Prisma Client 7.10.0 generation and schema validation passed;
- TypeScript and ESLint passed;
- Next.js 16.3.5 webpack production build passed;
- production server responded `HTTP/1.1 200 OK` at `/login` on localhost port 3100;
- real PDFKit bytes were generated and parsed in tests, including Devanagari text and citation/disclaimer content;
- no Gemini credential was available, so generation and semantic verification used deterministic mocked providers; no live Gemini claim is made.

Security note: `npm audit --omit=dev` reports four high-severity advisories in Prisma CLI/config transitive packages (`deepmerge-ts`, `mysql2`). The offered automated fix force-downgrades Prisma from 7.10.0 to 6.19.3, so it was not applied as an unsafe breaking change; this remains a disclosed dependency limitation.
