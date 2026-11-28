# Corpus coverage audit — 28 November 2026

## Scope and verified case differences

Reviewed three current database profiles and searched both requested subjects using the authenticated Indian Kanoon API. The actual tenancy case `cd538513-e6db-4499-b63c-72e64edaad90` has a notice dated **20 November 2026**, unlike the saved demo's January 2014 notice. The actual profile does **not** supply monthly rent; the saved demo's ₹8,000 cannot be imported into it. Accepted monthly payments after the 2013 expiry and the mutual-agreement renewal clause require separate treatment from automatic five-year renewal. Eight calendar days had elapsed on the audit date; service date, exact notice, applicable regime and relevant contractual terms need verification before asserting termination is complete.

The theft profile `d19d53a2-d884-4e48-9839-4131b0cd8354` describes an accepted untraced report concerning a 2013 stereo theft and March 2015 footage of later camera damage. The footage does not itself identify the earlier thief. Existing Kishan Lal Bansal (IK120255874) is particularly close factually; it distinguishes investigation of the later incident from reopening older theft FIRs if a nexus emerges. It is a **District Court** decision, not a binding High Court ruling.

## Bounded search and selection

Completed 29 distinct queries, first result page each, inspecting up to eight ranked hits per query. Downloaded 22 API fulltexts for review; selected **19 new judgments**, rather than padding to 50. The corpus previously held 50 public ingested documents. Deduplication checked provider IDs, SHA256 content hashes, and normalized title plus decision date against existing records and within the batch. Alternate reporter/page versions of the same judgment were not added. These checks do not prove semantic uniqueness across differently titled consolidated proceedings.

Retained authenticated search payloads, complete API judgment payloads, extracted fulltexts, retrieval timestamps, SHA256 hashes, selection reasons, and import manifest under ignored `corpus-private/2026-11-28-coverage/`. No API key is stored in these artifacts. Sources are primary judicial decisions delivered through the Indian Kanoon API; Indian Kanoon is a republisher, not the issuing court's official repository.

| Query | Exact API query | Results reported | Selected new IDs in inspected hits | Existing hits in inspected results |
|---|---|---|---|---|
| T1 | `lease holding over renewal mutual agreement doctypes:delhi` | 1 - 10 of 397 | 13352161 | — |
| T2 | `unregistered lease renewal acceptance rent doctypes:delhi` | 1 - 10 of 111 | 1190616 | — |
| T3 | `commercial tenancy section 3(c) 3500 Delhi Rent Control Act doctypes:delhi` | 1 - 10 of 45 | 481342 | — |
| T4 | `termination notice section 106 fifteen days suit premature doctypes:delhi` | 1 - 10 of 27 | — | — |
| T5 | `Order XII Rule 6 landlord tenant possession notice doctypes:delhi` | 1 - 10 of 463 | 131516262 | — |
| T6 | `renewal extension lease registered instrument Provash Chandra Dalui` | 1 - 10 of 66 | 762747 | — |
| T7 | `State Uttar Pradesh Lalji Tandon renewal lease` | 1 - 10 of 264 | 1399941 | — |
| T8 | `Anthony KC Ittoop Sons unregistered lease` | 1 - 10 of 24 | 830805 | — |
| T9 | `Sarup Singh Gupta Jagdish Singh rent waiver notice` | 1 - 10 of 151 | — | — |
| T10 | `Delhi commercial dispute landlord tenant section 12A mediation possession` | 1 - 10 of 85 | 138426613 | — |
| T11 | `Martin Harris Rajendra Mehta tenancy mesne profits` | 1 - 10 of 88 | — | — |
| T12 | `unregistered lease K B Saha Development Consultant` | 1 - 10 of 294 | — | — |
| C1 | `untraced report accepted magistrate further investigation doctypes:delhi` | 1 - 10 of 140 | 162442658, 96252617 | — |
| C2 | `closure report further investigation fresh material Supreme Court` | 1 - 10 of 4053 | — | — |
| C3 | `Chandra Babu State Inspector Police further investigation` | 1 - 10 of 4392 | — | — |
| C4 | `Vinay Tyagi Irshad Ali further investigation` | 1 - 10 of 1560 | 86589687 | 14591172 |
| C5 | `Vinubhai Haribhai Malaviya State Gujarat` | 1 - 10 of 727 | — | — |
| C6 | `Luckose Zachariah Joseph Joseph further investigation` | 1 - 10 of 69 | — | — |
| C7 | `State Andhra Pradesh A S Peter further investigation` | 1 - 10 of 832 | 94102740 | — |
| C8 | `Bhagwant Singh Commissioner Police closure notice` | 1 - 10 of 298 | — | — |
| C9 | `CBI Hemendhra Reddy further investigation 2023` | 1 - 10 of 140 | — | — |
| C10 | `further investigation subsequent incident suspicion evidence theft untraced doctypes:delhi` | 1 - 10 of 17 | — | — |
| C11 | `BNSS section 531 pending investigation section 193 further investigation doctypes:delhi` | 1 - 2 of 2 | — | — |
| C12 | `second FIR distinct incident T T Antony Upkar Singh` | 1 - 10 of 240 | 186745953 | — |
| T13 | `Sarup Singh Gupta doctypes:supremecourt` | 1 - 10 of 120 | 265203 | — |
| T14 | `Lalji Tandon doctypes:supremecourt` | 1 - 10 of 20 | 1399941, 745068 | — |
| T15 | `Martin Harris Rajendra Mehta doctypes:supremecourt` | 1 - 3 of 3 | 77210495 | — |
| C13 | `further investigation closure fresh material doctypes:supremecourt` | 1 - 10 of 182 | 182886420, 35236501, 91285108, 94102740 | 10239019, 131202146 |
| C14 | `further investigation accepted closure report doctypes:delhi sortby:mostrecent` | 1 - 10 of 1314 | — | — |

A zero selected count means the bounded query was searched but returned existing, less direct, lower-authority or off-topic results; it does not mean no law exists. Broad named-case searches were noisy, so five complementary court-restricted queries recovered exact Supreme Court authorities and newer constraints. No claim of exhaustive research is made.

## Selected fulltext judgments

| Provider ID and source | Court / decision | Coverage contribution |
|---|---|---|
| [265203: Sarup Singh Gupta vs S. Jagdish Singh And Ors.](https://indiankanoon.org/doc/265203/) | Supreme Court of India / 2006-03-29 | T13 rent acceptance and waiver of notice |
| [481342: S.N. Sheopuri vs Fab India Overseas P. Ltd.](https://indiankanoon.org/doc/481342/) | Delhi High Court / 2011-07-04 | T3 Delhi Rent Act threshold |
| [745068: State Of U.P. & Ors vs Lalji Tandon (Dead)](https://indiankanoon.org/doc/745068/) | Supreme Court of India / 2003-11-03 | T14 renewal option and fresh instrument |
| [762747: Provash Chandra Dalui & Anr vs Biswanath Banerjee & Anr](https://indiankanoon.org/doc/762747/) | Supreme Court of India / 1989-04-03 | T6 renewal versus extension |
| [830805: Anthony vs Kc Ittoop And Sons And Others](https://indiankanoon.org/doc/830805/) | Supreme Court of India / 2000-07-21 | T8 unregistered lease and monthly tenancy |
| [1190616: Singer India Ltd. vs Amita Gupta](https://indiankanoon.org/doc/1190616/) | Delhi High Court / 2000-09-29 | T2 unregistered tenancy and renewal |
| [1399941: Hardesh Ores Pvt. Ltd vs M/S. Hede And Company](https://indiankanoon.org/doc/1399941/) | Supreme Court of India / 2007-05-15 | T7 renewal exercise and limitation |
| [13352161: Mrs.Pushpa Kakkar & Another vs The New India Assurance Co. Limited](https://indiankanoon.org/doc/13352161/) | Delhi High Court / 2009-04-08 | T1 renewal/holding over in Delhi |
| [35236501: Pramod Kumar vs The State Of Uttar Pradesh](https://indiankanoon.org/doc/35236501/) | Supreme Court of India / 2026-02-04 | C13 current Supreme Court fresh material scope |
| [77210495: M/S Martin And Harris Private Limited vs Rajendra Mehta](https://indiankanoon.org/doc/77210495/) | Supreme Court of India / 2022-07-06 | T15 occupation compensation after eviction decree |
| [86589687: Devendra Nath Singh vs The State Of Bihar](https://indiankanoon.org/doc/86589687/) | Supreme Court of India / 2022-10-12 | C4 judicial power further investigation |
| [91285108: Brajesh Kumar @ Birjesh Kumar Singh vs The State Of Bihar](https://indiankanoon.org/doc/91285108/) | Supreme Court of India / 2026-07-13 | C13 current Supreme Court closure and further investigation |
| [94102740: State Through Central Bureau Of ... vs Hemendhra Reddy Etc. Etc.](https://indiankanoon.org/doc/94102740/) | Supreme Court of India / 2023-04-28 | C7 accepted closure no absolute bar further investigation |
| [96252617: Ram Phal vs State & Anr.](https://indiankanoon.org/doc/96252617/) | Delhi High Court / 2016-11-03 | C1 accepted untraced report and later investigation |
| [131516262: Pradeep Khanna vs Renu Khetarpal](https://indiankanoon.org/doc/131516262/) | Delhi High Court / 2015-04-10 | T5 judgment on admissions |
| [138426613: M/S Daruk Hospitality Private Limited vs M/S Hexa Estate Pvt Ltd](https://indiankanoon.org/doc/138426613/) | Delhi High Court / 2025-09-22 | T10 commercial possession forum and preinstitution mediation |
| [162442658: Surender Kumar Sharma vs State And Anr](https://indiankanoon.org/doc/162442658/) | Delhi High Court / 2015-10-19 | C1 Delhi further investigation procedure |
| [182886420: The State (Nct) Of Delhi vs Khimji Bhai Jadeja](https://indiankanoon.org/doc/182886420/) | Supreme Court of India / 2026-01-06 | C13 current Supreme Court further investigation and closure |
| [186745953: Awadesh Kumar Jha @ Akhilesh Kumar Jha & ... vs The State Of Bihar](https://indiankanoon.org/doc/186745953/) | Supreme Court of India / 2016-01-07 | C12 separate incidents and FIR distinction |

Coverage labels describe relevance, not a finding that every case supports the applicant. Pramod Kumar (2026 INSC 120) supplies an important current constraint on permission for further investigation after closure. Hemendhra Reddy (2023) addresses further investigation despite acceptance of closure; fresh connected material and procedure still matter. Brajesh Kumar (2026) concerns split trials/cognizance and must be read in its unusual procedural setting. Khimji Bhai Jadeja (2026) addresses multiple complaints forming one conspiracy; it is contextual authority for transaction identity, not proof that the two demo incidents form one transaction.

Pradeep Khanna supplies Delhi notice/service and judgment-on-admissions analysis; admissions and jurisdiction must actually exist. S.N. Sheopuri covers the Delhi rent-control exclusion threshold, but the actual case's rent is missing. Provash Chandra Dalui and Lalji Tandon distinguish renewal and extension; Anthony addresses an unregistered instrument and monthly tenancy. Sarup Singh Gupta requires intention/context when evaluating waiver by rent acceptance. Martin and Harris concerns occupation compensation during an appeal after an eviction decree, not an immediate entitlement before decree. Daruk Hospitality is a narrow commercial-procedure/Section 12A ruling, not a universal mediation exemption.

Excluded after fulltext review: Tower Vision (IK82199720), a winding-up/service-contract judgment rather than a tenancy-notice authority; KG Marketing (IK20626875), whose BNSS discussion is incidental to civil defamation/perjury; and Quickdel (IK88512829), a District Court closure-notice ruling for which superior authorities already exist. API search results include snippets and are not ingested as judgments.

## Metadata repair and preserved history

Audited the five original seeded documents against authenticated API fulltext headings and dates. Kishan Lal Bansal: District Court, 26 April 2016; Ishpinder Kochhar: Delhi High Court, 24 January 2014; CRI Limited: District Court/Rent Control Tribunal, 11 April 2023; Modern Food: Delhi High Court, 17 May 2002; Bharat Bijlee: District Court, 11 January 2007. **Only Bharat Bijlee's stored court was wrong** and was corrected from Delhi High Court to Delhi District Court. The other court/date metadata matched. Titles are harmless formatting variants. Existing rawtext/chunks and immutable report evidence snapshots were preserved; old reports can still display the old court label. Audit evidence is in `original-api/metadata-audit.json` and `original-api/corrections.json`.

## Verification and limitations

Verified at 2026-11-28T06:17:19.611Z. Ingestion CLI returned `total=19, ingested=19, failed=0`. Database verification found **69 public ingested documents and 1757 active chunks** (previously 50 / 1,265; added 19 / 492), **zero missing vectors**, all **384 dimensions**, all `Xenova/bge-small-en-v1.5`. Ran nine real local-BGE semantic retrieval queries against PostgreSQL.

The actual-facts tenancy probe retrieved new Pushpa Kakkar; the rent-regime probe retrieved new Sheopuri; the closure/permission probe retrieved new Pramod Kumar and Hemendhra Reddy; and the later-CCTV probe retrieved Kishan Lal Bansal plus new Ram Phal and Surender Kumar Sharma. Existing collateral-admissibility and closure-notice authorities remained retrievable. These are presence/retrieval smoke checks, not an evaluation of full legal correctness. Top-five chunk results sometimes repeat the same document, so the application still needs source diversity and issue coverage in its research pipeline. Full checks are retained in `verification.json`.

This targeted expansion improves authority coverage; it does not establish that retrieval, fact extraction or report synthesis uses the right passages. Fulltexts contain quotations of submissions and overturned lower-court reasoning; retrieved snippets alone must not be equated with holdings. Existing reports are immutable snapshots and are not regenerated by ingestion.

The search did not establish the BNSS transition for reopening a case already closed before 1 July 2024. A pending-proceeding savings clause must not automatically be applied to an already closed case. Current statutory text, service dates, exact contract, actual rent and any fresh evidentiary nexus need case-specific verification. No primary statute fulltexts were added by this judgment-only expansion, and no fact-specific legal outcome is guaranteed.
