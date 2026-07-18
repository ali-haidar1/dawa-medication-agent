-- Bug #9 gate: never suggest a brand from a SHORT, PARTIAL reading.
--
-- The vision model expands fragments into confident brands ("Sapof"→Sapofen at high,
-- "at"→Atrovent). Once the edge function queries name_raw (the scrawl) instead of the
-- model's name_normalized (its guess), those fragments hit the matcher directly — and
-- "SAPOF" vs SAPOFEN still scores 0.833, clearing the 0.82 floor. Score alone cannot
-- separate a misspelled WORD from a FRAGMENT:
--     DOXYCLINE (9 letters) → DOXYCYCLIN  0.8421   ← real reading, want 🟡
--     SAPOF     (5 letters) → SAPOFEN     0.8333   ← fragment,      want 🔴
-- Length can. A short reading that is genuinely legible matches EXACTLY (CURAM→1.0,
-- ADOL→1.0); a short fragment only ever matches partially. So: readings under 6 chars
-- must be near-exact (>=0.95) or we refuse and let the patient type it.
create or replace function match_drug_brand(query text)
returns table (
  brand_name text, match_name text, strengths text, form text, setting_default text,
  atc text, ingredient text, molecule text, score real, confidence text
) language sql stable
set search_path = public, pg_temp
as $$
  with q as (select normalize_drug_query(query) as qn),
  cand as (
    -- pg_trgm RETRIEVES (GIN-indexed, cheap); difflib scores. See Bug #6.
    select d.* from drug_dictionary d, q
    where q.qn is not null and d.match_name % q.qn
  ),
  best as (
    select c.*, difflib_ratio((select qn from q), c.match_name) as s
    from cand c
    order by s desc, c.match_name
    limit 1
  )
  select b.brand_name, b.match_name, b.strengths, b.form, b.setting_default,
         b.atc, b.ingredient, b.molecule, b.s,
         case when b.s >= 0.92 then 'high' else 'medium' end
  from best b, q
  where b.s >= 0.82
    -- high-risk drugs (clinic-administered or ATC L01 chemo, incl. oral) need near-exact
    and not ((b.setting_default = 'clinic' or coalesce(b.atc, '') like 'L01%') and b.s < 0.95)
    -- Bug #9: short readings need near-exact too — a 5-letter scrawl is a fragment
    and not (length(q.qn) < 6 and b.s < 0.95)
$$;