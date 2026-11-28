# Corpus expansion to 50 judgments — 28 November 2026

The shared Supabase corpus now contains **50 public, ingested judgments and 1,265 active embedded passages**, up from 15 judgments and 376 passages. The 35 additions contribute 889 passages: 18 decisions on tenancy/possession and 17 on criminal procedure. The corpus is still focused and historical; this count does not establish comprehensive or current-law coverage.

## API authentication and provenance

The previous configured key returned HTTP 401 with an invalid-token error. After the user supplied a replacement, a real API document request returned HTTP 200. The replacement is saved in the ignored local environment and Vercel production secret configuration. No credential is stored in this document or the corpus files.

The 35 additions were initially downloaded from public judgment pages. After the credential was restored, **all 35 were fetched through the authenticated Indian Kanoon API**. Their extracted texts, titles, courts and decision dates exactly matched the public-page copies. Each API text's normalized content hash was then compared with its ingested database document; all 35 matched. The embedding import therefore did not need to be repeated.

Local, gitignored provenance directory: `corpus-private/2026-11-28-fifty/`.

- `api-responses/`: full authenticated API JSON responses, excluding request credentials.
- `api-documents/`: extracted judgment text.
- `manifest-api.json` and `provenance-api.json`: source IDs, canonical links, API endpoints, source-derived metadata, timestamps and SHA-256 hashes.
- `source-pages/`, `documents/`, `manifest.json`: initial public-page copies and the manifest used by the importer; extracted text matches the API copies.
- `verification.json`: database counts and seven live semantic searches.
- `api-database-verification.json`: all 35 API/database normalized content-hash comparisons passed.

The importer completed with `{"total":35,"ingested":35,"failed":0}`. Provider IDs and normalized hashes were checked for duplicates before import. Source dates were checked against explicit numeric judgment dates where present. The extracted content excludes website navigation and advertising.

The API manifest can reproduce the same import using Node 22:

```sh
node --env-file=.env.local --import tsx scripts/ingest-corpus.ts --manifest corpus-private/2026-11-28-fifty/manifest-api.json
```

## Added judgments

| Source | Decision date | Area | Active passages |
| --- | --- | --- | ---: |
| [M/S Nopany Investments (P) Ltd vs Santokh Singh (Huf)](https://indiankanoon.org/doc/622982/) | 2007-12-10 | Tenancy / possession | 22 |
| [M/S Jeevan Diesels & Electricals Ltd vs M/S Jasbir Singh Chadha (Huf) & Anr](https://indiankanoon.org/doc/1378066/) | 2010-05-07 | Tenancy / possession | 9 |
| [Payal Vision Ltd vs Radhika Choudhary](https://indiankanoon.org/doc/182045770/) | 2012-09-20 | Tenancy / possession | 15 |
| [R.V. Bhupal Prasad vs State Of Andhra Pradesh & Ors](https://indiankanoon.org/doc/518480/) | 1995-08-11 | Tenancy / possession | 22 |
| [Bajaj Auto Limited vs Behari Lal Kohli](https://indiankanoon.org/doc/69305/) | 1989-08-08 | Tenancy / possession | 9 |
| [The Calcutta Credit Corporation Ltd., & ... vs Happy Homes (P) Ltd](https://indiankanoon.org/doc/123771/) | 1967-10-23 | Tenancy / possession | 23 |
| [Smt. Shanti Devi vs Amal Kumar Banerjee](https://indiankanoon.org/doc/582518/) | 1981-01-09 | Tenancy / possession | 7 |
| [Shyam Lal vs Deepa Dass Chela Ram Chela Garib Dass](https://indiankanoon.org/doc/180629618/) | 2016-07-05 | Tenancy / possession | 15 |
| [Namdeo Lokman Lodhi vs Narmadabai And Others](https://indiankanoon.org/doc/236012/) | 1953-02-27 | Tenancy / possession | 31 |
| [Associated Hotels Of India Ltd vs R. N. Kapoor](https://indiankanoon.org/doc/1719430/) | 1959-05-19 | Tenancy / possession | 32 |
| [C.M. Beena And Anr vs P.N. Ramachandra Rao](https://indiankanoon.org/doc/1102621/) | 2004-03-22 | Tenancy / possession | 14 |
| [M. C. Chockalingam & Ors vs V. Manickavasagam & Ors](https://indiankanoon.org/doc/489786/) | 1973-10-31 | Tenancy / possession | 25 |
| [M/S. Atma Ram Properties (P) Ltd vs M/S. Federal Motors Pvt. Ltd](https://indiankanoon.org/doc/309033/) | 2004-12-10 | Tenancy / possession | 20 |
| [C. Albert Morris vs K. Chandrasekaran & Ors](https://indiankanoon.org/doc/960486/) | 2005-10-26 | Tenancy / possession | 44 |
| [Raptakos Brett And Co. Ltd vs Ganesh Property](https://indiankanoon.org/doc/1664373/) | 1998-09-08 | Tenancy / possession | 58 |
| [V. Dhanapal Chettiar vs Yesodai Ammal](https://indiankanoon.org/doc/1188309/) | 1979-08-23 | Tenancy / possession | 38 |
| [Shanti Prasad Devi And Another vs Hankar Mahtoand Others](https://indiankanoon.org/doc/1661071/) | 2005-07-11 | Tenancy / possession | 9 |
| [Delta International Ltd vs Shyam Sunder Ganeriwalla And Anr](https://indiankanoon.org/doc/1578200/) | 1999-04-09 | Tenancy / possession | 35 |
| [Abhinandan Jha & Ors vs Dinesh Mishra(With Connected Appeal)](https://indiankanoon.org/doc/49832/) | 1967-04-17 | Criminal procedure | 27 |
| [H. S. Bains Director Small ... vs The State (Union Territory Of ...](https://indiankanoon.org/doc/230938/) | 1980-10-10 | Criminal procedure | 17 |
| [India Carat Pvt. Ltd vs State Of Karnataka & Anr](https://indiankanoon.org/doc/1440864/) | 1989-02-15 | Criminal procedure | 21 |
| [Gangadhar Janardan Mhatre vs State Of Maharashtra And Ors](https://indiankanoon.org/doc/1456561/) | 2004-09-28 | Criminal procedure | 10 |
| [Minu Kumari And Anr vs The State Of Bihar And Ors](https://indiankanoon.org/doc/259068/) | 2006-04-12 | Criminal procedure | 12 |
| [Union Public Service Commission vs S. Papaiah & Ors](https://indiankanoon.org/doc/1830441/) | 1997-09-11 | Criminal procedure | 18 |
| [Hemant Dhasmana vs Central Bureau Of Investigation And Anr](https://indiankanoon.org/doc/1068306/) | 2001-08-17 | Criminal procedure | 15 |
| [Sri Bhagwan Samardha Sreepada ... vs State Of Andhra Pradesh & Ors](https://indiankanoon.org/doc/1308855/) | 1999-07-15 | Criminal procedure | 6 |
| [Dinesh Dalmia vs C.B.I](https://indiankanoon.org/doc/1128468/) | 2007-09-18 | Criminal procedure | 22 |
| [Pooja Pal vs Union Of India And Ors](https://indiankanoon.org/doc/14591172/) | 2016-01-22 | Criminal procedure | 81 |
| [Suresh Chand Jain vs State Of Madhya Pradesh & Another](https://indiankanoon.org/doc/1373794/) | 2001-01-10 | Criminal procedure | 11 |
| [Ram Lal Narang Etc. Etc vs State Of Delhi (Admn.)](https://indiankanoon.org/doc/889775/) | 1979-01-10 | Criminal procedure | 43 |
| [Tula Ram & Ors vs Kishore Singh](https://indiankanoon.org/doc/670039/) | 1977-10-05 | Criminal procedure | 20 |
| [M. Subramaniam vs S. Janaki](https://indiankanoon.org/doc/37685877/) | 2020-03-20 | Criminal procedure | 9 |
| [Lalita Kumari vs Govt.Of U.P.& Ors](https://indiankanoon.org/doc/10239019/) | 2013-11-12 | Criminal procedure | 93 |
| [Dilawar Singh vs State Of Delhi](https://indiankanoon.org/doc/919369/) | 2007-09-05 | Criminal procedure | 24 |
| [Priyanka Srivastava & Anr vs State Of U.P.& Ors](https://indiankanoon.org/doc/163299097/) | 2015-03-19 | Criminal procedure | 32 |

## Verification and deployment behavior

Verified at 2026-11-28T05:26:53.830Z: 50 public, ingested judgments; 1,265 active vectors; zero missing vectors. All vectors use `Xenova/bge-small-en-v1.5` and have 384 dimensions.

Seven live searches used the application's actual embedding provider and `PrismaVectorRepository.retrievePublicCorpus`. Results included new Jeevan Diesels and Shanti Devi passages for the tenancy scenario; Abhinandan Jha for the theft/further-investigation scenario; Minu Kumari, Gangadhar Mhatre and S. Papaiah for closure-report procedure; Ram Lal Narang for further investigation; C.M. Beena/Delta International for lease versus licence; and Atma Ram Properties for occupation charges.

The deployed application continues in `preloaded_corpus` mode against this same database. New research can use the expanded corpus immediately. Saving the working API key does not switch research into live API search mode. Existing saved reports retain their original evidence; fresh Gemini report generation over all 50 judgments was not repeated for this expansion.

Production refresh `dpl_DiZdkw9kfv3owdiYQ9HNeBV9mLoz` reached READY and serves the public alias. After deployment, homepage and login returned HTTP 200; the unauthenticated cases API returned HTTP 401.
