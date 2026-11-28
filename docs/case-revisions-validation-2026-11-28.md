# Case revisions validation — 28 November 2026

Chat restoration now reads the authoritative owner-scoped transcript on mount and pageshow. It merges messages sent during the read and restores profile, research and report state without allowing older snapshots or unmounted pollers to overwrite newer edits.

A material profile change reopens INTAKE, clears confirmation, invalidates current research and cancels pending/running work. The user confirms the revised profile, starts research and generates another report in the same case. Research results and their evidence are immutable revisions; earlier reports keep their original citation/evidence rows. Shared case locks, profile hashes and worker lease checks fence concurrent stale writes.

The additive schema migration was applied before compatible production deployment `92dyJKoTQHFgawKkKkfQVT13w4YS` reached READY. The second migration then removed the obsolete one-result-per-case/job indexes, retaining the unique current-result index and all history.

Validation completed:

- 356 normal tests passed, 18 opt-in tests skipped; TypeScript, lint and production build passed.
- Live PostgreSQL integration passed: v1 → material edit → confirmation → new research result → v2; v1 citation IDs and excerpts retained. Stale starts/retries/regeneration blocked before confirmation/current research; a worker prepared before another edit cannot persist afterward. Fixtures were removed by their own random IDs.
- Real AI chat on fictional demo case d2203ec3-ae8f-42f4-a7e1-ce3ec6e1461f reopened intake. Explicit confirmation and fresh vector research completed with 12 evidence passages; prior report v2 citations remained unchanged.

Report generation now discovers material questions before drafting, reviews each supplied passage, maps actual application/counterposition/action claims to issues and uses section-local claim output to avoid recycling identical prose across sections. All generated claims still undergo independent support and section-purpose checks. Report schemas stored previously remain readable. Report depth follows supported issues rather than word/page/source quotas.

Retrieval now applies a small, bounded ranking adjustment to favor judicial reasoning over repeated counsel-submission language among similarly relevant passages. This is only a retrieval hint, never a holding classifier; independent claim verification still decides support. Verification processes at most two independent five-claim batches concurrently, retaining result order and source boundaries.

Primary-law retrieval searches the public statutory subset with each question embedding and excludes remote matches before fusion. A fresh run for the user's latest Delhi case retrieved both Section 106 TPA and Section 3 DRC Act alongside six decisions, where the old research supplied no primary statutory text. The Gemini 3 model uses explicit MEDIUM generation and HIGH verification reasoning with independent bounded verification, a shared 270-second provider deadline and the existing 300-second function limit. The provider setting follows Google's documented thinking-level support: https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/guides/gemini-3-5-flash

Final real-AI results:

- Latest user case 323d09d4-581f-41dc-b0d8-08d0175ddd48: report v3 474b8210-8f68-4dd3-9bad-f6f676686928, 22 claims passing independent checks, six cited sources, three-page PDF. Existing versions retained.
- Chat-updated fictional demo d2203ec3-ae8f-42f4-a7e1-ce3ec6e1461f: report v3 b8e33c67-286c-4c01-8b45-ee88de7c7aec, 27 claims passing independent checks, seven sources (four decisions and three statutory provisions). Completed in 115 seconds including a repair. Post-completion audit confirmed old v2 citation IDs/evidence IDs unchanged and new report profile hash current.
- The stronger Flash model exhausted its key's 20-request/day free-tier allocation during evaluation. Final deployment uses Flash-Lite with explicit reasoning settings and strict validation, not that unavailable model. Some intermediate drafts were rejected for source-role or structural errors and were not published. Provider JSON now constrains each verification batch to the exact requested claim IDs/count. Missing limitations headings are restored only from existing generated limitation prose; no legal text is invented by normalization.
- Signed-in browser inspection displayed the actual case transcript and prior-report/stale/version views. The browser-back sequence was not fully verified in native UI; regression tests cover remount/pageshow recovery and stale response races.
- Both PDFs were extracted and visually reviewed. Source labels and URLs now stay together when paginating.

Final deployment 3ReuUSE8YLw68RniCZSTDMTuYMek completed successfully at https://nyaayvaad-v2.vercel.app. Final health checks: public home 200, unauthenticated cases API 401, local home 200. Local dev server remains available at http://127.0.0.1:3000. TypeScript, lint, production build and 356 normal tests passed; the updated PDF renderer passed all three focused tests.
