# Demo rehearsal — 30 November 2026

Production UI deployment: `dpl_53RMqYC6sn9whnohMQboVs2v7wKs`, READY. The existing `https://nyaayvaad-v2.vercel.app` alias was updated to this deployment. Vercel also reports the project's configured production custom domain `https://nyvar.woodsel.app`.

Fresh application-service rehearsal against the shared database:

- Commercial possession case `31e7d7ca-8575-4f85-a06a-5872c9d1fefe`: report v2 `7aba7156-2cab-4898-9507-e2a6a40652bb`, 26 automated supported claims, eight cited sources, four PDF pages. Confirmed facts explicitly retain unknown rent and unknown notice dispatch/service. An older contradictory fixture was corrected through actual AI chat, then reconfirmed and researched again. Earlier report remains immutable.
- Further-investigation case `e873cfea-99e1-49aa-8d35-9afaf6ed9588`: initial report v1 `a5639b56-fdb6-47fd-bf40-9ebb0487ca97`, 16 automated supported claims, four sources, three PDF pages. The final validated v3 is documented below. Facts distinguish the 2015 camera damage from the 2013 theft.

Intake, confirmation, fresh research and report generation used real configured providers, not seeded report text. Initial tenancy generation failed support checks; the retry passed. Service runs execute locally against the shared database and are distinguished from Vercel execution.

Signed-in deployed browser checks passed: dashboard and title search; case workspace; progress indicator; report pages and version history; citation clicks expand exact supporting disclosures; authenticated PDF download for both cases. Download sizes were 19,841 bytes for tenancy v2 and 18,083 bytes for theft v1. Reports and the case workspace fit a 390px mobile viewport without horizontal overflow. PDFs were rendered to inspect source wrapping, page footers and layout.

A separate deployed API regeneration of the theft report was accepted with HTTP 202 but failed in GENERATION with PROVIDER_MALFORMED_RESPONSE. The prior report remained readable and downloadable. This is evidence that an arbitrary fresh provider run is not guaranteed even when corpus coverage is sufficient. The retry completed and published v2, which exposed the factual discrepancy documented below.

UI fixes include readable landing/auth copy, explicit collection limits, dashboard search/filter/next actions, stage guidance, directly opening citation excerpts, and consistent India-time case dates. Signup rate limits and restricted email delivery now get actionable messages instead of suggesting another email. Profile instructions explicitly withdraw an earlier value when a user corrects it to unknown.

Validation: 373 tests passed, 18 opt-in tests skipped; lint and production build passed. Read-only review caught a date-hydration mismatch and a stray technical label; both were fixed. Existing opt-in integrations were not all rerun.

Broad public-launch readiness is not established: signup delivery to arbitrary visitors, provider capacity, legal correctness and unfamiliar-case coverage still require validation. Automated support checks are not a professional legal review.


## Chronology regression found during hosted rehearsal

The hosted retry produced version 2 with 18 supported-by-model claims, but manual PDF inspection found that a CASE_PROFILE sentence added April to the user's March-only account. The independent model had accepted partial factual agreement. Version 2 must not be used as the demo's validated factual record.

A deterministic pre-verification guard now rejects English named months absent from the claim's cited profile fields. It recognizes common month aliases and numeric dates, and leaves legal-authority chronology to the semantic verifier. The generation prompt also explicitly prohibits importing chronology or other client facts from precedent narratives. Tests reproduce the accepted-by-model failure and verify that this guard rejects it before calling the model. This is a bounded guard, not a complete factual-correctness proof.

The earlier correct version 1 remains available, and a corrected new version is being generated with the guard. Hosted execution success is recorded separately from factual correctness; neither a completed job nor an automated SUPPORTED label alone established that the April addition was accurate.


## Final corrected result

Corrected theft report v3 `f8c00ec9-a1e0-43ab-b571-8f7664632275` completed through local application services with the new guard: 19 claims passed automated checks, five cited sources, three PDF pages. Its FACTS section preserves March-only CCTV chronology, the 2013 theft, unknown police response and the user's available documents. All three pages were rendered and inspected. The v3 report was opened on the deployed site and its PDF downloaded. The demo walkthrough now pins tenancy v2 and theft v3 so later generation cannot silently change the presented versions.

Chronology guard is live in deployment `dpl_53RMqYC6sn9whnohMQboVs2v7wKs`, with both the project's production domain and original Vercel alias updated. Code checks: 373 tests passed, 18 skipped; lint, typecheck, production build and diff whitespace checks passed. Hosted generation itself completed on retry before the chronology fix; the final corrected v3 generation ran locally against the shared database. These distinctions remain relevant to reliability claims.
