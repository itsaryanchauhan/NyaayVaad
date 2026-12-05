# Corpus expansion — 30 November 2026

Added 50 new public judgments using the configured authenticated Indian Kanoon API. The live corpus increased from 76 to 126 ingested documents, with 5,719 active embedded passages, zero missing vectors, and 384 dimensions throughout. All 50 normalized source hashes match the database; no pre-existing provider IDs or content hashes were selected.

The additions cover consumer disputes, employment, maintenance/domestic violence, contracts and motor accident compensation, plus related decisions returned by the source. This is a search-selected expansion, not a claim of comprehensive coverage or current legal validity.

The first import succeeded for 49 documents. The 2.3 MB S.P. Gupta judgment generated 1,637 passages and succeeded on retry with a longer operator-only transaction timeout. Application runtime limits were not changed.

Five live semantic searches returned newly added documents. Consumer, maintenance, contracts and motor compensation searches returned directly relevant additions; the unpaid-salary query returned mixed results, so employment relevance still needs improvement. No new end-to-end generated report was tested for this expansion.

Ignored local provenance and source text: `corpus-private/2026-11-30-additions/`. Includes authenticated document HTML, extracted text, manifest, retrieval queries, normalized hashes, and database/vector verification. Credentials are not included. Existing saved reports retain their original evidence.

## Added judgments

| Judgment | Date | Passages |
| --- | --- | ---: |
| [Canara Bank vs Kavita Chowdhary on 15 April, 2026](https://indiankanoon.org/doc/146066286/) | 2026-04-15 | 44 |
| [U.P.Power Corporation Ltd. & Ors vs Anis Ahmad on 1 July, 2013](https://indiankanoon.org/doc/55216283/) | 2013-07-01 | 41 |
| [Jacob Mathew vs State Of Punjab & Anr on 5 August, 2005](https://indiankanoon.org/doc/871062/) | 2005-08-05 | 53 |
| [Pioneer Urban Land And Infrastructure ... vs Govindan Raghavan on 2 April, 2019](https://indiankanoon.org/doc/154279163/) | 2019-04-02 | 17 |
| [Faqir Chand Gulati vs Uppal Agencies Pvt. Ltd. & Anr on 10 July, 2008](https://indiankanoon.org/doc/1048731/) | 2008-07-10 | 33 |
| [Kusum Sharma & Ors vs Batra Hospital &Med.Research Centre ... on 10 February, 2010](https://indiankanoon.org/doc/29738758/) | 2010-02-10 | 45 |
| [Ireo Grace Realtech Pvt. Ltd. vs Abhishek Khanna on 11 January, 2021](https://indiankanoon.org/doc/3495097/) | 2021-01-11 | 68 |
| [M/S. Spring Meadows Hospital & Anr vs Harjol Ahluwalia Through, K.S. ... on 25 March, 1998](https://indiankanoon.org/doc/1715546/) | 1998-03-25 | 21 |
| [L.I.C. Of India vs Anuradha on 26 March, 2004](https://indiankanoon.org/doc/458197/) | 2004-03-26 | 14 |
| [M/S Emaar Mgf Land Limited vs Aftab Singh on 10 December, 2018](https://indiankanoon.org/doc/60243004/) | 2018-12-10 | 49 |
| [Workmen Of Messrs Firestone Tyre ... vs Management & Others (With Connected ... on 6 March, 1973](https://indiankanoon.org/doc/1333489/) | 1973-03-06 | 68 |
| [Raghubir Singh vs Gen.Manager,Haryana Roadways,Hissar on 3 September, 2014](https://indiankanoon.org/doc/96728565/) | 2014-09-03 | 44 |
| [Usha Breco Mazdoor Sangh vs Management Of M/S. Usha Breco Ltd. & Anr on 29 April, 2008](https://indiankanoon.org/doc/734499/) | 2008-04-29 | 24 |
| [Neeta Kaplish vs Presiding Officer Labour Court And Anr on 4 December, 1998](https://indiankanoon.org/doc/1790495/) | 1998-12-04 | 21 |
| [Workmen Of Messrs Firestone Tyre ... vs Management & Others (With Connected ... on 6 March, 1973](https://indiankanoon.org/doc/118025507/) | 1973-03-06 | 68 |
| [Rajnesh vs Neha on 4 November, 2020](https://indiankanoon.org/doc/117541087/) | 2020-11-04 | 88 |
| [Indore Development Authority vs Manoharlal And Ors. Etc. on 6 March, 2020](https://indiankanoon.org/doc/49625991/) | 2020-03-06 | 426 |
| [S.P. Gupta vs Union Of India & Anr on 30 December, 1981](https://indiankanoon.org/doc/112850760/) | 1981-12-30 | 1637 |
| [Steel Authority Of India Ltd. & Ors. ... vs National Union Water Front Workers & Ors on 30 August, 2001](https://indiankanoon.org/doc/277653/) | 2001-08-30 | 112 |
| [Liverpool & London S.P. & I Asson. Ltd vs M.V. Sea Success I & Anr on 20 November, 2003](https://indiankanoon.org/doc/1147125/) | 2003-11-20 | 85 |
| [Mohd Abdul Samad vs The State Of Telangana on 10 July, 2024](https://indiankanoon.org/doc/7964121/) | 2024-07-10 | 98 |
| [Aditi Alias Mithi vs Jitesh Sharma on 6 November, 2023](https://indiankanoon.org/doc/182154741/) | 2023-11-06 | 19 |
| [Goverdhan vs The State Of Rajasthan on 3 November, 2026](https://indiankanoon.org/doc/180647521/) | 2026-11-03 | 19 |
| [Nikhat Parveen @ Khusboo Khatoon vs Rafique @ Shillu on 21 April, 2026](https://indiankanoon.org/doc/174760825/) | 2026-04-21 | 13 |
| [Indra Sarma vs V.K.V.Sarma on 26 November, 2013](https://indiankanoon.org/doc/192421140/) | 2013-11-26 | 48 |
| [Manish Jain vs Akanksha Jain on 30 March, 2017](https://indiankanoon.org/doc/185100634/) | 2017-03-30 | 14 |
| [Deoki Panjhiyara vs Shahshi Bhushan Narayan Azad & Anr on 12 December, 2012](https://indiankanoon.org/doc/154350889/) | 2012-12-12 | 15 |
| [Priyanka Chawla vs Amit Chawla on 8 January, 2016](https://indiankanoon.org/doc/175292065/) | 2016-01-08 | 3 |
| [Aishwarya Atul Pusalkar vs Mah.Housing & Area Devt.Auhority . on 27 April, 2020](https://indiankanoon.org/doc/154569001/) | 2020-04-27 | 18 |
| [Divisional Forest Officer vs Bishwanath Tea Co. Ltd on 5 May, 1981](https://indiankanoon.org/doc/248227/) | 1981-05-05 | 19 |
| [Man Kaur(Dead)By Lrs vs Hartar Singh Sangha on 5 October, 2010](https://indiankanoon.org/doc/1897611/) | 2010-10-05 | 32 |
| [Jagdish Singh vs Natthu Singh on 25 November, 1991](https://indiankanoon.org/doc/327478/) | 1991-11-25 | 16 |
| [Joshi Technologies International Inc vs Union Of India & Ors on 14 May, 2015](https://indiankanoon.org/doc/77081689/) | 2015-05-14 | 71 |
| [Life Insurance Corporation Of India vs Sanjeev Builders Private Limited on 1 September, 2022](https://indiankanoon.org/doc/79183688/) | 2022-09-01 | 50 |
| [State Of West Bengal vs M/S. B. K. Mondal And Sons on 5 December, 1961](https://indiankanoon.org/doc/197048/) | 1961-12-05 | 52 |
| [Motilal Jain vs Smt.Ramdasi Devi & Ors on 20 July, 2000](https://indiankanoon.org/doc/1041904/) | 2000-07-20 | 9 |
| [Mrs. Chandnee Widya Vati Madden vs Dr. C. L. Katiai, & Others on 25 March, 1963](https://indiankanoon.org/doc/1117400/) | 1963-03-25 | 6 |
| [Sri Ram Builders vs State Of M.P. & Ors on 25 April, 2014](https://indiankanoon.org/doc/172745283/) | 2014-04-25 | 39 |
| [Nandganj Sihori Sugar Co. Ltd., Rae ... vs Badri Nath Dixit And Ors on 24 April, 1991](https://indiankanoon.org/doc/1373997/) | 1991-04-24 | 11 |
| [Reshma Kumari & Ors vs Madan Mohan & Anr on 2 April, 2013](https://indiankanoon.org/doc/86908489/) | 2013-04-02 | 41 |
| [Smt. Kaushnuma Begum And Ors vs The New India Assurance Co. Ltd. And Ors on 3 January, 2001](https://indiankanoon.org/doc/484625/) | 2001-01-03 | 13 |
| [The Oriental Insurance Company Limited vs Meena Variyal & Ors on 2 April, 2007](https://indiankanoon.org/doc/1964308/) | 2007-04-02 | 29 |
| [Gujarat State Road Transport ... vs Ramanbhai Prabhatbhai & Another on 11 May, 1987](https://indiankanoon.org/doc/1541798/) | 1987-05-11 | 30 |
| [Pushpabai Purshottam Udeshi & Ors vs Ranjit Ginning & Pressing Co. (P) Ltd. & ... on 25 March, 1977](https://indiankanoon.org/doc/127577/) | 1977-03-25 | 33 |
| [Deepal Girishbhai Soni And Ors vs United India Insurance Co. Ltd., Baroda on 18 March, 2004](https://indiankanoon.org/doc/1093372/) | 2004-03-18 | 40 |
| [Mangla Ram vs The Oriental Insurance Company Ltd on 6 April, 2018](https://indiankanoon.org/doc/153452910/) | 2018-04-06 | 31 |
| [New India Assurance Co. Ltd vs Sadanand Mukhi & Ors on 18 December, 2008](https://indiankanoon.org/doc/1167918/) | 2008-12-18 | 13 |
| [Balram Prasad vs Kunal Saha & Ors on 24 October, 2013](https://indiankanoon.org/doc/35346928/) | 2013-10-24 | 141 |
| [Motor Owners Insurance Co. Ltd vs Jadavji Keshavji Modi & Ors on 29 September, 1981](https://indiankanoon.org/doc/1214148/) | 1981-09-29 | 32 |
| [Bharat Sanchar Nigam Limited vs M/S Nortel Networks India Pvt. Ltd. on 10 March, 2021](https://indiankanoon.org/doc/118956979/) | 2021-03-10 | 37 |
