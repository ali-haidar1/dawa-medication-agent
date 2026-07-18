# Supabase migration kit — transition to Ali's own project

> Decision 2026-07-15: Lovable builder dropped; **Ali's own Supabase project "Dawa"**
> (region ap-south-1) is the production backend. This folder recreates everything the
> Lovable-provisioned backend had, from repo-local assets — nothing depends on Lovable.

## What's here

| File | Purpose |
|---|---|
| `schema.sql` | Tables (mirror `app/src/lib/types.ts`), pg_trgm matcher RPCs (mirror `scripts/match_drug.py` — thresholds 0.82/0.92, high-risk ≥0.95 incl. ATC L01), storage bucket, demo RLS |
| `functions/extract-prescription/index.ts` | Edge fn: photo → **Gemini 2.5 Pro (direct API key)** → JSON → verify → duplicate-therapy → insert + return `ExtractionResult` |
| `../scripts/smoke_test_extraction.py` | Deployed-function test against `curated/regional` ground truth |

## Deploy order (once MCP access or CLI login exists)

1. **Schema:** run `schema.sql` (MCP `apply_migration`, or dashboard SQL editor, or
   `supabase db push`).
2. **Dictionary:** run `seed/dict_001.sql` … `dict_006.sql` **in order** (MCP `execute_sql`
   or dashboard SQL editor) — pre-generated idempotent 1,000-row INSERT chunks from
   `data/drug-dictionary.csv` (regenerate: `python -X utf8 scripts/gen_dictionary_seed.py`).
   Fallback: dashboard Table Editor → Import CSV (column names match exactly).
   Verify: `select count(*) from drug_dictionary;` → 5763.
3. **Matcher parity check (do NOT skip):** run the SQL twins of the regression cases —
   `select * from match_drug_brand('Rixathon 500mg IV');` → RIXATHON/high/clinic ·
   `('Doxycline 100')` → DOXYCYCLIN/medium · `('Traxol')` → **0 rows** ·
   `('Carbomax')` → **0 rows** · `select * from match_drug_molecule('Clopidogrel');` →
   CLOPIDOGREL with brands. pg_trgm similarity ≠ difflib ratio, so scores WILL differ
   slightly — if a case lands on the wrong side of a threshold, adjust the SQL constants,
   never the Python (Python is the spec).
4. **Secrets:** dashboard → Edge Functions → Secrets → add `GEMINI_API_KEY`
   (aistudio.google.com, free tier; same key as `app/server/.env`). Optional:
   `GEMINI_MODEL` to override the default `gemini-3.5-flash` (chosen 2026-07-15 —
   free tier has NO 2.5-pro quota; see OCR-TEST-LOG model re-selection entry).
5. **Function:** `supabase functions deploy extract-prescription --no-verify-jwt`
   (or MCP `deploy_edge_function`).
6. **Smoke test:** `python -X utf8 scripts/smoke_test_extraction.py` — uploads
   rx1 + a negative control, POSTs the function, asserts against
   `assets/prescriptions/curated/regional/groundtruth.json`.
7. **App wiring:** Ali puts the project URL + anon key in `app/.env.local`
   (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) — then the `api.ts` wiring pass begins.

## Deploy status (2026-07-18, project `rqrgsquxwwdstautgotn`)

✅ Schema + RPCs applied (rebuilt after the wipe — see below) · ✅ 5,763 dictionary rows ·
✅ 7 replay fixtures in `demo_extractions` · ✅ `extract-prescription` **v6, ACTIVE,
verify_jwt=true** · ✅ matcher parity **23/23** (Bug #6 fixed 07-17: difflib ported to SQL) ·
⚠️ `GEMINI_API_KEY` secret **unverified since the wipe** — replays don't exercise it; if a
live scan errors "secret is not set", re-add it in the dashboard.

## 🔥 Disaster recovery (written 2026-07-18, after this actually happened)

**Pausing the Supabase project can return an EMPTY database** — no tables, no functions,
no migration history, no data. Edge functions survive (platform-level). **Don't pause.**

If it happens again, recovery is ~15 minutes:

1. **Schema + RPCs:** apply `supabase/migrations/00_*.sql` … `11_*.sql` **in numeric
   order** (MCP `apply_migration` or the SQL editor). These 12 files are the complete
   history — initial schema, warnings + schedule generator, replay table, the two
   never-back-date fixes, `dose_slots` single-source, `rebuild_medication_doses`, the
   difflib port (Bug #6), the short-raw gate (Bug #9), noise-token sync, `notified_at`,
   `display_name`.
2. **Dictionary (5,763 rows):** stage + load via storage (RLS is select-only for anon, so
   the rows come in through a signed URL read by `http_get` as postgres):
   ```
   python -X utf8 -c "<stage supabase/seed/drug-dictionary.json to the bucket, print signed URL>"
   ```
   then in SQL:
   ```sql
   create extension if not exists http with schema extensions;
   with payload as (select (extensions.http_get('<SIGNED URL>')).content::json as doc)
   insert into drug_dictionary (brand_name, match_name, strengths, form, setting_default,
                                price_lbp, status, atc, ingredient, molecule, generic)
   select r.* from payload p, json_populate_recordset(null::drug_dictionary, p.doc) r;
   ```
   ⚠️ A client-side timeout can still commit server-side — **verify `select count(*) →
   5763`** and dedupe by `id` if it doubled.
3. **Replays:** `python -X utf8 scripts/seed_demo_extractions.py` (prints a signed URL),
   then the same `http_get` pattern with `jsonb_populate_recordset(null::demo_extractions, …)`
   and `on conflict (image_sha256) do update`.
4. **Demo state:** `supabase/seed/demo-history-seed.sql` (film start state) and/or
   `supabase/seed/demo-state-snapshot.json` → `demo_snapshot_*` → `demo-state-restore.sql`.
5. **Verify parity before trusting anything** — see the checks in step 3 of the deploy
   order; expected: `Doxycline 100`→DOXYCYCLIN/medium/0.8421, `Traxol`/`Carbomax`/`Sapof`
   → 0 rows, `Curam`→1.00, `claritin`→CLARITINE/0.9412.

Last resort if `supabase/migrations/` is ever lost too: every `apply_migration` call is
recorded verbatim in the Claude session transcripts under
`~/.claude/projects/D--work-AI-Hackathon-Kanz-2026/*.jsonl` — that is how these files were
reconstructed on 2026-07-18.

## Known-limitations register (be honest if a judge asks)

- RLS is demo-permissive (single demo user, no auth). Post-hackathon: real auth + owner policies.
  Supabase's security advisor flags these 4 policies — intentional, documented.
- ~~`--no-verify-jwt`~~ — **resolved**: deployed with `verify_jwt=true`. The app (supabase-js)
  and `scripts/smoke_test_extraction.py` both send the anon key as a bearer JWT, so nothing
  needed loosening.
- ⚠️ **Bug #6 — SQL matcher diverges from the Python spec (OPEN).** pg_trgm `similarity()` and
  difflib's ratio are different metrics; the 0.82/0.92/0.95 constants were derived for difflib.
  Deployed SQL therefore does exact-match + safety gates only, and refuses the two
  misreading-correction cases (`Doxycline`→DOXYCYCLIN, `Magni B6`→MAGNE B6) that the spec
  accepts as 🟡 medium. Fail-safe, but the "corrects misreadings" claim is not currently true
  of the deployed app. Full analysis + recommended fix: `docs/OCR-TEST-LOG.md` (2026-07-15 night).
