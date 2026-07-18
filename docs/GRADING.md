# Kanz AI Hackathon 2026 — Official Grading System (Source of Truth)

> Source: https://try.ka.nz/ai/grading (captured 2026-07-14)
> **Every feature, design decision, and submission material must be validated against this document.**
> Goal: **1st prize** → target **Gold tier (≥85)** with maximum margin.

---

## 1. Scoring Formula

```
Final Score = (Originality × 0.20) + (Technical Depth × 0.30) + (Impact × 0.30) + (Presentation × 0.20)
```

| Criterion | Weight | Official description | What judges look for |
|---|---|---|---|
| **Technical Depth** | **30%** | "How well was the solution built?" | Solid engineering implementation — a real pipeline, not a prompt wrapper |
| **Impact** | **30%** | "How meaningful is the problem and potential benefit?" | Real-world relevance, meaningful beneficiaries |
| **Originality** | 20% | "How novel and creative is the idea?" | Fresh thinking over derivative solutions |
| **Presentation** | 20% | "How clearly is the project communicated?" | Clarity across ALL materials |

**Strategic implication:** Impact + Technical Depth = 60% of the score. These two decide the winner.
Originality and Presentation (40%) are the tiebreakers among strong projects.

## 2. Tier Thresholds

| Tier | Score | Label |
|---|---|---|
| 🥇 **Gold** | **≥ 85** | "Hire-ready, exceptional" ← **our target** |
| 🥈 Silver | ≥ 70 | "Strong, recommended" |
| 🥉 Bronze | ≥ 55 | "Solid, promising" |
| Participant | < 55 | "In progress — keep building" |

## 3. Materials the judges review

1. **Resume PDF** — competency extraction (keep it updated & relevant to the project story)
2. **Project narrative** — problem, solution, build process, beneficiaries, vision
3. **Demo video + screenshots** — verification of a WORKING implementation
4. **Professional headshot + identity info**

## 4. Hard Verification Rules ⚠️ (instant penalties)

- ❌ Demo video **must show functioning AI tools/agents actively working** — not slides, not mockups
- ❌ **AI-generated concept images are automatically detected and PENALIZE the score** → use ONLY real screenshots of the real app
- ❌ Submissions lacking a live working demo → **administrative review**
- (Hardware/IoT projects must show device operation — not applicable to us)

## 5. Validation Checklist (run before every milestone & before submission)

### Technical Depth (30%) — "would an engineer call this well-built?"
- [x] **Official data pipeline:** 10,788 rows of the Lebanese MoPH `.xls` registry parsed
      into 5,763 normalized medications (`scripts/build_drug_dictionary.py`, reproducible)
- [x] **Regression-tested matcher:** 31 assertions from real prescriptions, all passing
      (`scripts/match_drug.py`); thresholds derived empirically, not guessed
- [x] **Two safety rules discovered by testing:** (1) clinic-setting drugs require ≥0.95
      match (the "Carbomax → CABOTAX/chemotherapy" finding); (2) IVIG "Octagam" was
      misclassified `home` and would have scheduled a 5-day infusion as daily pills
      (2026-07-15) — both are strong Tech-Depth talking points
- [x] **Vision dry run on 14 real photos:** 33 medication lines, 0 hallucinations, 2
      non-prescription reports correctly yielded 0 meds (`scripts/dryrun_vision.py`)
- [x] **Molecule/ATC enrichment + molecule-level safety:** second official MoPH source
      (National Drugs DB) scraped and joined (62% of the dictionary); enables generic-name
      matching and duplicate-therapy detection (`data/natdb-ingredients.tsv`, `match_drug.py`)
- [ ] Multi-step agentic pipeline visible: capture → vision extraction → drug-dictionary fuzzy match → confidence scoring → human confirm → autonomous scheduling → adherence tracking
- [ ] Structured JSON outputs with per-field confidence (not free-text prompting)
- [x] **Cross-verification of two official sources:** MoPH price list (brand/strength/price)
      + MoPH National Drugs DB (ATC/ingredient) reconciled per drug. (Box/barcode = stretch.)
- [ ] n8n automation actually wired (reminders), not simulated
- [ ] Error handling: blurry photo rejection, unmatched drug flow, edit path

### Impact (30%) — "does this matter?"
- [ ] Narrative names concrete beneficiaries (elderly / chronic / polypharmacy patients)
- [ ] Quantify the problem (medication non-adherence stats; 20-med real prescriptions)
- [ ] Safety framing explicit: **organizer & reminder, NOT medical advice**; human confirms before agent acts

### Originality (20%) — "have judges seen this before?"
- [ ] Positioned as "prescription-to-schedule AGENT", never "reminder app"
- [ ] Signature moments highlighted: handwriting → clean plan; box+Rx fusion; confidence-colored confirm screen
- [ ] Verified vs showroom: NO existing project does this (see COMPETITIVE-INTEL.md)

### Presentation (20%) — "is it instantly clear?"
- [ ] Demo video: real app, real photo, full loop shown (snap → extract → confirm → alarm fires → "I took it")
- [ ] 90-second story: messy real prescription → organized schedule (the contrast IS the wow)
- [ ] Zero AI-generated images anywhere in submission materials
- [ ] Narrative covers all 5 required beats: problem, solution, build process, beneficiaries, vision

## 6. Score self-estimate tracker

| Date | Originality /10 | Tech Depth /10 | Impact /10 | Presentation /10 | Weighted /100 | Notes |
|---|---|---|---|---|---|---|
| 2026-07-14 (plan) | 8.5 | 8.5 | 9 | 9 | ~87 | Pre-build estimate; must be earned |
