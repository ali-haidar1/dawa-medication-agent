# Dawa — Kanz AI Hackathon 2026

**The agent that turns handwritten prescriptions into managed treatment plans.**
Snap a prescription → Claude vision extracts the medications → fuzzy-matched against a
drug database → patient confirms a confidence-colored checklist → the agent builds the
dosing schedule and sends WhatsApp reminders → adherence is tracked automatically.

> Goal: **1st prize** (Gold tier ≥85). Event: July 15–22, 2026. **Submission: July 20.**

## Repo map

| Path | Purpose |
|---|---|
| `docs/HANDOFF.md` | 👋 **START HERE** — complete project state, decisions, and open items |
| `app/` + `app/README.md` | 🖥️ **Working local frontend (built Jul 15)** — all screens vs mocked `api.ts`; dark/light, EN/AR RTL, chat assistant. README = full docs + wiring TODO |
| `docs/GRADING.md` | 🎯 **Rubric — source of truth.** Validate every decision against it |
| `docs/COMPETITIVE-INTEL.md` | Showroom analysis: what exists, what's saturated, our open lane |
| `docs/PROJECT-BRIEF.md` | Idea, agentic loop, OCR strategy, scope, demo plan |
| `docs/OCR-TEST-LOG.md` | Regression suite — baseline + every pipeline run |
| `docs/REFERENCES.md` | 🔗 All external sources, links, and data provenance |
| `prompts/extract-prescription.md` | Claude vision prompt + JSON schema + post-processing spec |
| `prompts/lovable-build-prompts.md` | 8 sequenced prompts to paste into Lovable |
| `data/drug-dictionary.csv` | **5,763 drugs from the official MoPH registry** (10 Jul 2026) |
| `scripts/build_drug_dictionary.py` | Rebuilds the dictionary from the MoPH `.xls` files |
| `scripts/match_drug.py` | Matcher + generic/duplicate-therapy logic + **31-case regression test** (`python scripts/match_drug.py`) |
| `scripts/dryrun_vision.py` | Vision dry-run harness over real photos (`dryrun-extractions.json`) |
| `data/natdb-ingredients.tsv` | ATC + active ingredient per brand, scraped from the MoPH National Drugs DB (enriches the dictionary) |
| `automation/n8n-reminders.json` | Importable n8n → WhatsApp reminder workflow |
| `submission/NARRATIVE.md` | Judged narrative draft (5 required beats) |
| `submission/demo-script.md` | 2-minute demo video shot list |
| `assets/prescriptions/` | rx1–rx3 test fixtures ⚠️ private — blur names before publishing |

## Stack

Lovable Cloud (React + Supabase) · vision via Lovable AI (`google/gemini-2.5-pro`) · n8n → Twilio WhatsApp

## Scoring formula (memorize)

```
Score = Originality×0.20 + TechDepth×0.30 + Impact×0.30 + Presentation×0.20    Gold ≥ 85
```

Hard rules: demo video must show the agent **actually working**; **AI-generated images are
auto-detected and penalized** → real screenshots only.

## Build order & gates

1. Lovable prompts 1–2 → schema + drug dictionary imported (**5,763 rows**, pg_trgm index)
2. Prompt 3–4 → **Day-1 gate:** rx1 photo → "Rixathon 500mg IV" extracted, dictionary-matched, `setting=clinic`
3. Prompt 5–6 → confirm screen colors correct; confirm → doses scheduled; "Took it" works
4. Prompt 7–8 → history + polish
5. n8n import → WhatsApp reminder fires → "TOOK" reply logs adherence
6. Dress rehearsal ×2 → film → narrative → **submit early July 20**

Re-run all 3 fixtures after every pipeline change; log in `docs/OCR-TEST-LOG.md`.

## Ali's setup checklist

- [ ] Lovable project + Supabase connected
- [ ] `ANTHROPIC_API_KEY` in Supabase edge function secrets
- [ ] n8n cloud account
- [ ] Twilio WhatsApp sandbox joined from phone
- [ ] rx1–rx3 photos saved to `assets/prescriptions/`
- [ ] Final app name confirmed (currently **Dawa**)
