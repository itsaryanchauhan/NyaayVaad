# NyaayVaad demo walkthrough

Use https://nyaayvaad-v2.vercel.app and sign in with the demo owner's account. Case records and reports remain private; these links do not grant access to other accounts.

## Rehearsed cases — 30 November 2026

- [Commercial possession](https://nyaayvaad-v2.vercel.app/cases/31e7d7ca-8575-4f85-a06a-5872c9d1fefe/report?reportId=7aba7156-2cab-4898-9507-e2a6a40652bb): corrected report version 2, 26 claims passing independent automated support checks, eight cited sources, four-page PDF.
- [Further investigation](https://nyaayvaad-v2.vercel.app/cases/e873cfea-99e1-49aa-8d35-9afaf6ed9588/report?reportId=f8c00ec9-a1e0-43ab-b571-8f7664632275): corrected report version 3, 19 claims passing independent automated support checks, five cited sources, three-page PDF.

The links pin the checked versions. Hosted theft v2 introduced an unsupported April date and is superseded by v3; see `demo-rehearsal-2026-11-30.md` for the chronology guard and corrected-run outcome.

Both fresh private synthetic cases ran through real AI intake, explicit confirmation, local BGE/PostgreSQL research, Gemini generation and independent support checks using the configured providers. Research and initial report generation ran through the application services locally against the shared database. Report pages, source disclosures and authenticated PDF downloads were checked on the deployed app. These are distinct checks; local generation alone does not prove hosted generation reliability.

The initial tenancy attempt was rejected by verification. A retry succeeded, but inspection found that an older fixture supplied an amount and service detail that contradicted the intended unknown-facts variant. The rehearsal was corrected through actual chat, reconfirmed, researched again, and generated as version 2. The earlier report remains an immutable stale snapshot. Use version 2 for this demonstration.

## Demonstrate the saved results

1. Open the dashboard. Search for `Demo rehearsal` and select the case.
2. Show the four-stage progress indicator and the confirmed case details.
3. Open legal research to inspect the saved evidence and source court/date metadata.
4. Open the report and use its outline. Select a citation: the corresponding source disclosure opens with the supporting passage.
5. Download the PDF. The report includes sources, version, limitations and page footers.
6. Return to the case and refresh to show persistence. The tenancy case also demonstrates version history and stale earlier evidence.

Use the saved reports for a predictable presentation. Fresh generation makes real provider calls and can require a retry or encounter rate limits. Run cases sequentially. Automated support checks do not establish legal correctness or guarantee an outcome.

## Prompts for fresh cases

### Commercial tenancy with missing facts

> This is a fictional software demonstration. I own a small commercial office in Delhi. A tenant occupied it under an unregistered five-year lease that expired in October 2013. The tenant remained, and I continued accepting rent. The lease says renewal for another five years requires mutual agreement on terms. No fresh lease was signed. The tenant refuses to vacate and claims renewal. A notice dated 20 November 2026 exists, but its exact wording, dispatch and service are unknown. Monthly rent is unknown. I want to understand the lawful recovery of possession, renewal, holding over, notice requirements and applicable rent regime. Keep the missing facts explicit and make the research conditional. Review these facts before research.

### Further investigation and separate later incident

> This is a fictional historical software demonstration. In Delhi in 2013, someone stole the stereo from my parked car. An FIR was registered, police filed an untraced report, and the Magistrate accepted it. In March 2015, newly installed CCTV recorded two neighbours damaging the camera. The footage does not show the 2013 theft. I submitted the footage and a written complaint to local police asking to reopen the earlier investigation, but no further action has been communicated. I have the FIR, untraced report, acceptance order, complaint acknowledgment and footage. I want a source-cited research report on further investigation after an accepted untraced report, whether the later footage connects to the older theft, and how to distinguish the incidents. Review my facts before research.

## Scope and remaining limits

The shared corpus contains 126 public ingested legal documents, including seven statutory provisions, with 5,719 active 384-dimensional passages and zero missing vectors at the expansion verification. See `corpus-expansion-2026-11-30.md` for provenance. Collection size is not comprehensive coverage or proof of current applicability.

The website is a focused research preview. A broad public launch still requires verified signup email delivery for arbitrary visitor addresses, provider capacity and performance checks across unfamiliar cases. Do not describe either demo as guaranteed legal advice or a guaranteed successful fresh generation.

Private rehearsal evidence, provider results and PDFs are in gitignored `corpus-private/2026-11-30-rehearsal/`. Credentials and session data must never be committed or included in demo artifacts.
