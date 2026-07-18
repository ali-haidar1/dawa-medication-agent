# References & Sources

> Single index of every external source behind this project. All Kanz pages captured
> **2026-07-14** (day before the event) — **re-verify before submission** in case content changed.

## Kanz official (primary sources)

| Link | What it gave us | Documented in |
|---|---|---|
| https://try.ka.nz/ai/grading | **Grading rubric** — weights, tiers, verification rules | `docs/GRADING.md` |
| https://try.ka.nz/ai/ | **Agentic AI Showroom** — ~90 competing projects, category counts | `docs/COMPETITIVE-INTEL.md` |
| https://try.ka.nz/hack | Event dates, daily schedule, tools taught, prizes, registration | `docs/PROJECT-BRIEF.md` |
| https://try.ka.nz/hack/submit | Submission form; page title = **"Submit Your Agentic AI Project"** (the only explicit project-type requirement we found) | `docs/PROJECT-BRIEF.md` |
| https://www.ka.nz/ · https://www.kanz.ai/ | Organizer background (AI recruiting platform, Riyadh, Vision 2030) | — |
| contact@ka.nz | Organizer contact for eligibility questions | `docs/PROJECT-BRIEF.md` |

### ⚠️ Notable absence (verified, not an oversight)
`https://try.ka.nz/hack/rules` → **404. No published rules/terms/FAQ page exists.**
We found **no written rule** requiring projects to be built during the event, nor any
forbidding pre-existing projects. The only hard signals are the rubric's verification
rules (working demo required; AI-generated concept images penalized) and the "Agentic AI
Project" framing on the submit page. If eligibility ever matters, email contact@ka.nz.

## Event facts (captured 2026-07-14)

- **Dates:** July 15–22, 2026, live 6–9pm KSA · Free · No experience required
- **Scale:** ~44,554 registered at capture time; target 100,000 (Guinness World Record attempt)
- **Tools taught:** Lovable, Replit, n8n, Claude, NotebookLM, ElevenLabs, Magnific, Skywork, MiniStudio, Suno
- **Prizes:** 30 awards — MacBook Air, Bose headphones, smartwatches, Kindles
- **Certificate:** accredited LAU ACE certificate; projects visible to employers on Kanz

## Test fixtures (private — do not publish)

Three real Lebanese prescriptions supplied by Ali on 2026-07-14, analyzed for OCR
feasibility. Store at `assets/prescriptions/rx1–rx3.jpg`; readings logged in
`docs/OCR-TEST-LOG.md`. **Contain patient/doctor data — blur names before any use in
submission materials.**

## Technical documentation (for the build)

| Tool | Docs |
|---|---|
| Anthropic Messages API (vision) | https://docs.anthropic.com/en/api/messages · https://docs.anthropic.com/en/docs/build-with-claude/vision |
| Lovable | https://docs.lovable.dev/ |
| Supabase edge functions | https://supabase.com/docs/guides/functions |
| Postgres pg_trgm (fuzzy matching) | https://www.postgresql.org/docs/current/pgtrgm.html |
| n8n | https://docs.n8n.io/ |
| Twilio WhatsApp sandbox | https://www.twilio.com/docs/whatsapp/sandbox |

## Data provenance

### `data/drug-dictionary.csv` — ✅ OFFICIAL SOURCE (upgraded 2026-07-14)

**Built from the official Lebanese Ministry of Public Health drug registry.** Superseded
the earlier ~260-entry list that was compiled from model knowledge (that version is gone —
do not reintroduce it).

| | |
|---|---|
| **Source files** | `WebMarketed20260710.xls` (5,722 rows) + `WebNonMarketed20260710.xls` (5,066 rows) |
| **Published** | 10 July 2026 — "Drugs Prices According to the Exchange Rate Issued on 10/7/2026" |
| **Index page** | https://moph.gov.lb/en/Pages/3/3101/drugs-public-price-list- |
| **Direct links** | https://moph.gov.lb/userfiles/files/HealthCareSystem/Pharmaceuticals/DrugsPublicPriceList/10-7-2026/WebMarketed20260710.xls · .../WebNonMarketed20260710.xls |
| **Build script** | `scripts/build_drug_dictionary.py` (reproducible: `python -m pip install xlrd`) |
| **Result** | **5,763 distinct medications** (3,419 marketed, 361 clinician-administered) |
| **Registry fields used** | Brand name, Strength, Presentation, Form, Public Price LL |

**Fetching note:** `moph.gov.lb` returns **403 to plain HTTP fetchers**. Use a real browser
or `curl` with a normal `User-Agent`. Files are legacy `.xls` (BIFF8, code page 1256) →
parse with `xlrd`, and expect mojibake on French form names ("Comprimés Pelliculés").

**Safe narrative claim:** "matched against the official Lebanese Ministry of Public Health
drug registry — 5,763 registered medications, published 10 July 2026." ✅ This is now
literally true and independently verifiable by a judge.

**Known gaps (be honest if asked):** the price-list registry covers *registered medicines
only*, so supplements and medical devices are absent — e.g. Oviboost (fertility supplement)
and OneTouch Select Plus (glucose test strips) from our test prescriptions have no entry and
correctly fall through to manual entry.

### `data/natdb-ingredients.tsv` — ✅ SECOND OFFICIAL MoPH SOURCE (added 2026-07-15)

The `.xls` price lists have **no active-ingredient or ATC column**. The MoPH separately runs
the **"Lebanon National Drugs Database"** web UI, which does. We scraped it to close that gap.

| | |
|---|---|
| **Source** | https://www.moph.gov.lb/en/Drugs/index/3/4848 (browsable A–Z, plain GET, no login/CAPTCHA on results) |
| **Method** | 26 letter indexes fetched same-origin in the browser; table columns ATC · Name · B/G · Ingredients · Dosage · Form · Price |
| **Result** | **3,676 unique brands** with ATC + active ingredient + brand/generic flag |
| **Join** | merged into `drug-dictionary.csv` by normalized brand (exact + conservative token-prefix); **3,579 / 5,763 entries (62%) enriched** |
| **Columns added** | `atc`, `ingredient`, `molecule` (normalized), `generic` (B/G) |

**Honest coverage note:** the web DB lists *currently-marketed* products, so the 38% unjoined
are mostly non-marketed registrations plus a few brand-spelling variants (e.g. Telfast wasn't
present at scrape time). Every drug on our real test prescriptions except Telfast is enriched.
**Verifiable claim:** "cross-checked against two official MoPH sources — the public price list
(5,763 medications) and the National Drugs Database (ATC codes + active ingredients)."

**Enables (see `scripts/match_drug.py`):** generic-name matching (molecule → brands) and
duplicate-therapy detection (two brands, same molecule → safety alert).

**Optional future upgrade:** RxNorm (https://www.nlm.nih.gov/research/umls/rxnorm/) or WHO ATC
(https://www.whocc.no/atc_ddd_index/) for interaction checking and richer class grouping.

### Matching thresholds — empirically derived, not guessed
`scripts/match_drug.py` is the reference implementation + regression test (**31/31 passing**).
Thresholds: ≥0.92 high · 0.82–0.92 medium · <0.82 manual entry · **clinic-setting drugs
require ≥0.95**. That last rule exists because the illegible scrawl "Carbomax" matched
**CABOTAX (cabazitaxel — chemotherapy)** at 0.80. Re-run the test after any change.

### Public benchmark dataset (added 2026-07-15)

**"Bilingual medical prescriptions [Arabic & English]"** — Noor Alzoghby, Kaggle, MIT license.
https://www.kaggle.com/datasets/nooralzoghby/bilingual-medical-prescriptions-arabic-and-english
Downloaded manually by Ali → `assets/prescriptions/prescriptions/` (561 images) +
`all_prescriptions_clean.json` (1,573 annotated medication lines: name/dosage/frequency/
duration/instructions, raw + cleaned). Mixed Arabic/English within single documents.
Eval runner: `scripts/eval_bilingual_dataset.py`. Result 2026-07-15: 40.7% verified against
the MoPH registry, 59.3% correctly routed to manual entry (non-Lebanese brands — expected;
see docs/OCR-TEST-LOG.md). The eval surfaced safety bug #5 (Traxol→TAXOL chemo suggestion).
⚠️ Cite as "a 1,573-medication public benchmark", NOT as a Lebanese accuracy number.

## Claims used in the narrative — verify before submitting

- ✅ **VERIFIED 2026-07-15** — WHO adherence figure. Exact WHO wording: *"A number of
  rigorous reviews have found that in developed countries, adherence among patients
  suffering from chronic diseases averages only 50%"* and *"it is even lower in
  developing countries."* Source: WHO, *Adherence to Long-Term Therapies: Evidence for
  Action* (2003).
  - WHO press release (quote above): https://www.who.int/news/item/01-07-2003-failure-to-take-prescribed-medicine-for-chronic-diseases-is-a-massive-world-wide-problem
  - Full report PDF (PAHO mirror): https://www.paho.org/sites/default/files/WHO-Adherence-Long-Term-Therapies-Eng-2003.pdf
  - Narrative now attributes the figure to WHO explicitly (never assert it as our own
    finding). Note: the "developed countries" qualifier is part of the claim — keep it;
    "even lower in developing countries" strengthens the Lebanon framing.
