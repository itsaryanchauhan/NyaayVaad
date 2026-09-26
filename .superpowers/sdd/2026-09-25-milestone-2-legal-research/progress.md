# SDD ledger — plan: docs/superpowers/plans/2026-09-25-milestone-2-legal-research.md

Setup: baseline 11 files / 38 tests passed under Node 22 before product changes.
Setup ruling: the workspace has no Git metadata, so worktree creation, task briefs generated from commits, commits, and commit-range review packages are unavailable. Execute in the user-specified directory, use this ledger plus focused RED/GREEN test output, and perform a final source review. Cost if wrong: changes lack Git isolation and rollback history.
Pre-flight Task 1 -> Task 3: embedding model and dimension configuration feed the fixed vector schema; both use the shared 384 constant and a migration consistency test.
Pre-flight Task 2 -> Tasks 4/5/10/12: domain statuses feed repositories, orchestration, and UI; use one `CaseStatusValue` union and generated Prisma enum mapping.
Pre-flight Task 3 -> Tasks 4/9/10: database relations feed job, corpus, and orchestration repositories; schema names in repository contracts must match generated Prisma names.
Pre-flight Task 4 -> Tasks 5/10: repository lease operations feed job and orchestration services; all terminal writes require the claim lease token.
Pre-flight Task 6 -> Task 10: query service produces strict ResearchPlan consumed and persisted by orchestration.
Pre-flight Tasks 7/8/9 -> Task 10: provider, normalized chunks, embeddings, and typed vector retrieval are the orchestration dependencies; no provider or raw SQL types cross those boundaries.
Pre-flight Tasks 10/11 -> Task 12: API research view is the only UI contract; raw corpus and embeddings are never returned.

Task 1: complete (RED: 5 expected environment-contract failures; GREEN: 8/8 env tests passed; installed Cheerio and Transformers.js). npm reported four high-severity transitive advisories for later audit; no force upgrade was applied.
Task 2: complete (RED: missing research domain and RESEARCH_COMPLETE overwritten as READY; GREEN: 16/16 domain/profile tests passed). CaseProfile maintenance now preserves every research lifecycle state.
Task 3: Ruling: canonical chunks are immutable and versioned by document content hash; content refresh deactivates rather than deletes old chunks so evidence held by other cases remains traceable. Cost if wrong: additional corpus storage and version-aware uniqueness/query predicates.
Task 3: Ruling: migration behavior will be tested by executing the migration and vector queries against PostgreSQL instead of grepping SQL source, following the test quality rule that behavior—not source text—is the contract. Cost if wrong: migration defects are discovered at the database verification task rather than by a fast unit test.
Task 3: complete (Prisma schema valid; Prisma Client generated; TypeScript passed; 8/8 focused state tests passed). Migration includes pgvector, normalized research/corpus/evidence models, constraints, owner-following RLS, and default-deny corpus RLS.
Task 4: Ruling: Prisma atomic-claim and lease SQL behavior will be exercised against real local PostgreSQL in Task 13; service tests use the repository protocol rather than a mock Prisma transaction graph. Cost if wrong: database-specific race/constraint defects are caught later in the integration gate.
Task 4: complete (owner-scoped start/get, conditional PENDING claim, lease-token renewal, failed retry, stranded pending recovery, and stale RUNNING recovery implemented; TypeScript passed).
Task 5: complete (RED: missing job service; GREEN: 6/6 job-state tests passed, including one-winner duplicate claim, stale recovery, retry, readiness, cross-user hiding, and live-lease conflict).
Task 6: complete (RED: missing query service; GREEN: 2/2 query tests passed and TypeScript passed). Case data is serialized outside system instructions and provider output is reparsed with the strict plan schema.
Task 7: complete (RED: three missing legal modules; GREEN: 12/12 provider/normalization/deduplication tests passed and TypeScript passed). Covers empty search, 429 retry, timeout, malformed payload, fetch failure, fixed-origin/id safety, HTML normalization, and provider-first metadata merge.
Task 8: complete (RED: missing chunker and embedding adapter; GREEN: 7/7 focused tests passed and TypeScript passed). Chunking is deterministic/paragraph-aware with bounded overlap, and BGE vectors are prefixed appropriately, normalized, finite, and exactly 384-dimensional.

Task 9: complete. Canonical corpus persistence uses provider identity, conservative metadata merging, owner-scoped case relations, immutable chunk versions, and one parameterized pgvector repository boundary. Real PostgreSQL tests cover uniqueness, cascades, RLS, cosine ordering, ownership, and non-public exclusion.

Task 10: complete. `LegalResearchService.runJob(jobId)` is independently callable, atomically claimed, lease-aware, idempotent, tolerant of partial document failure, and persists source-traceable evidence. A real-database flow reached `RESEARCH_COMPLETE`.

Task 11: complete. Thin authenticated start/status/retry routes use `after()` only as a trigger. Reposting start re-triggers pending work and recovers stale running work.

Task 12: complete. The case workspace shows ready, pending, running, failure/retry, and completion/result-summary states without exposing raw HTML, prompts, or vectors.

Task 13: complete. Documentation is updated. Prisma validation/generation, TypeScript, lint, 90 tests (87 normal plus 3 opt-in integrations), actual migrations, real pgvector retrieval, actual local BGE generation, production build, and startup/HTTP probes were executed successfully. No Indian Kanoon token was available, so the provider was verified with mocks rather than a real request.
