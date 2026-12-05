# NyaayVaad v2 demo walkthrough

Production: [trynyaayvaad.vercel.app](https://trynyaayvaad.vercel.app). Local: [localhost:3000](http://localhost:3000).

## Current demo runs after research/report corrections

- [Commercial possession case](https://trynyaayvaad.vercel.app/cases/d2203ec3-ae8f-42f4-a7e1-ce3ec6e1461f): mirrors the current fictional case, including the November 2026 notice and missing rent/service details.
- [Further-investigation case](https://trynyaayvaad.vercel.app/cases/a37c05ff-6091-430a-97cd-7e3e40045a34): historical theft/untraced-report scenario.

These cases were created through actual AI intake, confirmed, then researched using individual generated queries and local BGE/PostgreSQL retrieval. Gemini generated and checked the reports; no report prose was seeded. The earlier case/report links below are historical validation runs and remain available.

## Prepared cases

These are fictional historical scenarios. The shared corpus contains 69 public judgments, seven statutory sections and 1,769 active BGE vectors after the [coverage audit](research-quality-validation-2026-11-28.md), so this remains a focused research prototype rather than comprehensive legal coverage. The saved cases are private to the account used for verification. Another account can reproduce them by pasting the prompts below.

### Delhi commercial tenancy

[Open the saved tenancy demo](https://trynyaayvaad.vercel.app/cases/baf04dad-b28a-4e67-a153-b944d6a2e263).

> This is a fictional historical scenario for a software demonstration. I own a small commercial office in New Delhi. A company took it on an unregistered five-year lease in November 2008 at a monthly rent of Rs 8,000. The lease expired on 31 October 2013. No fresh registered lease was signed, but the company stayed and I accepted monthly payments for several months. I sent a written termination notice in January 2014, which the company acknowledged. It now refuses to vacate and says the renewal clause automatically gave it another five years. I have the original agreement, rent receipts, notice, and acknowledgment. I want research on the lease-renewal dispute and lawful recovery of possession; no proceedings have been filed. Please review these facts with me before starting research.

Relevant corpus sources: [Ishpinder Kochhar](https://indiankanoon.org/doc/45307941/), [Bharat Bijlee](https://indiankanoon.org/doc/196037158/), and [CRI Limited](https://indiankanoon.org/doc/157908751/). Retrieval ordering is not guaranteed, and these sources do not promise an outcome for the fictional facts.

### Delhi theft investigation

[Open the saved theft demo](https://trynyaayvaad.vercel.app/cases/d19d53a2-d884-4e48-9839-4131b0cd8354).

> This is a fictional historical scenario for a software demonstration. I live in Delhi. In 2013 someone stole the stereo from my parked car. The police registered an FIR, later filed an untraced report, and the Magistrate accepted it. In March 2015 my newly installed CCTV recorded two neighbours damaging the camera. The footage shows the camera damage but does not show who stole the stereo in 2013. I gave the footage and a written complaint to the local police and asked them to reopen the old theft investigation, but no further action has been communicated. I have copies of the FIR, untraced report, acceptance order, new complaint acknowledgment, and footage. My desired outcome is a source-cited research report on the requirements for further investigation after an accepted untraced report, the relevance of the later footage to the earlier theft, and the distinction between the two incidents. Review these facts before starting research.

Relevant source: [Kishan Lal Bansal](https://indiankanoon.org/doc/120255874/). The dates are intentionally historical; the corpus does not establish coverage of current criminal procedure. During verification the assistant initially mistook “confirm my facts” for the desired outcome; this was corrected in chat before confirmation.

## Demonstration steps

1. Sign in and open a saved demo, or create a new case and paste a prompt.
2. Review the issue, jurisdiction, facts, and desired outcome. Correct inaccuracies in chat before confirming the current profile.
3. Start research and inspect the actual source list. The deployed application embeds the query with the same BGE model used for the stored document vectors; it does not call Indian Kanoon in corpus mode.
4. Generate the report and wait for independent claim verification. A failed attempt is not a completed report. Use the retry control after a provider rate limit; avoid generating both reports simultaneously on a small provider quota.
5. Inspect a citation and its exact supporting excerpt, download the authenticated PDF, and refresh to confirm persistence.

## Hosting and authentication

- Vercel Hobby, Node 22, Fluid compute, Singapore function region, 300-second API duration.
- `ONNXRUNTIME_NODE_INSTALL=skip` is configured in the Vercel build environment to avoid unnecessary Linux CUDA/TensorRT downloads. The native CPU runtime ships in the npm package.
- Clean builds generate Prisma. Prisma loads `.env.local` before `.env` without overriding hosting environment variables. Migrations use the Supabase session pooler on port 5432; runtime uses the transaction pooler on port 6543.
- PDF parsing is lazy-loaded and externalized. Its canvas/native dependencies and worker are traced for uploads; the four report fonts are traced for PDF export.
- Password reset and confirmation resend are available from sign-in. Open emailed PKCE links in the same browser that requested them. Password updates require a verified session and matching passwords, then sign out.
- Verified Supabase URL settings: production Site URL and both exact `/auth/callback?next=/onboarding` and `/auth/callback?next=/reset-password` URLs for production and localhost.
- Supabase is using the built-in email sender. Reliable signup with arbitrary visitor addresses needs custom SMTP; the built-in sender restricts recipients and sending volume. [Supabase SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp).
- The saved Indian Kanoon token failed authentication and is not configured for production. Existing corpus retrieval works without it.
- Gemini retries honor bounded `Retry-After`/RPC retry hints. Generation, repair, and claim verification share a 240-second deadline, leaving time to persist failure before the platform limit. Verification is never bypassed to force a report.

## Verification record

Verified: public homepage/sign-in HTTP 200; protected case/profile APIs HTTP 401 without a session; signed-in production dashboard and creation of both synthetic cases; persisted intake, correction, confirmation, and corpus research; actual local BGE inference; isolated PDF extraction using only production-traced dependency files; no pending migrations; 287 standard tests, lint, and production build.

Tenancy research: 5 searches, 3 candidate/selected judgments, 6 evidence passages. Early report attempts exposed a transient Gemini rate limit and grounding/quotation defects. After fixes, a diagnostic local run created version 1; regeneration initiated in the production browser successfully created version 2 on Vercel. Current version 2 has 7 independently SUPPORTED claims and no rejected claims.

Theft research: 4 searches, 5 candidate/selected judgments, 10 evidence passages, including Kishan Lal Bansal. The source list also contains less relevant corpus documents; inspect actual report citations rather than assuming every retrieved document supports a claim.

Both production workflows completed. The theft report is version 1 with 8 independently SUPPORTED claims and no rejected claims. The tenancy report is version 2 with 7 independently SUPPORTED claims. Both source disclosures were opened in the deployed browser, and both authenticated PDFs downloaded. Report pages and case data persisted across navigation and refresh. PDF pagination was then corrected and visually checked on both two-page reports; the final deployment serves the corrected renderer. The saved cases can be demonstrated without rerunning providers; fresh generation remains subject to provider quotas and corpus coverage.

## Direct saved reports

- [Tenancy report, current version 2](https://trynyaayvaad.vercel.app/cases/baf04dad-b28a-4e67-a153-b944d6a2e263/report)
- [Theft investigation report, version 1](https://trynyaayvaad.vercel.app/cases/d19d53a2-d884-4e48-9839-4131b0cd8354/report)

These links require the demo owner's sign-in. They do not make any account's case records public.

Final deployment: `dpl_4vkmLmXe13igdEHMMArFEwZfCedq` (READY). Final authenticated production downloads were checked again: tenancy v2 and theft v1 both contain two pages, page footers on each page, and no body text in the footer region. Dashboard navigation shows both cases as Report complete. The final code passed 287 standard tests, lint, production build, and the two opt-in real Gemini grounding checks. Independent reviews found no remaining actionable issues in the deployment, auth, retry budget, grounding contracts, or pagination changes.
