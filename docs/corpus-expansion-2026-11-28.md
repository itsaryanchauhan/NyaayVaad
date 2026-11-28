# Corpus expansion — 28 November 2026

The shared Supabase corpus increased from **5 judgments / 105 active chunks** to **15 judgments / 376 active chunks**. Ten additional judgments were downloaded from public Indian Kanoon judgment pages and imported with the existing offline corpus CLI. The API token was unavailable (HTTP 401); this import did not use the API.

Five additions cover tenancy, renewal and unregistered leases; five cover criminal-investigation procedure. This remains a focused historical corpus. It is not comprehensive current-law coverage, and importing a decision does not certify its present precedential status.

## Added documents

| Source judgment | Decision date | Active chunks |
| --- | --- | ---: |
| [M/S Park Street Properties (Pvt) Ltd vs Dipak Kumar Singh And Anr](https://indiankanoon.org/doc/59307297/) | 2016-08-29 | 19 |
| [M/S K.B.Saha And Sons Pvt. Ltd vs M/S Development Consultant Ltd](https://indiankanoon.org/doc/692129/) | 2008-05-12 | 27 |
| [Burmah Shell Oil Distributing Now Known ... vs Khaja Midhat Noor And Others](https://indiankanoon.org/doc/278584/) | 1988-05-03 | 15 |
| [Modern Food Industries (India) Limited vs I.K. Malik And Ors.](https://indiankanoon.org/doc/1713354/) | 2002-05-17 | 15 |
| [Inmacs Ltd. vs Prema Sinha & Ors.](https://indiankanoon.org/doc/93724/) | 2008-09-26 | 25 |
| [Vinay Tyagi vs Irshad Ali @ Deepak & Ors](https://indiankanoon.org/doc/84627277/) | 2012-12-13 | 58 |
| [Vinubhai Haribhai Malaviya vs The State Of Gujarat](https://indiankanoon.org/doc/131202146/) | 2019-10-16 | 74 |
| [Bhagwat Singh vs Commissioner Of Police And Anr](https://indiankanoon.org/doc/118375/) | 1985-04-25 | 17 |
| [Sakiri Vasu vs State Of U.P. And Others](https://indiankanoon.org/doc/1836621/) | 2007-12-07 | 13 |
| [Hasanbhai Valibhai Qureshi vs State Of Gujarat And Ors](https://indiankanoon.org/doc/1445805/) | 2004-04-05 | 8 |

## Storage and reproducibility

The gitignored directory `corpus-private/2026-11-28-expansion/` contains:

- Original source-page HTML under `source-pages/`.
- Extracted judgment text under `documents/`, excluding website navigation, advertisements and hidden reference markers.
- `manifest.json` with canonical source URLs and source-derived titles, courts and decision dates.
- `provenance.json` with retrieval timestamps and SHA-256 hashes of the extracted files.
- `verification.json` with database counts, per-document active chunk counts and five semantic-search results.

Import command (Node 22, existing local environment):

```sh
node --env-file=.env.local --import tsx scripts/ingest-corpus.ts --manifest corpus-private/2026-11-28-expansion/manifest.json
```

The importer returned `{"total":10,"ingested":10,"failed":0}`.

## Verification

At 2026-11-28T05:17:23.578Z, the shared database contained 15 public, ingested documents and 376 active chunks. Every active chunk had a non-null, 384-dimensional embedding from `Xenova/bge-small-en-v1.5`.

Five live semantic searches used the actual local embedding provider and the application's `PrismaVectorRepository.retrievePublicCorpus` method:

- The tenancy demo query retrieved new Inmacs, Modern Food and Park Street passages alongside the existing Bharat Bijlee source.
- The theft/further-investigation demo query retrieved new Vinubhai passages alongside the existing Kishan Lal Bansal source.
- A collateral-use query ranked K.B. Saha first.
- An informant-notice/closure-report query ranked Bhagwat Singh first (the source page uses this spelling).
- A Magistrate/further-investigation query ranked Vinubhai first.

The deployed app reads this same database in `preloaded_corpus` mode, so new research can use the expanded corpus without redeployment. Existing saved reports keep their original research evidence; they were not regenerated as part of this data import. Fresh Gemini report generation over the expanded corpus has not been re-run in this expansion check.
