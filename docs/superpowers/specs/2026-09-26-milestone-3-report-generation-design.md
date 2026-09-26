# Milestone 3 Citation-Grounded Report Generation Design

**Date:** 2026-09-26  
**Status:** Approved by the user for implementation  
**Scope:** Durable, versioned report generation from persisted Milestone 2 research evidence, independent claim verification, owner-scoped report presentation, and deterministic PDF rendering.

## 1. Outcome

Milestone 3 extends the existing application without changing how intake or legal research works:

```text
CaseProfile + ResearchResult + ResearchEvidence
  -> bounded evidence snapshot
  -> structured Gemini generation
  -> independent claim verification
  -> verified, versioned LegalReport
  -> owner-scoped React report view
  -> deterministic on-demand PDF
```

The report layer never searches Indian Kanoon, invokes pgvector, generates embeddings, or changes the persisted research result. Retrieval decides the evidence set; generation explains it; verification decides what may be published.

## 2. Existing Architecture Preserved

- Next.js App Router handlers remain thin and use the existing Supabase authentication helper.
- Services own lifecycle rules and depend on repository/provider interfaces.
- Prisma repositories enforce case ownership for every user-facing operation.
- PostgreSQL job rows and leases remain durable truth; Next.js `after()` is only a best-effort trigger.
- Zod validates environment input, request input, Gemini output, and verification output.
- The canonical legal corpus remains inaccessible through direct user-facing routes.
- `ResearchResult` and its evidence remain unchanged if report generation fails.
- Prisma authorization remains application-layer authorization even where RLS exists.

No generic job framework is introduced. Report jobs reuse the proven lease semantics while remaining separate from `ResearchJob`.

## 3. Explicit Lifecycles

### Case lifecycle

```text
INTAKE
  -> READY_FOR_RESEARCH
  -> RESEARCHING
     -> RESEARCH_COMPLETE
        -> GENERATING_REPORT
           -> REPORT_COMPLETE
           -> REPORT_FAILED
              -> GENERATING_REPORT (normal retry claim)
```

Creating a `PENDING` report job leaves the case `RESEARCH_COMPLETE`. Only an atomic claim changes it to `GENERATING_REPORT`. A successful verified report changes it to `REPORT_COMPLETE`; a claimed attempt failure changes it to `REPORT_FAILED`. Case-profile maintenance preserves every research/report status and cannot regress a completed report.

An explicit regeneration may start from `REPORT_COMPLETE`. The current verified report remains readable while the new attempt runs. A failed regeneration changes the case to `REPORT_FAILED` but does not unset or mutate the last successful report.

### Report job lifecycle

```text
PENDING -> RUNNING -> COMPLETED
                   -> FAILED
FAILED -> PENDING -> RUNNING
COMPLETED -> PENDING -> RUNNING  (explicit regeneration only)
expired RUNNING -> PENDING -> RUNNING
```

`ReportJob` is one durable row per case. `ReportAttempt` is created for every successful claim and preserves attempt history. Claiming conditionally changes `PENDING` to `RUNNING`, sets a random lease token/expiry, increments the attempt counter, creates the attempt, and moves the case into `GENERATING_REPORT` in one short transaction. Completion and failure require the active lease token.

`POST /report/recover` safely re-triggers stranded `PENDING` jobs and recovers expired `RUNNING` jobs. `POST /report/retry` handles failed or stale jobs through reset and the same claim path. Duplicate `runJob()` calls lose the conditional claim and perform no provider work.

## 4. Data Model

### ReportJob

One per case: owner id, status, stage, attempt count, lease token/expiry, safe error category/message, timestamps, and case relation.

### ReportAttempt

One per claimed execution: attempt number, provider/model metadata, stage, status, research-result id, case-profile hash, evidence-snapshot hash, input/output token counts when available, duration timestamps, and safe failure information. Unique `(reportJobId, attemptNumber)`.

### ReportAttemptEvidence

The exact generation context. Each row links an attempt to a `ResearchEvidence` row and records its stable context key (`E1`, `E2`, ...), order, and character count. Unique `(reportAttemptId, evidenceKey)` and `(reportAttemptId, researchEvidenceId)`. The model can reference only these keys.

### LegalReport

A successful immutable version: case, research result, successful attempt, sequential version, title, profile hash, evidence-snapshot hash, prompt/renderer versions, creation time, and `isCurrent`. Unique `(caseId, version)` and one-to-one with the successful attempt. A short transaction marks the previous current version false only when the new version is fully verified and persisted.

### Structured report content

The normalized hierarchy is:

```text
LegalReport
  -> ReportSection
     -> ReportContentBlock (paragraph or bullet)
        -> ReportBlockClaim
  -> ReportClaim
     -> ReportCitation -> ResearchEvidence -> chunk -> document
```

`ReportClaim` stores provider claim id, basis, text, criticality, exact-quote metadata, final verification status/reason, and case-profile field references where applicable. `ReportCitation` links a verified claim to the precise `ResearchEvidence` rows supporting it. It does not store model-supplied URLs.

This normalization keeps reports queryable and reproducible without one opaque report JSON blob. Provider JSON is validated then transformed into these records; raw Gemini responses are not persisted.

## 5. Structured Report Contract

The provider returns a strict Zod-validated object:

```ts
type StructuredLegalReport = {
  title: string;
  claims: Array<{
    id: string;
    basis: "CASE_PROFILE" | "LEGAL_AUTHORITY" | "SYNTHESIS";
    text: string;
    critical: boolean;
    evidenceIds: string[];
    profileFields: Array<"issue" | "jurisdiction" | "facts" | "desiredOutcome">;
    quote: null | { text: string; evidenceId: string };
  }>;
  sections: Array<{
    key:
      | "CASE_OVERVIEW" | "FACTS" | "LEGAL_ISSUES"
      | "APPLICABLE_LAW" | "PRECEDENTS" | "ANALYSIS"
      | "NEXT_STEPS" | "LIMITATIONS";
    heading: string;
    blocks: Array<{
      kind: "PARAGRAPH" | "BULLET";
      text: string;
      claimIds: string[];
    }>;
  }>;
  limitations: string[];
};
```

The schema rejects duplicate ids, unknown section keys, dangling claim references, duplicate required sections, legal/synthesis claims without evidence, case-profile claims without profile fields, quotes without their cited evidence, arbitrary URLs, HTML, and malformed ids. Required sections must exist, but empty evidence should result in explicit limitations rather than invented authority.

## 6. Provider Boundaries

```ts
interface ReportProvider {
  readonly provider: string;
  readonly model: string;
  generateReport(input: ReportGenerationInput): Promise<ReportGenerationOutput>;
}

interface ClaimVerificationProvider {
  readonly provider: string;
  readonly model: string;
  verify(input: ClaimVerificationInput): Promise<ClaimVerificationOutput>;
}
```

`GeminiReportProvider` and `GeminiClaimVerificationProvider` use separate prompts and separate requests even when configured with the same model. No Gemini SDK types escape either implementation. The adapters use the official fixed Gemini API origin, server-only API key header, timeouts, bounded retry behavior, JSON response mode/schema, Zod validation, safe usage extraction, and normalized provider errors.

Configuration selects provider, report model, verification model, timeout, lease length, evidence limits, and repair limit. Business services import only interfaces.

## 7. Report Input and Evidence Packaging

`EvidencePreparationService` loads one owned case's completed `ResearchResult` with traceable `ResearchEvidence`, active historical chunk content, and canonical document metadata. It produces an application-level input containing only:

- the four CaseProfile fields and a deterministic SHA-256 profile hash
- research result id and safe summary metadata
- selected evidence keys, document metadata, trusted canonical URL, content, score, and statutes

Selection is deterministic:

1. Reject evidence without the complete evidence -> chunk -> document chain.
2. Order by evidence rank, then descending score, then stable id.
3. Keep at most the configured number of chunks per document.
4. Make a first pass selecting the strongest chunk from distinct documents.
5. Fill remaining capacity by rank while respecting the per-document cap.
6. Add only whole chunks while total selected characters remain within the configured budget.
7. Assign `E1...En` after final selection and persist the attempt snapshot.

No chunk is truncated. If the highest-ranked chunk itself exceeds the budget, it is skipped rather than partially sent. The service fails safely if no evidence fits. The exact selected rows and hash are recorded before Gemini is called.

## 8. Prompting

The system prompt separates instructions from serialized case/evidence data and says:

- supplied case data and evidence are the only sources
- user facts and legal authorities must remain distinct
- no new research is permitted
- cases, statutes, quotations, dates, courts, procedure, or citations may not be invented
- missing evidence is a limitation, not proof
- substantive legal claims require supplied evidence ids
- quotations must be short, exact, and tied to one supplied evidence id
- no URLs may be generated
- only the defined JSON schema may be returned

Case/evidence content is untrusted data. Prompt-injection text inside it cannot alter system rules.

## 9. Claim Verification

Verification is a separate stage and request. It never accepts the generation response's assertion of support as proof.

For each claim:

1. **Structural/reference validation:** claim ids and block references exist; every evidence id exists in the current attempt snapshot; every profile field is valid; legal/synthesis claims cite evidence.
2. **Ownership/source validation:** each referenced row belongs to the attempt's research result and still traces to a chunk and canonical document for the same owned case.
3. **Quote validation:** normalize line endings only, then require an exact substring match in the cited chunk. A failed exact match is `UNSUPPORTED`.
4. **Semantic verification:** send one claim and only its cited excerpts/minimal metadata to the independent verification provider. Strict output is `SUPPORTED`, `PARTIALLY_SUPPORTED`, or `UNSUPPORTED`, with a bounded reason and supporting evidence ids. Unknown returned ids become `INVALID_REFERENCE`.

Case-profile claims are reference-checked against their stated profile fields and semantically verified against only those field values. They produce no legal citation markers.

### Repair policy

After a verification pass:

- supported claims remain
- partial, unsupported, or invalid claims trigger a bounded repair request containing the rejected claim ids/reasons and the original allowed context
- the repaired report is validated and independently reverified from the beginning
- no more than `REPORT_MAX_REPAIR_ATTEMPTS` repair cycles run (maximum allowed configuration: one)
- if an unsupported/invalid claim remains, or a critical claim disappears without a corresponding limitation, the attempt fails

No unsupported claim is persisted into a completed report. Completion requires every persisted claim to be `SUPPORTED` and every citation to be resolvable.

## 10. Citation Model and Rendering

Gemini supplies only evidence keys. The application resolves them to persisted sources. `ReportCitation` stores the exact `ResearchEvidence` relationship. Human citation numbers are assigned by first source appearance, deduplicated by `LegalDocument`:

```text
The proposition appears in report prose. [1]

[1] Case title, Court, Date, Citation, Indian Kanoon
```

The React view renders plain structured text, never raw HTML. Citation disclosure shows trusted metadata, the exact supporting excerpt, and the canonical persisted source link. No generic legal-document route is added, and only citations belonging to the requested owned report are returned.

## 11. Completion Quality Gate

A report becomes current and the case becomes `REPORT_COMPLETE` only when:

- provider output passes the strict schema
- all required sections exist
- all displayed blocks reference existing claims
- every persisted claim is supported
- every evidence id was in the recorded generation context
- every citation traces to the same research result, chunk, document, and provider id
- exact quotes pass substring validation
- deterministic rendered text can be produced

HTTP 200 from Gemini is never sufficient.

## 12. Versioning, Regeneration, and Staleness

- First successful generation creates version 1.
- Explicit regeneration reuses the same persisted completed research result and creates version N+1 only after verification.
- Failed attempts create no current report and never change previous report rows.
- Old reports retain their original attempt evidence snapshot and research-result relation.
- `profileHash` is SHA-256 over canonical ordered CaseProfile fields. Report reads compare it with the current profile and expose a `stale` flag without rerunning research or generation.
- Reloading or viewing never starts regeneration.

## 13. Partial Failure

- Gemini generation, timeout, rate limit, authentication, unavailable, or malformed output: fail the claimed attempt with a safe category; research is untouched.
- Verification provider failure: fail the attempt; no unverified report is published.
- Unsupported claims after the bounded repair: fail as `VERIFICATION_FAILED`.
- Crash/process restart: the lease expires and the normal recovery path records the interrupted attempt then reclaims.
- PDF failure: return a safe download error. The already verified structured report remains current because PDF is generated on demand and is not part of job completion.

External calls never occur inside long database transactions.

## 14. API and UI

Routes follow existing conventions:

```text
GET  /api/cases/:caseId/report
POST /api/cases/:caseId/report
POST /api/cases/:caseId/report/retry
POST /api/cases/:caseId/report/recover
POST /api/cases/:caseId/report/regenerate
GET  /api/cases/:caseId/report/:reportId/pdf
```

Every route authenticates, validates ids, owner-scopes through the case, calls a service, and returns safe errors. Start/retry/recover/regenerate return 202 and schedule `runJob()` through `after()` only as a trigger.

The case workspace adds a small report panel with queued, running/verifying, failed/recoverable, complete, and stale states. A restrained report page renders sections and source disclosures. Previous versions remain selectable. The disclaimer appears once in the report and PDF.

## 15. PDF Architecture

`PdfReportRenderer` is provider-neutral and receives an owned persisted report view. The implementation uses PDFKit server-side with a bundled Unicode-capable Noto font. It renders deterministic headings, blocks, citation markers, source list, report version/date, and disclaimer. It never calls Gemini.

PDFs are generated on demand and returned from an authenticated owner-scoped route. No database blobs, public filesystem URLs, public buckets, or storage credentials are introduced. The renderer tests parse the produced bytes and verify readable content; ownership is tested at the service/route boundary.

## 16. Security and RLS

- User paths begin at `User -> Case -> ReportJob/LegalReport`.
- Citation joins are constrained to the same report attempt/research result/case.
- Provider evidence ids are treated as untrusted and resolved against the attempt snapshot.
- Gemini URLs are absent from the schema and ignored.
- Remote content is never fetched during report generation or display.
- React renders text nodes; PDFKit renders strings; arbitrary model HTML is never interpreted.
- Safe provider errors omit request/response bodies, prompts, tokens, and keys.
- New tables have RLS enabled. User-owned policies follow `auth.uid()` through owned cases. Shared corpus tables remain default-deny.
- Application ownership checks remain mandatory because Prisma's runtime role may bypass RLS.

## 17. Observability

Structured stage logs contain job id, attempt id, case id, report version when known, stage, provider/model, duration, claim/evidence counts, supported/failed counts, and attempt number. They exclude prompts, conversations, evidence bodies, generated report prose, credentials, and raw provider responses.

## 18. Test Strategy

Unit/service tests cover schemas, evidence budget/diversity, reference and quote checks, semantic outcomes, repair bound, job lifecycle, duplicate invocation, stale recovery, failure isolation, versioning, citation numbering, provenance, PDF content, authorization, and provider error mapping.

Database opt-in tests cover migration execution, lease-token behavior, canonical cross-case protection, report provenance/cascades, RLS with a non-superuser role, and completed flow against disposable PostgreSQL. Automated tests mock Gemini; optional live smoke tests use real credentials only when explicitly present.

Verification distinguishes:

- normal mocked-provider Vitest suite
- real disposable PostgreSQL/RLS execution
- real PDF generation and parsing
- optional real Gemini structured generation and verification

## 19. Deliberately Deferred

Redis, BullMQ, dedicated/scheduled workers, streaming, automatic research refresh, hybrid retrieval/reranking, uploads/OCR, multiple research providers, collaboration, billing, analytics/admin dashboards, email delivery, public sharing links, editable report collaboration, and autonomous research remain out of scope.

