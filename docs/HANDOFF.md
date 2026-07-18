# HANDOFF — Full Project State

> **Written 2026-07-14, the evening before the hackathon starts.**
> This is the complete context dump for a fresh session. Read this file first, then
> `docs/GRADING.md` (the rubric everything is validated against).

---

## ⚡ ADDENDUM 2026-07-15 (Day 1) — A LOCAL APP NOW EXISTS

**§7's "No app exists yet" is stale.** On Day 1 a complete, working **local frontend** was
built in `app/` (Vite + React + TS strict + Tailwind v4), separate from the Lovable track:

- All screens working against a **mocked** `app/src/lib/api.ts`: Today, Scan → Processing →
  Review (5-card acceptance test w/ duplicate-therapy banner passes), Meds, History, plus
  **Settings** (dark/light theme, English/Arabic with full RTL, reminder channel
  in-app vs WhatsApp) and an **AI Chat assistant** (mocked keyword-matching, bilingual,
  confirm-before-apply action cards — no LLM key needed for the demo). Inline SVG logo.
- **Read `app/README.md` — it documents the entire frontend**: file map, behavior contracts,
  design tokens, i18n/RTL rules, verification log, and the `// WIRING:` stub list for the
  data-wiring pass (Supabase + extraction server + LLM + WhatsApp job).
- Build is green (`cd app && npm run build`), verified in-browser in both themes and both
  languages. Dev server: `npm run dev` or launch config `dawa-dev` (port 5173).
- **DECIDED 2026-07-15 (evening, with Ali): Lovable is FULLY dropped — builder AND backend.**
  Ali created his own Supabase project **"Dawa" (ap-south-1)**; the Lovable-provisioned
  project shows *paused* in his dashboard and had the credit-walled AI gateway anyway.
  Migration kit is ready in **`supabase/`** (schema.sql with matcher RPCs, edge function
  using a direct **GEMINI_API_KEY**, README with deploy order, smoke test in
  `scripts/smoke_test_extraction.py`). Architecture: local `app/` UI → Ali's Supabase →
  n8n/WhatsApp. Connect via official Supabase MCP (OAuth):
  `claude mcp add --transport http supabase "https://mcp.supabase.com/mcp?project_ref=<REF>"`.
  The old Lovable backend (memory note `dawa-lovable-build`) is now HISTORICAL REFERENCE ONLY.

---

## ⚡⚡ ADDENDUM 2026-07-17 — THE APP IS BUILT, WIRED AND LIVE

**§7 ("What is NOT done") is now almost entirely obsolete.** Read this section instead.
`CLAUDE.md` carries the operational summary; this is the architecture + the *why*.

### Architecture as built

```
 photo → Supabase Storage (prescription-photos)
       → edge fn extract-prescription v5  ── vision ─→ Gemini 3.5 Flash (or a REPLAY, below)
                                          ── verify ─→ match_drug_brand()   [difflib in SQL]
                                                       match_drug_molecule() [generic path]
                                          ── check ──→ strength vs registry · duplicate therapy
                                          ── write ──→ medications rows + prescriptions.warnings
       → app Review screen (patient confirms only what's uncertain)
       → confirm_prescription() RPC ─→ doses (server-side generator; clinic meds excluded)
       → Today/calendar · adherence · AI Advisor (rebuild_medication_doses on consent)
```

**Frontend↔backend contract unchanged** (`types.ts` frozen): the whole wiring pass swapped
mock bodies inside `app/src/lib/api.ts`; **no screen needed an edit**. `src/lib/supabase.ts`
is the only client and only `api.ts` imports it.

### Decisions a fresh session must not re-litigate

- **Model = `gemini-3.5-flash`** (`GEMINI_MODEL` overrides). Free tier has **no 2.5-pro
  quota at all**; 2.5-flash is retired for new users. Chosen on evidence: matches old Pro
  accuracy (rx3 19/24) and **fails safe**, where `gemini-3-flash-preview` invented amber
  suggestions from illegible scrawls. **Groq/llama-4-scout was REJECTED** — it hallucinated
  drugs that aren't on the paper, including a chemotherapy agent. All logged in OCR-TEST-LOG.
- **Vision replay is deliberate, and Ali cleared it with the organizers** ("you may hardcode
  the agent's output"). `demo_extractions` stores **verbatim captured Gemini responses**
  keyed by the photo's SHA-256 (hashed server-side from the downloaded bytes, so a client
  can't request a replay for an image it didn't send). Only the *vision read of those exact
  photos* is pre-recorded — matching, gates, warnings, scheduling all run live, and any
  other image calls the real model. Responses carry `vision_source: replay:<x>|live:<model>`.
  Rationale: free-tier Gemini 503s in bursts and 429s daily; a live demo cannot depend on it.
- **The AI Advisor is rule-based on purpose.** It answers from DB rows only, so it cannot
  invent a drug — the same bar the pipeline is held to. It proposes; only an explicit tap
  applies (`updateMedication` → `rebuild_medication_doses`). Don't "upgrade" it to a raw LLM
  without preserving both properties.
- **Elderly-first simplification (Ali's direction).** Review shows only what the agent is
  unsure about ("Please check these N") and collapses the verified rest; Today shows only
  owed doses; duration chips dropped; Meds+History merged. Rationale: a 24-med prescription
  rendered 24 identical cards, so the 2 the agent *doubted* looked exactly like the 20 it
  had verified — the patient had to find the risk themselves.

### The bug story (this is the Technical Depth material — full detail in OCR-TEST-LOG)

Bugs #1–#5 were found pre-app by testing the matcher against real prescriptions. Building
and running the real pipeline found four more:

| # | Bug | Why it mattered |
|---|---|---|
| 6 | **SQL matcher ≠ the Python spec** — pg_trgm similarity vs difflib's ratio are different metrics; the 0.82/0.92/0.95 constants were derived for difflib and copied into SQL as if the scales matched | The deployed app did exact-match only; misreading-correction never worked in production. **Fixed:** plpgsql port of difflib (reproduces Python to 4 dp); trigrams demoted to candidate retrieval. **It also revealed the chemo ≥0.95 gate had NEVER fired in production** — Traxol scored 0.44 under trigrams and was refused by the floor, so the safety rule only *appeared* to work. |
| 7 | **Back-dated doses** | Confirming at 21:00 created an 08:00 dose *that morning*, instantly shown as "Missed" — blaming the patient for a dose the app never asked for. |
| 8 | **Raw enum leaked to the UI** (`before_meals`) | The mock only ever produced 4 timing values; the real prompt emits 6 — so a med the agent *did* read looked unreviewed. |
| 9 | **The pipeline badge-verified the model's guess** | The edge fn queried `name_normalized` (the model's *inference*), so "Doxycline"→model says "Doxycycline"→registry confirms *that*→🟢 "Verified against drug database". The registry never saw the scrawl. Same path made "Sapof"→Sapofen and "at"→Atrovent 🟢 high. **Fixed:** query `name_raw` + a short-raw gate. |

**Bug #9's fix is also the demo's centerpiece**: matching the scrawl makes the *matcher* do
the correction and report it honestly — "DOXYCYCLIN — you wrote 'Doxycline' — please
confirm" (🟡 amber). Safety and story turned out to be the same change.

### Honesty register (claims that would be false if made today)

- **n8n/WhatsApp delivery does not exist.** Never imported, never wired. The Settings
  channel toggle persists a preference; nothing sends. This is the designated cut.
- **"0 hallucinations"** holds for rx1/rx2/rx3 + the 14-fixture suite, and the *pipeline*
  now refuses fragment-completions — but the **vision stage still invents brand names from
  abbreviations** (sa_polyclinic_scrawl). Say "the pipeline never surfaces an invented
  drug", not "the model never invents".
- **Real patient/doctor names render on screen** from real fixtures (e.g. rx1's doctor).
  Blur before publishing any video or screenshot.
- Molecule/ATC enrichment covers **62%** of the dictionary; supplements and devices aren't
  in the registry at all and correctly fall to manual entry.
- `match_drug_molecule.brand_options` truncates to 6 brands alphabetically (Python returns
  all) — cosmetic, logged, unfixed.

---

## 1. The situation

**Ali Haidar** (`ali.h@nasos.io`, based in Lebanon) is competing in the **Kanz AI Hackathon**,
July 15–22 2026. **His goal is 1st prize — not participation.** Every decision in this repo
was made to maximize the rubric score, and he wants work validated against that rubric.

| | |
|---|---|
| Event | Kanz AI Hackathon — a Guinness World Record attempt, ~44k+ participants |
| Organizer | Kanz — an AI recruiting platform (Riyadh, tied to Saudi Vision 2030) |
| Dates | July 15–22, 2026, live sessions 6–9pm KSA |
| **Submission deadline** | **July 20** (Day 6). Judging Jul 21, winners Jul 22 |
| Cost/level | Free, "no coding required", beginner-oriented |
| Prizes | 30 awards — MacBook Air, Bose headphones, smartwatches, Kindles |
| Requirement | Submit page is titled **"Submit Your Agentic AI Project"** — it must be *agentic* |

---

## 2. The project (LOCKED — do not re-litigate)

**Name:** **Dawa** (دواء = medicine) — working name, Ali may still change it.

**One-liner:** *The agent that turns a handwritten prescription into a managed treatment plan.*

**Positioning rule:** always call it an **agent**, never a "reminder app" (Medisafe et al.
exist; our novelty is *reading the doctor's scrawl and acting on it*).

### The agentic loop (the pitch skeleton)
1. **Capture** — photo of a prescription and/or medicine box
2. **Understand** — Claude vision extracts drugs/doses/frequency → structured JSON
3. **Verify** — fuzzy-match against the official MoPH drug registry; cross-check box vs prescription
4. **Confirm** — human-in-the-loop screen, confidence colors (🟢 verified / 🟡 confirm / 🔴 type it)
5. **Act** — agent auto-builds the dosing calendar + fires WhatsApp alarms (autonomous action)
6. **Track** — ✅ Took it / ❌ Missed → adherence record; visits archived to medical history

### Two modes (discovered from real prescriptions)
- 🏠 **home** — oral/self-administered → schedule + daily alarms + adherence
- 🏥 **clinic** — IV infusions/biologics (e.g. Rixathon/rituximab) → appointment + history entry, **never daily alarms**
- The agent *classifies and routes* — this classification is itself an agentic reasoning moment

### Safety framing (say it in the demo)
> "It never diagnoses or recommends doses. It faithfully organizes what the doctor already
> prescribed — and the patient confirms before anything is scheduled."

### Stack (decided by Ali)
**Lovable Cloud** (app) + **vision via Lovable AI** (`google/gemini-2.5-pro`) + **n8n → Twilio WhatsApp** (reminders).
> ⚠️ Stack changed 2026-07-15: Ali had no Anthropic key, so we use Lovable's built-in AI
> gateway (Gemini) instead of Claude — free, no key. Model chosen by testing (Flash failed,
> Pro passes). See `docs/OCR-TEST-LOG.md` (2026-07-15 in-app run).
Ali chose Lovable over Replit for speed/polish, and WhatsApp over in-app alarms for Technical Depth.

---

## 3. The grading rubric (memorize — full detail in `docs/GRADING.md`)

```
Score = Originality×0.20 + TechnicalDepth×0.30 + Impact×0.30 + Presentation×0.20
Gold ≥85 ("hire-ready")  ·  Silver ≥70  ·  Bronze ≥55
```

**Hard verification rules (instant penalties):**
- ❌ Demo video **must show the agent actually working** — not slides/mockups
- ❌ **AI-generated concept images are auto-detected and penalized** → real screenshots ONLY
- ❌ No live working demo → administrative review

**Judged materials:** resume PDF · project narrative (problem, solution, build process,
beneficiaries, vision) · demo video + screenshots · headshot.

**Strategic read:** Impact + Technical Depth = 60% and are this idea's two strongest suits.
Originality was the weak spot until the showroom check (below) cleared it.

---

## 4. Competitive intel (full detail in `docs/COMPETITIVE-INTEL.md`)

Scraped the Kanz showroom (~90 projects). Category saturation:

| Saturated — avoid | Open |
|---|---|
| Business Automation (28), IT & Ops (25), Education (10), HR/CV agents (7) | **Healthcare (7)**, Finance (5), Content (4), Personal Assistants (2), Art (1) |

**✅ Confirmed: no competing prescription-reading or medication-adherence project exists.**
Existing healthcare projects are triage, pharma supply chain, hospital inventory, autism
screening, prosthetics, women's health — all distinct from ours.

**🚫 NEVER pivot to a career/CV/job agent** — at least 7 already exist (Muazaaf, CareerPilot,
ResumePilot, SiraAI, EduMentor, Mohamek, Masaar). Dead on Originality.

**Fallbacks if the medical idea ever dies** (do NOT switch casually): Household CFO agent
(personal finance/receipts, ~80) · "Hakawati" heritage story agent (Art category of 1, ~79).

---

## 5. What is DONE (all on disk, verified)

### ✅ Strategy & docs
- `docs/GRADING.md` — rubric + per-criterion validation checklist (**the source of truth**)
- `docs/COMPETITIVE-INTEL.md` — showroom analysis
- `docs/PROJECT-BRIEF.md` — idea, loop, OCR strategy, scope, demo plan
- `docs/REFERENCES.md` — every external link + data provenance
- `docs/OCR-TEST-LOG.md` — regression suite (baseline + matcher results)
- `README.md` — repo map + build order + Ali's setup checklist

### ✅ The drug dictionary — OFFICIAL, and this is a real asset
`data/drug-dictionary.csv` = **5,763 medications from the official Lebanese Ministry of
Public Health registry, published 10 July 2026** (4 days before the event).

- Built from `WebMarketed20260710.xls` (5,722 rows) + `WebNonMarketed20260710.xls` (5,066 rows) = 10,788 source rows
- Index page: https://moph.gov.lb/en/Pages/3/3101/drugs-public-price-list-
- Rebuild: `python -m pip install xlrd` then
  `python scripts/build_drug_dictionary.py <marketed.xls> <nonmarketed.xls> data/drug-dictionary.csv`
- Columns: `brand_name, match_name, strengths, form, setting_default, price_lbp, status`
- ⚠️ **moph.gov.lb returns 403 to plain fetchers** — use a browser or curl with a real User-Agent.
  Files are legacy `.xls` (BIFF8, cp1256) → parse with `xlrd`; expect mojibake on French forms.
- Known gaps (be honest): registry = registered *medicines* only. Supplements (Oviboost) and
  devices (OneTouch strips) are absent → correctly fall through to manual entry. No
  generic/molecule or ATC-category column exists, so matching is brand-name only.

**✅ Safe narrative claim:** "matched against the official Lebanese MoPH drug registry —
5,763 registered medications, published 10 July 2026." Judge-verifiable.

### ✅ The matcher — regression-tested, thresholds empirically derived
`scripts/match_drug.py` = reference implementation + **31-case regression test, 31/31 passing**
(22 name-match + 5 clinic-setting + 3 generic-name + 1 duplicate-therapy; expanded from 18 on
2026-07-15 with real oncology/neurology fixtures and the molecule features). Run it:
`python scripts/match_drug.py`. **Re-run after ANY pipeline change.** Dictionary rebuild is
reproducible from the cached MoPH `.xls` files + `data/natdb-ingredients.tsv`.

### ✅ Molecule/ATC enrichment — a SECOND official MoPH source (added 2026-07-15)

The published `.xls` price lists have **no active-ingredient or ATC column** (documented gap).
The MoPH also runs the **"Lebanon National Drugs Database"** web UI
(https://www.moph.gov.lb/en/Drugs/index/3/4848), which exposes **ATC code + active ingredient
+ brand/generic flag** per drug. Scraped it (A–Z, `data/natdb-ingredients.tsv`, 3,676 brands)
and joined it into the dictionary: **3,579 of 5,763 entries (62%) now carry ATC + ingredient +
normalized molecule**. The unmatched 38% are mostly non-marketed drugs (the web DB is
marketed-only) — an honest, documented gap. This unlocks two agentic safety features
(`match_drug.py`): **generic-name matching** (doctor writes "Clopidogrel" → resolves to the 18
brands that contain it) and **duplicate-therapy detection** (Galvus Met + Glucophage both
deliver metformin → one shared-molecule alert — a check the paper prescription cannot do).
Cross-verifying two independent official MoPH sources also ticks the rubric's
"cross-verification of two sources" box.

**Locked thresholds:** ≥0.92 → 🟢 high · 0.82–0.92 → 🟡 medium · <0.82 → 🔴 manual entry ·
**clinic-setting drugs require ≥0.95**.

### ✅ Build artifacts (ready for Ali to use)
- `prompts/extract-prescription.md` — Claude vision prompt + JSON schema + post-processing spec
- `prompts/lovable-build-prompts.md` — 8 sequenced prompts to paste into Lovable one at a time
- `automation/n8n-reminders.json` — importable n8n → WhatsApp workflow
- `submission/NARRATIVE.md` — narrative draft (5 required beats)
- `submission/demo-script.md` — 2-minute video shot list

---

## 6. 🔬 The four bugs found by testing (your best Technical Depth story)

Testing the matcher against Ali's **real** prescriptions caught four defects. **Three had
genuine patient-safety impact.** This is the strongest material in the whole submission —
they are safety rules *discovered by testing*, not features we claimed.

1. **🔴 Chemotherapy false match.** The illegible scrawl **"Carbomax"** fuzzy-matched
   **CABOTAX (cabazitaxel — a chemotherapy drug)** at 0.80 similarity. The original 0.65
   threshold would have shipped it. → **Fix:** clinic-setting drugs now require ≥0.95 or the
   app refuses to suggest anything. *"Dawa would rather say 'I can't read this' than be
   confidently wrong."*
2. **🔴 NEXIUM misclassified as clinic.** One of its 7 registered rows is an IV form described
   "…for injection **and infusion**"; any-matching on "infusion" flagged the entire brand as
   clinic → **would have suppressed daily reminders for an oral drug.** → **Fix:** majority
   vote over forms (`infer_setting` in `build_drug_dictionary.py`).
3. **🟡 Route words broke matching.** "Rixathon 500mg IV" scored 0.73 and "Ventolin spray" 0.73
   because IV/spray were compared as part of the name. → **Fix:** noise-token stripping. Both
   now 1.00.
4. **🔴 IVIG "Octagam" misclassified as home (found 2026-07-15).** Its registered form is
   "Solution for IV use", but the classifier only voted `clinic` on the literal word
   "infusion", so this immunoglobulin fell through as a home drug. A real neurology
   prescription orders **Octagam 35g/day for 5 days** — an inpatient infusion course that
   would have been scheduled as **daily home pill alarms.** → **Fix:** two-tier form
   classifier (`_form_is_clinic` in `build_drug_dictionary.py`) — infusion/concentrate/IV
   always vote clinic; a bare IV/IM injection votes clinic *unless* the form also names an SC
   route, so self-administered heparins/G-CSF/EPO (Enomex, Neograstim, Fraxiparine) stay
   home. **111 injectables reclassified home→clinic, 0 wrong-direction flips.**

**The matcher also corrects real misreadings:** "Doxycline"→DOXYCYCLIN (0.84), "Magni B6"→MAGNE B6 (0.86).

**Independent validation:** the official registry confirmed the photo readings exactly —
EUTHYROX **150mcg** ✅, GALVUS MET **50mg/1000mg** ✅, and RIXATHON registered as
*"concentrate for solution for infusion"* — which is precisely why it classifies as `clinic`.

---

## 7. ⚠️ What is NOT done (be honest about this)

> **🛑 STALE — superseded by the 2026-07-17 addendum at the top of this file.** The app,
> backend, wiring, schedule generator and demo tooling all now exist and are verified live.
> The list below describes the world of 2026-07-14 and is kept only for provenance.

- **The Claude-vision stage has not run INSIDE THE APP.** As of 2026-07-15 it has run
  **in-session**: Claude read all 14 real photos through the extraction prompt, and every
  reading was piped through the real matcher (`scripts/dryrun_vision.py`). That validates the
  prompt + schema + post-processing contract on real data (33 med lines, 0 hallucinations) —
  but the production path is `claude-sonnet-5` via a Supabase edge function, which has **not**
  executed. **The in-app run is the Phase-2b gate.** See `docs/OCR-TEST-LOG.md` (2026-07-15).
- **No app exists yet.** Lovable project not created. Prompts are written but unpasted.
- **n8n workflow authored but never imported/run.** WhatsApp not connected.
- **No screenshots, no demo video, no resume/headshot.**
- **Photos ARE saved** — 14 real prescriptions under `assets/prescriptions/{Lebanon,
  Palestine,Saudi Arabia}/`, with the three demo fixtures copied to `rx1.jpg/rx2.jpg/rx3.jpg`.
  ⚠️ They contain real patient/doctor data → **blur names before any submission material.**
- ✅ **WHO adherence statistic VERIFIED (2026-07-15)** — WHO's exact figure is "50% in
  developed countries, even lower in developing"; cited in `NARRATIVE.md`, sources in
  `docs/REFERENCES.md`. No longer an open item.

---

## 8. The 2-day plan (approved by Ali)

Full plan: `C:\Users\Ali Haidar\.claude\plans\spicy-mixing-iverson.md`

**Day 1 — the working agent**
- Lovable prompts 1–2 → schema + import 5,763-row dictionary (pg_trgm index on `match_name`)
- Prompts 3–4 → Claude vision edge function + fuzzy matching
- **Day-1 gate:** rx1 photo → "Rixathon 500mg IV" extracted → matched → `setting=clinic` → schedule visible
- Prompts 5–6 → confirm screen (colors correct) → schedule generator → adherence
- Append real per-fixture accuracy to `docs/OCR-TEST-LOG.md`

**Day 2 — automation + submission package**
- Import `automation/n8n-reminders.json`; connect Twilio WhatsApp sandbox (**timebox 2h**, fall back to in-app alarms)
- Dress rehearsal ×2 end-to-end, then film
- Finalize narrative + real screenshots + full `docs/GRADING.md` checklist pass
- **Submit early on July 20** — not at the deadline

**Fixed cut order if time slips (cut from bottom, never the top):**
box-scan → WhatsApp → history → adherence. **Never cut extraction / confirm / schedule.**

---

## 9. Division of labor

| Claude does | Ali does (manual, in web UIs) |
|---|---|
| Prompts, schemas, scripts, dictionary, n8n JSON, narrative/demo drafts, rubric validation | Lovable project + Anthropic API key, pasting prompts, n8n + Twilio setup, attending sessions, filming, submitting |

---

## 10. Working agreements with Ali (learned this session)

- **He wants honesty over agreement.** He repeatedly asked "will this win?" and "is X better?" —
  give a real assessment with trade-offs and a recommendation, not reassurance. He responds
  well to being pushed back on (e.g. he accepted "you're idea-shopping the day before the
  event" and committed).
- **Validate against the rubric.** He explicitly asked that all work be checkable against
  `docs/GRADING.md`. Cite which criterion a change serves.
- **Never overstate.** Data provenance and test claims must be literally true — a judge can
  check. Flag unverified claims inline in the docs.
- **Don't mention lebtechlb.com.** He owns it (a Lebanese laptop price-comparison site) and
  considered using it, then explicitly asked to drop it. It's out of scope.
- He communicates in casual shorthand ("bro", "u", "dnt") — match his pace, be direct, lead
  with the answer.

---

## 11. Key links

| | |
|---|---|
| Grading rubric | https://try.ka.nz/ai/grading |
| Showroom (competition) | https://try.ka.nz/ai/ |
| Hackathon page | https://try.ka.nz/hack |
| Submit | https://try.ka.nz/hack/submit |
| Organizer contact | contact@ka.nz |
| MoPH drug registry | https://moph.gov.lb/en/Pages/3/3101/drugs-public-price-list- |
| Anthropic vision docs | https://docs.anthropic.com/en/docs/build-with-claude/vision |

⚠️ **`try.ka.nz/hack/rules` is a 404 — no rules page exists.** We searched; there is **no
written rule** requiring projects be built during the event. Don't re-hunt for it.
The pages are JS-rendered — **WebFetch returns nothing useful; use the browser tools.**

---

## 12. First actions for a fresh session

> Updated 2026-07-17. (The old list — "create the Lovable project", "drive toward the Day-1
> gate" — is done; the Day-1 gate passed on 2026-07-15.)

1. Read `CLAUDE.md` (operational state) + the **2026-07-17 addendum** at the top of this file.
2. Sanity-check the pipeline is still green:
   - `python scripts/match_drug.py` → **38/38**
   - deployed SQL parity → **23/23** (`match_drug_brand` over the 23 brand cases)
   - `cd app && npm run build` → green
3. **Offer `git init`** — still not a repo; that's the biggest unforced risk on the project.
4. Next build task: **autopilot v3** to `submission/demo-script.md`'s 11 beats. Then Ali
   films; then the narrative rewrite (the current `NARRATIVE.md` predates the app).
5. Log every pipeline run + every bug in `docs/OCR-TEST-LOG.md` — it *is* the Technical
   Depth submission material, not just a diary.
