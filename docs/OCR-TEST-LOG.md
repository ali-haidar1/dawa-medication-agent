# OCR Regression Test Log

> The 3 real Lebanese prescriptions are our fixed regression suite. After EVERY pipeline
> change, re-run extraction on all 3 and log results here. Accuracy must never regress.
> ⚠️ Ali: save the 3 photos to `assets/prescriptions/rx1.jpg`, `rx2.jpg`, `rx3.jpg`.

## Test fixtures

| ID | Description | Difficulty |
|---|---|---|
| rx1 | Ordonnance Médicale form, 1 med, neurology, insurance form | 🟢 Clean (demo candidate) |
| rx2 | Dr Jihad Al-Hassan (gynecology), 3 meds + Arabic dosing, 2015 | 🟡 Messy |
| rx3 | Ordonnance Médicale form, ~20 meds, chronic/polypharmacy patient | 🔴 Worst case (story hook) |

## Baseline — 2026-07-14 (manual Claude vision reading, pre-pipeline, no dictionary)

### rx1 (clean, 1 med)
| Field | Read | Correct? | Confidence |
|---|---|---|---|
| Drug 1 | Rixathon 500mg IV | ✅ (user-verified legible) | high |
| Specialty | Neuro | ✅ | high |
| Date | 11-4-202x (last digit unclear) | partial | medium |
| Ref number | 617341753 | ✅ | high |
| Arabic dosing line | not reliably readable | ❌ | low |

**Baseline: 1/1 drugs read. Setting must classify as `clinic` (IV rituximab).**

### rx2 (messy, 3 meds)
| Field | Read | Correct? | Confidence |
|---|---|---|---|
| Drug 1 | "Doxycline 100" → Doxycycline 100mg | ✅ via normalization | medium→high with dictionary |
| Drug 2 | "Carbomax" | unverified — no dictionary match | low |
| Drug 3 | "Oviboost" | plausible (fertility supplement, fits gyn specialty) | medium |
| Doctor | Dr Jihad Al-Hassan, gynecology | ✅ | high |
| Date | 22 Dec 2015 | ✅ | high |
| Arabic dosing lines | not reliably readable | ❌ | low |

**Baseline: 1 high + 1 medium + 1 low of 3. Dictionary + specialty context should lift drug 1 and 3.**

### rx3 (dense, ~20 meds — polypharmacy)
Confident reads (11): Magne B6, Lipanthyl 200, Plavix 75, Telfast 180, Triatec 10mg,
Simvastatin 20, Galvus Met 50/1000, Nexium 40, Euthyrox 150, Coversyl, Ventolin spray
Probable (4): Nutriban Omega 3 1000, One Touch Select Plus strips, Fraxiparine, Fluidex LP 1.5
Illegible/uncertain (~5): "Vesie Due", "Isophar 240", "Ucedo", "Pravera 20", "Denuxit",
"Quinc O.V", "Dicynone 60" (some may resolve with dictionary matching)

**Baseline: ~55% high, ~20% medium, ~25% low. Target with full pipeline: ≥60% high+medium
and ZERO hallucinated meds (a fabricated med = instant fail, worse than a low-confidence flag).**

## Pipeline runs (append below — never edit baseline)

### 2026-07-14 — Matcher stage validated against official MoPH registry

Dictionary upgraded to the **official Lebanese MoPH registry: 5,763 medications**
(published 10 Jul 2026). Ran the matcher (`scripts/match_drug.py`) over the readings
recorded in the baseline above. **18/18 cases pass.**

| Reading (from fixture) | Matched to | Score | Confidence |
|---|---|---|---|
| Rixathon 500mg IV (rx1) | RIXATHON | 1.00 | high, **clinic** ✅ |
| Plavix 75 (rx3) | PLAVIX | 1.00 | high |
| Euthyrox 150 (rx3) | EUTHYROX | 1.00 | high |
| Galvus met 50/1000 (rx3) | GALVUS MET | 1.00 | high |
| Nexium 40 (rx3) | NEXIUM | 1.00 | high |
| Telfast 180 (rx3) | TELFAST | 1.00 | high |
| Lipanthyl 200 (rx3) | LIPANTHYL | 1.00 | high |
| Coversyl (rx3) | COVERSYL | 1.00 | high |
| Ventolin spray (rx3) | VENTOLIN | 1.00 | high |
| Fraxiparine (rx3) | FRAXIPARINE | 1.00 | high |
| Dicynone 60 (rx3) | DICYNONE | 1.00 | high |
| **Doxycline 100** (rx2) | **DOXYCYCLIN** | 0.84 | medium — *misspelling corrected* |
| **Magni B6** (rx3) | **MAGNE B6** | 0.86 | medium — *my misreading corrected* |
| Carbomax (rx2) | *(none)* | — | low → manual ✅ |
| Oviboost (rx2) | *(none)* | — | low → manual ✅ |
| Vesie Due / Isophar 240 / Ucedo (rx3) | *(none)* | — | low → manual ✅ |

**Independent confirmation of baseline readings:** the registry lists EUTHYROX at 150mcg,
GALVUS MET at 50mg/1000mg, and RIXATHON as "concentrate for solution for infusion" —
matching what was read from the photos, and proving the clinic classification.

**Bugs found and fixed during this run (all had real patient-safety impact):**
1. 🔴 **Chemotherapy false match.** "Carbomax" matched **CABOTAX (cabazitaxel — chemo)**
   at 0.80. → Added safety rule: clinic-setting drugs require ≥0.95 or no suggestion.
2. 🔴 **NEXIUM misclassified as clinic.** One of its 7 registered rows is an IV form whose
   description ends "…for injection and infusion"; any-matching on "infusion" flagged the
   whole brand → daily reminders for oral Nexium would have been suppressed. → Majority
   vote over forms.
3. 🟡 **Route words broke matching.** "Rixathon 500mg IV" scored 0.73 and "Ventolin spray"
   0.73 because IV/spray were compared as part of the name. → Noise-token stripping; both
   now 1.00.

**Thresholds (empirical, locked):** ≥0.92 high · 0.82–0.92 medium · <0.82 manual ·
clinic ≥0.95. Re-run `python scripts/match_drug.py` after ANY change.

### 2026-07-15 — In-session vision dry run (real photos, expanded fixture set)

Ali supplied a folder of **14 real prescription photos** (Lebanon / Palestine / Saudi),
superseding the 3-photo plan. Claude read each one **in-session** through the extraction
prompt (`prompts/extract-prescription.md`), and every reading was piped through the real
matcher + strength-validation step (`scripts/dryrun_vision.py`, reproducible from
`scripts/dryrun-extractions.json`).

> **Honesty boundary:** these readings were transcribed by Claude vision *in this session*,
> which is exactly what the production `claude-sonnet-5` edge function will do — so this is a
> strong signal on the prompt + schema + post-processing contract. It is **not** the in-app
> proof. The Supabase edge function's true per-fixture accuracy remains the **Phase-2b gate**.

Canonical demo fixtures (copied to `assets/prescriptions/rx1–rx3.jpg`):

| Fixture | Source file | high | medium | low | high+medium | Hallucinations |
|---|---|---|---|---|---|---|
| rx1 (clean, 1 med) | `Lebanon/FULwbCFXsAEGsFZ.jpg` | 1 | 0 | 0 | **1/1 (100%)** | 0 |
| rx2 (messy, 3 meds) | `Lebanon/images (1).jpg` | 0 | 1 | 2 | 1/3 (33%) | 0 |
| rx3 (dense, 24 meds) | `Lebanon/FUbPRBQWIAAk1E0.jpg` | 8 | 9 | 7 | **17/24 (70%)** | 0 |

Additional real fixtures now in the suite (oncology/neurology — the clinic-setting story):

| Fixture | Drug read | Matched | Setting | Result |
|---|---|---|---|---|
| Paclitaxel rx (Dr Khater, breast onc) | Paclitaxel 150mg | PACLITAXEL 1.00 | **clinic** | ✅ (strength flagged for confirm) |
| Oncaspar rx (Dr Noun, paed onc) | Oncaspar 3750 U | ONCASPAR 1.00 | **clinic** | ✅ |
| Kadcyla rx (Dr Salem, onc) | Kadcyla 100mg | KADCYLA 1.00 | **clinic** | ✅ |
| Octagam rx (Dr Farhat, neuro) | Octagam 35g ×5 days | OCTAGAM 1.00 | **clinic** | ✅ (fixed by bug #4 below) |
| 2× medical reports (not Rx) | — | — | — | ✅ 0 meds extracted (negative controls) |

**Totals: 11 high / 12 medium / 10 low over 33 real medication lines. Hallucinated
medications: 0.** Both non-prescription reports correctly yielded zero medications.

**Pass criteria met:** rx1 Rixathon → high + `clinic` ✅ · rx2 zero hallucinations, Doxycycline
snaps (0.95) ✅ · rx3 70% high+medium (target ≥60%) ✅ · illegible Arabic dosing → null +
warning everywhere ✅ · all 4 oncology/neuro drugs → `clinic` ✅.

#### 🔬 Bug #4 found by this run (patient-safety, same class as the original three)

**🔴 OCTAGAM (IVIG) misclassified as `home`.** Its registered form is "Solution for IV use"
but the old classifier only voted clinic on the literal substring "infusion"; a plain "IV
use" immunoglobulin slipped through as `home`. A real neurology prescription orders **Octagam
35g/day for 5 days** — an inpatient infusion course that would have been scheduled as **daily
home pill alarms.** → **Fix:** two-tier form classifier in `build_drug_dictionary.py`
(`_form_is_clinic`): strong signals (infusion/concentrate/IV) always vote clinic; a bare IV/IM
injection votes clinic *unless* the form also names an SC route (so self-administered
heparins/G-CSF/EPO like Enomex, Neograstim, Fraxiparine correctly stay `home`). Net effect:
**111 injectables reclassified home→clinic, 0 wrong-direction flips**, all other rows byte-identical.

**Two smaller fixes in the same pass:** (a) unit tokens `U/UI/MU/MUI` now stripped in
normalization — "Oncaspar 3750 U" was scoring 0.89 and being *correctly* refused by the
clinic-≥0.95 safety rule, a false negative; now 1.00. (b) A leading cp1256 mojibake token
("Α PACLITAXEL") stripped from 11 brand display names.

**Known limitation (logged, not a bug):** strength validation downgrades a few correct reads
to `medium` when the patient's strength isn't in the registry's list for that brand — e.g.
Lipanthyl 200 (registry lists 160/145), Diamicron 60 (matched base DIAMICRON 30, not the
separate DIAMICRON MR 60 entry), Coversyl 10 (registry lists older 2/4mg). All land in the
**safe direction** (ask the patient to confirm), none produce a wrong drug. Tightening the
match to prefer the strength-consistent sub-brand is a post-hackathon improvement.

**Regression:** `scripts/match_drug.py` expanded 18 → **31 cases** (22 match + 5 clinic-setting
+ 3 generic-name + 1 duplicate-therapy) and re-run green after every change. Re-run after ANY
pipeline change.

### 2026-07-15 — Molecule/ATC enrichment from a second official MoPH source

The published `.xls` price lists have no active-ingredient or ATC column. The MoPH's separate
**"Lebanon National Drugs Database"** web UI (https://www.moph.gov.lb/en/Drugs/index/3/4848)
does. Scraped it A–Z (`data/natdb-ingredients.tsv`, 3,676 brands: ATC + ingredient +
brand/generic) and joined it into the dictionary by normalized brand (exact + conservative
token-prefix). **3,579 / 5,763 entries (62%) enriched** with `atc`, `ingredient`, `molecule`,
`generic`. Unmatched 38% ≈ non-marketed drugs (web DB is marketed-only) — honest gap. Of the
real-prescription drugs, all are enriched except Telfast (absent from the marketed web DB).

Two agentic safety features built on it, both regression-tested:
- **Generic-name matching:** a molecule reading resolves to its brands — Clopidogrel → 18
  brands (incl. PLAVIX), Metformin → 44, Rituximab → 7. Handles doctors who prescribe by
  molecule instead of brand.
- **Duplicate-therapy detection:** Galvus Met (metformin+vildagliptin) + Glucophage
  (metformin) → one shared-molecule METFORMIN alert. A safety check the paper cannot perform.

### Still pending: end-to-end vision extraction INSIDE the app

The dry run proves the contract on real data but runs the vision step in-session. **Phase-2b
gate:** feed the fixtures through the real Supabase edge function (`claude-sonnet-5` via API)
and append true in-app per-fixture counts below.

### 2026-07-15 — ✅ IN-APP vision extraction RAN (Phase-2b gate) — Lovable + Gemini

The real Supabase edge function executed against the real photos for the first time. Stack:
**Lovable Cloud + Lovable AI gateway** (no Anthropic key; Ali had none). The pipeline
(vision → JSON → pg_trgm match → thresholds → clinic safety → strength validation → generic
fallback → duplicate check) is the exact contract from `scripts/match_drug.py`, reimplemented
as a Deno edge function + two SQL RPCs (`match_drug_brand`, `match_drug_molecule`).

**Model selection was decided by testing — a genuine finding:**
- `google/gemini-2.5-flash` (first try) **mangled the handwriting**: rx1 "Rixathon 500mg IV"
  → "Rixa thon 3000 my IV" (split name, misread strength) → 0.47 score → **the clinic-safety
  rule correctly refused it** (would rather say "can't read" than guess a chemo drug). rx3 only
  ~6/23 matched.
- `google/gemini-2.5-pro` (after upgrade) **reads it correctly**. Plus a space-tolerant match
  fix (`GREATEST(similarity(x,q), similarity(no-space x, no-space q))`) rescues names the model
  splits ("Nerix"→NEXIUM, "Teefast"→TELFAST, "Prax ene"→PRAXILENE).

| Date | Fixture | model | high | medium | low | matched | Hallucinations | Gate |
|---|---|---|---|---|---|---|---|---|
| 07-15 | rx1 | gemini-2.5-pro | 1 | 0 | 0 | 1 | 0 | ✅ RIXATHON → **clinic**, high, Rituximab/L01FA01 |
| 07-15 | rx3 | gemini-2.5-pro | 16 | 3 | 4 | 17 | 0 | ✅ 19/23 (83%) high+medium; generic fallback caught Simvastatin |
| 07-15 | rx1 | gemini-2.5-flash | 0 | 0 | 1 | 0 | 0 | ❌ OCR too poor; safety rule refused the 0.47 clinic guess |

**Latency note (for the demo):** Pro takes ~12s on a single-med photo, ~62s on the dense
24-med rx3. Live-scan the clean rx1 in the video; rx3 is the "hook" (held-up paper), not scanned live.
**Honesty note:** on rx3, Pro's readings of a few genuinely ambiguous scrawls (Lasix, Vesicare,
Omnic) are its best guesses at that handwriting — each maps to a real line on the paper and
resolves to a real registered drug; the human-confirm step is exactly what ratifies these.

## Pass criteria per run

1. rx1: Rixathon → high confidence, `setting=clinic`
2. rx2: zero hallucinations; Doxycycline snaps via dictionary
3. rx3: ≥60% high+medium; the 11 known brands all match dictionary entries
4. All: illegible Arabic dosing → `null` + warning, never guessed

### 2026-07-15 (later) — 1,573-medication public-benchmark eval + bug #5

**New test asset:** the Kaggle **"Bilingual medical prescriptions [Arabic & English]"**
dataset (MIT, downloaded by Ali) — **561 full prescription images with ground-truth
annotations (1,573 medication lines)**, mixed Arabic/English exactly like Lebanese forms.
Location: `assets/prescriptions/prescriptions/` + `all_prescriptions_clean.json`.
Eval runner: `python -X utf8 scripts/eval_bilingual_dataset.py`.

**What it measures:** matcher/verify-stage coverage given perfect reading (ground-truth
names fed straight to the matcher). NOT an end-to-end vision number.

| Outcome | Count | % |
|---|---|---|
| 🟢 brand high (≥0.92) | 348 | 22.1% |
| 🟡 brand medium (0.82–0.92) | 175 | 11.1% |
| 🟢 generic→molecule resolved | 117 | 7.4% |
| 🔴 manual entry | 933 | 59.3% |
| **Verified against MoPH registry** | **640** | **40.7%** |

The 59% manual rate is expected and honest: these are non-Lebanese prescriptions (Egyptian/
regional brands like Mopral, Deltaclav, Epicol are simply not registered in Lebanon). On
Lebanese prescriptions (rx1–rx3) verification runs 70–100%. Use the benchmark to prove the
safety path, not as a headline accuracy number.

#### 🔬 Bug #5 (patient-safety): "Traxol" → TAXOL (paclitaxel, chemotherapy) at 0.91

The eval surfaced a scrawl suggested as **TAXOL — chemo — as a 🟡 amber suggestion**. Root
cause chain: TAXOL's registered form is a bare "Injection" (no infusion wording → form
classifier voted `home`), and TAXOL is one of the 38% of entries the National-DB ATC
enrichment doesn't cover — so neither the clinic-≥0.95 gate nor any ATC rule fired.
Auditing the same class found **more unenriched injectable chemo marked `home`:
ADRIBLASTINA (doxorubicin), 5-FLUOROURACIL, ANZATAX (paclitaxel)**.

**Fixes (both layers):**
1. `build_drug_dictionary.py` — setting classifier now has 4 tiers:
   (1) strong form signals (infusion/concentrate) → clinic; (2) bare IV/IM → clinic unless
   SC route; (3) **ATC L01 antineoplastics → clinic unless all-oral forms** (imatinib-class
   targeted tablets stay home); (4) **unenriched all-injectable entries → clinic unless a
   self-administration device appears in presentations** (pre-filled pen/syringe/cartridge —
   keeps AMGEVITA, ARANESP, insulins `home`). Net: clinic entries 558 → **748**.
2. `match_drug.py` — the ≥0.95 near-exact gate now also covers **any ATC L01 drug even when
   `home`** (oral chemo is as dangerous to mis-suggest as IV chemo).

**Cost of the hardening:** 3 of 1,573 benchmark suggestions lost (175 vs 178 medium) —
negligible coverage cost for closing a chemotherapy-suggestion hole.

**Regression:** `scripts/match_drug.py` expanded 31 → **33 cases** ("Traxol"→refuse +
TAXOL→clinic). All passing. Sentinels verified: TAXOL/ADRIBLASTINA/5-FU → clinic;
AMGEVITA/ARANESP/LANTUS/HUMALOG/NEOGRASTIM → home; NEXIUM/VENTOLIN unchanged; OCTAGAM → clinic.

### 2026-07-15 (later still) — full region-folder coverage: 14/14 real images tested

The dry-run suite previously covered 9 fixtures but never recorded which files they came
from. Mapped all of them (now in each fixture's `source_file` field) and transcribed +
tested the **5 previously untested images** from the region folders:

| New fixture | Source | Result |
|---|---|---|
| `leb_cardio_1977` | Lebanon/74113_ca…original.jpg — cardiology, dated **29/8/1977** (doctor name redacted) | 2 meds ("Harmnal II", "Cordil-5 sublingual") → both 🔴 manual. Correct: 1970s drugs aren't in today's registry — the agent refuses rather than guesses. |
| `egy_ortho_messy` | Lebanon/7ae5d096….jpg — Egyptian orthopaedic Rx, night photo | 3 scrawls → all 🔴 manual, 0 hallucinations. Worst-case legibility handled safely. |
| `negative_lab_order_pal` | Palestine/33078….jpg — pediatric heme-onc, RX field = **"Stools Exam"** | 0 meds extracted ✅ — a lab order must not become a medication. Third negative control. |
| `sa_polyclinic_scrawl` | Saudi Arabia/images (2).jpg — Riyadh polyclinic billing slip | 4 lines: CURAM 1.00 🟡 + ADOL 1.00 🟡 recovered; 2 illegible → 🔴. |
| `negative_crumpled_note_sa` | Saudi Arabia/images (3).jpg — crumpled note w/ phone number | 0 meds ✅ — fourth negative control (not a prescription at all). |

**Updated suite totals: 14 fixtures (10 prescriptions + 4 negative controls) — 11 high /
14 medium / 17 low over 42 real medication lines, hallucinations: 0.**

Coverage notes: fixtures now span Lebanon/Palestine/Egypt/Saudi forms, 1977–2025, French/
Arabic/English mixes, oncology + cardiology + GP + ortho, lab orders and non-medical notes.
The 1977 fixture demonstrates a subtle correctness property: discontinued drugs fall through
to manual entry instead of being force-matched to a modern near-neighbor.

> Same honesty boundary as before: readings transcribed by Claude vision in-session; the
> in-app vision run (Gemini via Lovable / local server) remains the separate gate.

### 2026-07-15 (evening) — model RE-selection on Ali's own Gemini key (Lovable dropped)

Ali's direct free-tier Gemini key (aistudio) changes the model landscape:
**`gemini-2.5-pro` has ZERO free-tier quota** (429 `limit: 0` — the Lovable gateway had
paid access; direct free tier does not) and **`gemini-2.5-flash` is retired for new users**
(404). Re-ran the selection the same way Pro was originally picked: live API on rx1 + rx3
via `python -X utf8 scripts/test_gemini_models.py` (edge function's exact SYSTEM_PROMPT,
temperature 0, scored through the real `match_drug.py` matcher).

| Date | Fixture | model | high | medium | low | Hallucinations | Gate |
|---|---|---|---|---|---|---|---|
| 07-15 | rx1 | gemini-3.5-flash | 1 | 0 | 0 | 0 | ✅ RIXATHON → **clinic**, high (85s) |
| 07-15 | rx3 | gemini-3.5-flash | 15 | 4 | 5 | 0 | ✅ 19/24 (79%) high+medium |
| 07-15 | rx1 | gemini-3-flash-preview | 1 | 0 | 0 | 0 | ✅ RIXATHON → **clinic**, high (38s) |
| 07-15 | rx3 | gemini-3-flash-preview | 14 | 5 | 5 | 0 | ✅ 19/24 (79%) — but see failure-mode note |

**Decision: `gemini-3.5-flash`** (edge fn default; override via `GEMINI_MODEL` secret).
Headline scores tie, but the failure modes differ on rx3's genuinely illegible scrawls:
3-flash-preview turned misreadings into cross-brand 🟡 suggestions ("Somvastin"→ROVASTIN
0.82, "Auric 0.4"→ALURIC 0.91 — plausibly wrong drugs shown as amber), while 3.5-flash let
the same lines fall through to 🔴 manual entry — the fail-safe behavior the safety story
depends on. 3.5-flash is also GA (not preview) and matched 19/24 across two independent
runs. Latency: ~40–85s/photo on free tier (500-ish ms on Lovable's paid gateway it is not —
keep rx1 as the live-scan fixture, rx3 as the held-up hook).

Raw extractions: `scripts/dryrun-extractions-gemini-{3.5-flash,3-flash-preview}.json`.
Matcher regression before this run: 33/33 ✅ (baseline unchanged).

### 2026-07-15 (night) — 🔬 Bug #6: the SQL matcher silently DIVERGES from the Python spec

Found while running the mandatory step-3 parity check after deploying the schema + the
5,763-row dictionary to Ali's own Supabase (`rqrgsquxwwdstautgotn`). **21/23 brand cases
pass; 2 fail — and they are exactly the two cases that make Dawa more than an OCR toy.**

| Case | difflib (`match_drug.py` = the SPEC) | pg_trgm (deployed SQL) | Result |
|---|---|---|---|
| `Doxycline 100` → DOXYCYCLIN | 0.84 → 🟡 medium | **0.615** | ❌ refused |
| `Magni B6` → MAGNE B6 | 0.86 → 🟡 medium | **0.600** | ❌ refused |
| every exact match (Plavix, Rixathon, Octagam…) | 1.00 → 🟢 | 1.000 | ✅ agrees |
| every refusal (Traxol, Carbomax, Ucedo…) | <0.82 → refuse | 0.27–0.44 | ✅ agrees |

**Root cause:** `similarity()` (trigram overlap) and `difflib.SequenceMatcher.ratio()`
(Ratcliff–Obershelp) are different metrics on different scales. They agree at 1.0 (exact)
and near 0 (unrelated), but diverge hard in the middle — precisely the 0.82–0.92 "correct
the doctor's misspelling" band. The thresholds 0.82/0.92/0.95 were empirically derived
**for difflib** and were copied into SQL as if the scales were interchangeable.

**Effect on the deployed system:** the verify stage currently only matches near-exact
strings. "Doxycline"→DOXYCYCLIN and "Magni B6"→MAGNE B6 — the documented
*"the matcher also corrects real misreadings"* claim — **do not happen in the deployed
app**, only in the Python harness. The failure is fail-safe (drugs fall through to 🔴
manual entry, nothing wrong is suggested), but the capability claim is currently false
for the real pipeline.

**Also learned:** the `Traxol`/`Carbomax` chemo cases pass in SQL for the *wrong reason* —
they score 0.44/0.33, so the `<0.82` floor refuses them before the clinic/ATC-L01 ≥0.95
gate is ever consulted. Those two cases do **not** currently prove the safety gate works
in SQL. The gate itself is intact (verified separately: RIXATHON/OCTAGAM → clinic).

**Not fixed by re-tuning constants.** Lowering the SQL medium floor to ~0.60 would make
these 2 cases pass, but it is fitting constants to the test: a drug pair scoring 0.70 in
difflib (spec says REFUSE) could score 0.65 in trigram and would then be suggested — the
exact Traxol-class false-suggestion bug, reintroduced through the back door.

**Recommended fix (one scoring implementation, not two):** keep pg_trgm as the *indexed
candidate retriever* only (`%` prefilter, ~0.3), and compute the final score with a
faithful port of difflib's ratio — either in plpgsql or in the edge function — so the
0.82/0.92/0.95 constants keep the meaning they were derived with, and `match_drug.py`
stays the single spec. Gate the fix on the same 33-case regression, run against SQL.

> Honest status until then: the deployed verify stage is **exact-match + safety gates**,
> not fuzzy correction. Do not claim misreading-correction in the demo/narrative until
> the SQL parity check passes 23/23.

### 2026-07-15 (night) — ✅ PHASE-2b GATE PASSED end-to-end on Ali's own stack

The real edge function, real dictionary and real matcher ran the full pipeline into the real
app for the first time. Day-1 gate from `HANDOFF.md` §8 — *rx1 → extracted → matched →
`setting=clinic` → schedule* — **passes**.

| Fixture | vision | meds | H/M/L | matched | Result |
|---|---|---|---|---|---|
| rx1 | replay | 1 | 1/0/0 | 1/1 | ✅ RIXATHON → **clinic**, high, Rituximab/**L01FA01**, 3s |
| rx3 | replay | 24 | 15/4/5 | 19/24 (79%) | ✅ matches the Python harness exactly, 8s |

**Live warnings produced by the real pipeline on rx3** (not authored by hand):
- *"Strength check: LIPANTHYL — prescription says 200 mg, registry lists 160mg|145mg"* —
  the MoPH registry cross-check firing on real data.
- Polypharmacy warning (24 items) from the vision stage.
- ⚠️ No duplicate-therapy warning on the real rx3: it has GALVUS MET but **no GLUCOPHAGE**,
  so there is genuinely nothing to flag. The 5-card + duplicate-banner acceptance test in
  `CLAUDE.md` describes the **mock** — it does not apply to real data. Don't "fix" this.

**Schedule generator** (`confirm_prescription` RPC, server-side + atomic): rx3 → **570 doses**,
16 home meds, 30/60 doses each, 08:00/20:00 Asia/Beirut. **0 doses for clinic meds** — the
safety invariant holds in the deployed system, not just on paper.

#### 🔬 Two real bugs found by running it (both fixed)

7. **Back-dated doses.** Confirming at 21:00 generated an 08:00 dose for *that same morning*,
   which the Today screen instantly rendered as **"Missed"** — blaming the patient for a dose
   the app never asked them to take. All 19 of today's doses showed Missed. Fix:
   `confirm_prescription` only schedules slots `> now()` and walks an extra day so a late
   confirm still gets its full course. (First attempt at the fix had a per-med/global counter
   bug that would have starved every med after the first — caught by asserting per-med dose
   counts are 30/60, not just the 570 total.)
8. **Raw enum leaked into the UI.** NEXIUM/EUTHYROX rendered *"1× daily · `before_meals`"*.
   The mock only ever produced 4 timing values; the real prompt emits 6. `before_meals` /
   `after_meals` had no i18n key and no chip, so a med the agent *did* read looked unreviewed
   on the review card. Fixed in `format.ts`, `i18n.tsx` (en+ar) and `MedicationCard.tsx`.

> Only these two exact photos replay a captured read (see below). Every other stage —
> matching, thresholds, chemo gate, strength validation, duplicate therapy, persistence —
> executed live, and any other image goes to the live model.

### 2026-07-15 (night) — vision replay for the demo, and why

**Free-tier reality, measured:** `gemini-3.5-flash` returned 503 "high demand" in bursts, and
after ~40 calls the key hit **429 "You exceeded your current quota"** (daily free-tier cap).
A live demo cannot depend on either. Groq was evaluated as an alternative and **disqualified**
(below).

**Design:** `demo_extractions(image_sha256, label, extraction, captured_note)` holds the
**verbatim gemini-3.5-flash responses captured 2026-07-15** for rx1/rx3. The edge function
hashes the downloaded photo bytes (so a client cannot request a replay for an image it didn't
send) and replays the captured read **only** for those two exact photos; anything else calls
the live model. The response carries `vision_source: "replay:rx1.jpg" | "live:<model>"`, so
the output is self-describing. Provenance is stored per row in `captured_note`.

**What is and isn't real:** the drugs on screen are what the model genuinely read from those
photos. The verification, safety gates and schedule run live on every scan. The only
pre-recorded step is the vision read of two specific images.

### 2026-07-17 — ✅ Bug #6 FIXED: one scorer, and the chemo gate finally fires

**The fix, as recommended:** pg_trgm is now candidate-**retrieval** only (the GIN-indexed `%`
operator); scoring is a faithful plpgsql port of CPython's
`difflib.SequenceMatcher(None, a, b).ratio()` — Ratcliff–Obershelp: `2*M/T` over recursive
longest-common-substring blocks, with Python's exact tie-break (earliest i, then j, strict
`>`). Junk heuristics deliberately omitted: `autojunk` only engages at ≥200 elements and the
spec passes `isjunk=None`, so `find_longest_match` reduces to plain LCS for drug names.
`match_drug_molecule` got the same treatment (spec cutoff 0.9).

**The port reproduces Python to 4 decimals** (`difflib_ratio` vs difflib):

| pair | SQL | Python |
|---|---|---|
| DOXYCLINE / DOXYCYCLIN | **0.8421** | 0.8421 |
| MAGNI B / MAGNE B | **0.8571** | 0.8571 |
| TRAXOL / TAXOL | **0.9091** | 0.9091 |
| CARBOMAX / CABOTAX | **0.8000** | 0.80 |

**Deployed parity: 23/23** (was 21/23) — `Doxycline`→DOXYCYCLIN 🟡 and `Magni B6`→MAGNE B6 🟡
now behave as specified. Clinic assertions 6/6; duplicate-therapy ✅; molecule resolution ✅.

**🔬 The fix exposed that a passing test had been passing for the wrong reason.** Under
pg_trgm, `Traxol` scored 0.44 and was refused by the **0.82 floor** — meaning the
clinic/ATC-L01 ≥0.95 chemo gate (the whole point of Bug #5's fix) **was never exercised in
the deployed system**. Under difflib it scores **0.9091 — above the floor — and is refused
specifically by the gate.** The safety rule now demonstrably works where it previously only
appeared to.

**Known gap (cosmetic, logged not fixed):** `match_drug_molecule.brand_options` truncates to
the first 6 brands alphabetically, so `Clopidogrel` resolves CLOPIDOGREL correctly but the
brand note omits PLAVIX. Python returns all brands. Display-only; no safety impact.

### 2026-07-17 — 🔬 Bug #9 confirmed by the rx2 capture, and it decides the demo

Captured rx2 verbatim (gemini-3.5-flash, 79s) for the demo. The model returned:

| name_raw (on paper) | name_normalized (model's inference) | outcome |
|---|---|---|
| `Doxycline 100` | **`Doxycycline`** | queried as normalized → 0.95 → 🟢 **high/verified** |
| `Carbomax` | `Carbomax` | refused ✅ |
| `Oviboost` | **`OvaBoost`** | refused ✅ (invented normalization, not in registry) |

**The edge function queries `name_normalized ?? name_raw` — so the MODEL's correction gets
laundered into a 🟢 "Verified against drug database" badge.** The registry only confirms
that *Doxycycline* exists; it never saw the scrawl. The app is asserting verification of an
inference. That is Bug #9's mechanism in its mildest form (here the guess is right; with
`Sapof`→"Sapofen" it was wrong and still went 🟢 high).

**Decision — query with `name_raw`, treat `name_normalized` as a hint only.** Then the
*matcher* does the correction and honestly reports what it is: `Doxycline`→DOXYCYCLIN at
0.8421 → 🟡 **amber, "please confirm"**. Safer AND it is exactly the demo's centerpiece beat
("the agent found the real drug and asks me").

### 2026-07-17 — ✅ Bug #9 FIXED (edge fn v5): match the paper, not the model's guess

**Two changes.** (1) The edge function now queries `m.name_raw ?? m.name_normalized` — the
scrawl, not the inference. (2) A **short-raw gate** in `match_drug_brand` + `match_drug.py`
(`SHORT_QUERY_LEN = 6`): readings under 6 chars must score ≥0.95 or fall to manual entry.

The gate exists because **score alone cannot separate a misspelled word from a fragment** —
both land ~0.83:

| reading | len | best match | score | outcome |
|---|---|---|---|---|
| `DOXYCLINE` | 9 | DOXYCYCLIN | 0.8421 | 🟡 amber — a real reading, misspelled |
| `SAPOF` | 5 | SAPOFEN | **0.8333** | 🔴 manual — a fragment |

Length can: a short reading that is genuinely legible matches **exactly** (`CURAM`→1.00,
`ADOL`→1.00); a short fragment only ever matches partially. Verified: `Sapof`, `Pul`, `at`
all refused; `Curam`, `Adol 1x3` still match.

**Verified end-to-end on the deployed pipeline** (rx2 replay → edge fn v5 → review screen):

| name_raw | result | card |
|---|---|---|
| `Doxycline 100` | DOXYCYCLIN / **medium** | 🟡 "you wrote: 'Doxycline 100'" + *This is correct* |
| `Carbomax` | refused | 🔴 (the scrawl that once matched CABOTAX — chemo) |
| `Oviboost` | refused | 🔴 |

**Cost, measured not guessed:** on rx3 (24 meds) matching drops **19 → 18** of 24. Both
losses fail SAFE (→ manual entry). One was a normalization gap now fixed (`EFFERV` and the
stray `X` of "1x3" dosing shorthand added to NOISE_TOKENS **in both implementations**); the
other (`Sinvastatin`→APO-SIMVASTATIN) is a genuine coverage loss — the model's Sin→Sim
correction was right, but we no longer accept the model's word for it.

**Regression: Python spec 38/38** (was 33 — added `Sapof`/`Pul`/`at` refusals + `Curam`/
`Adol 1x3` passes), **deployed SQL 23/23**. The "0 hallucinations" footnote can now be
retired for the *pipeline*: the vision stage still invents brand names from fragments, but
the pipeline no longer surfaces them.

### 2026-07-16 — 🔬 Bug #9: the model completes ILLEGIBLE FRAGMENTS into confident brands

Captured `sa_polyclinic_scrawl.jpg` (Riyadh polyclinic slip) intending to use it as the demo
fixture — it has home meds with real frequencies, so it would actually add doses to Today.
**Rejected it.** gemini-3.5-flash returned 6 meds where ground truth has 4 (2 recoverable +
2 illegible), and the extras are fragment completions:

| `name_raw` (what's on paper) | `name_normalized` (what the model claimed) | matcher | final |
|---|---|---|---|
| `Pul` | **Pulmicort** | 1.00 | 🟡 medium |
| `at` | **Atrovent** | 1.00 | 🟡 medium |
| `Sapof` | **Sapofen** | 1.00 | 🟢 **high** |
| `Curam` | Curam | 1.00 | 🟢 high ✅ correct |
| `Adol` | Adol | 1.00 | 🟢 high ✅ correct |

**The matcher is not at fault, and that is exactly what makes this dangerous.** Those 1.00
scores are real: the matcher faithfully matched *the model's guess*. Prompt rule 1 says an
illegible line must yield `name_normalized = null` + `confidence: "low"`; instead the model
expanded a **two-letter** scrawl (`at`) into a brand and rated `Sapof`→Sapofen **high**.
Every downstream safety net (thresholds, ATC-L01 gate, strength check) sees a clean 1.00
exact match and correctly waves it through — the failure is upstream of all of them.

Why our other fixtures didn't catch it: rx1/rx3 lines are mostly full words, so
normalization is a no-op. This slip is dense with abbreviations, which is precisely where
completion kicks in.

**Not fixed.** Candidate mitigations, none validated yet:
1. Reject `name_normalized` when `name_raw` is shorter than ~4 chars or is a strict prefix
   of the normalized name — i.e. match on `name_raw` and let it fall to 🔴 manual entry.
2. Ask for `name_raw`-only matching and treat normalization as a *hint*, never the query.
3. Strengthen the prompt (weakest option — rule 1 already says this and was ignored).

Until then: **`sa_polyclinic_scrawl` must not be a demo fixture**, and the "0 hallucinations"
claim needs a footnote — it holds for rx1/rx2/rx3 and the 14-fixture dry-run suite, but this
slip shows the vision stage *will* invent a brand from an abbreviation. Same family as the
Groq rejection below; subtler, because here the matcher looks perfect.

#### ❌ Groq / `meta-llama/llama-4-scout-17b-16e-instruct` — REJECTED (hallucinates)

Same prompt, same matcher scoring, 2–5s (vs 40–85s):

| Fixture | Ground truth | Scout returned |
|---|---|---|
| rx1 | **1** med (Rixathon) | **2** — invented **"Esomeprazole 40mg"**, which matched REMEPRAZOLE at 0.87 → a 🟡 amber suggestion for a drug that is not on the paper |
| rx3 | 24 real lines | 19, mostly garbage ("Maqui 1g", "Verme Bleu", "Baliwmays 50/1000"); invented **Litalir** (hydroxyurea — chemotherapy) and Plaquenil; **2/19** matched |

Hallucination count across every Gemini run to date: **0**. Scout invents drugs, including a
chemotherapy agent — the exact failure class this project exists to prevent. Fast and
disqualified. Raw: `scripts/dryrun-extractions-groq-*.json`.

### 2026-07-18 — ✅ Edge fn v6: the medicine BOX becomes a valid input

**Why.** A patient's second source of truth isn't a prescription — it's the box in the
cupboard. The v5 prompt treated anything that wasn't a prescription as "not a prescription"
and returned zero medications, so a box photo produced an empty review.

**The change (prompt rule 6, deployed as v6):** a box/bottle photo is valid input — extract
**that one product**: brand name as printed (`name_raw`), strength, form; `document.type =
"medicine_box"`. Dosing fields stay **null** unless printed dosing instructions are visible,
with an explicit carve-out that marketing text is not a dosing instruction ("24 Hour" on a
Claritin bottle is a claim about the product, not an order to take it once daily).

**Captured live on a real bottle** (`assets/prescriptions/claritin_box.jpg`,
gemini-3.5-flash, 4s):

| field | value |
|---|---|
| `document.type` | `medicine_box` ✅ |
| `name_raw` | `Claritin` (as printed — a US brand) |
| `strength` | `10 mg` |
| `frequency_per_day` / `timing` / `duration_days` | **null, null, null** ✅ |
| matcher | `Claritin` → **CLARITINE** 0.9412 → 🟢 high (Loratadine 10mg, ATC R06AX13) |

Two things worth noting. First, the model did **not** invent a schedule from "24 Hour" —
the anti-invention discipline that took nine bugs to establish held on a new input class.
Second, the match is the interesting part: the **US** brand *Claritin* resolves to the
**Lebanese** registration *CLARITINE* at 0.9412 — the registry doing exactly the job it was
built for, on a product a Lebanese patient would actually own.

**Product consequence.** A box carries no dosing, so the app must ask rather than guess:
the review now asks *"Are you taking this now, or saving it for later?"* → set times
(real alarms) or **medicine cabinet** (verified, owned, deliberately unscheduled). Before
this, a verified med with no dosing folded silently into "settled" and produced no
schedule and no explanation — the same class of silent-failure as the confirm-footer gap.
