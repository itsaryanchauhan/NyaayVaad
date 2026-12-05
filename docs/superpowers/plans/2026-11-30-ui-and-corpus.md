# Case workflow UI and corpus expansion

Authorized scope: improve the existing case UI and add 50 documents through the configured API.

- Preserve the current visual language and research workflow.
- Add stage navigation driven by saved case status, clear next actions, searchable/filterable case list, and readable labels.
- Refine existing report outline/source navigation rather than duplicate it.
- Fetch 50 new authenticated Indian Kanoon judgments, exclude existing IDs and content hashes, retain provenance, ingest using the existing embedding pipeline, and verify database/vector counts.
- Validate UI behavior with component tests, typecheck, lint and production build.

UI implementation and automated verification completed. See `docs/ui-improvements-2026-11-30.md`. Corpus verification is recorded separately after ingestion finishes.
