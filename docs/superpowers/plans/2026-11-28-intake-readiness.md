# Intake readiness correction implementation plan

> Execute inline with superpowers:executing-plans.

Goal: sparse intake must not look mostly complete or become reviewable based on field presence alone.

- [x] Add failing regressions for sparse high-confidence extraction, missing fields, and qualitative panel rendering.
- [x] Cap merged readiness using substantive AI assessment; clarify extraction/intake prompts and pass explicit review eligibility to chat.
- [x] Replace percentages/confidence UI with qualitative states and missing-context guidance; keep confirmation behavior.
- [x] Run focused tests, real sparse/detailed Groq checks, normal suite, lint and build. Review changes and deploy; verify public readiness.

Verification: 295 normal tests passed; 11 opt-in checks skipped in the normal suite. Real Groq sparse → location → detailed intake check passed. Lint and production build passed. Independent reviewer rechecked the merged-profile assessment and stale workflow fixes and reported no remaining actionable findings. Production deployment dpl_5Fj2G8MTQvVUVT3VQVgSvSVXJ5fe reached READY and serves the public alias. Homepage/login HTTP 200; unauthenticated cases API HTTP 401. Existing profile labels update on refresh; semantic scores reassess on the next user turn.
