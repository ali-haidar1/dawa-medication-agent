-- Bug #6 fix: the SQL matcher scored with pg_trgm similarity while the SPEC
-- (scripts/match_drug.py) scores with difflib's SequenceMatcher.ratio(). They are different
-- metrics on different scales — they agree at 1.0/0.0 but diverge in the 0.82–0.92
-- "correct the doctor's misspelling" band, which is exactly where the thresholds live.
-- Result: the deployed app refused "Doxycline"→DOXYCYCLIN (0.84 spec vs 0.615 trgm).
--
-- Fix: ONE scoring implementation. pg_trgm keeps doing what it is good at — indexed
-- candidate retrieval via the `%` operator — and a faithful port of difflib's ratio does
-- the scoring. The constants now mean what they meant when they were derived empirically.
--
-- Ratcliff–Obershelp, as CPython implements it (Lib/difflib.py):
--   ratio = 2*M / T, M = total size of matching blocks, T = len(a)+len(b).
--   Blocks come from find_longest_match applied recursively left and right.
--   No junk heuristics are needed: autojunk only engages for sequences >= 200 elements
--   and isjunk is None in the spec, so find_longest_match reduces to a plain longest
--   common substring with Python's tie-break (earliest i, then earliest j — strict `>`).

create or replace function difflib_matches(a text[], b text[]) returns int
language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  la int := coalesce(array_length(a, 1), 0);
  lb int := coalesce(array_length(b, 1), 0);
  j2len int[];
  newj2len int[];
  i int; j int; k int;
  besti int := 1; bestj int := 1; bestsize int := 0;
  total int;
begin
  if la = 0 or lb = 0 then
    return 0;
  end if;

  -- longest common substring, Python's tie-break preserved by the strict `k > bestsize`
  j2len := array_fill(0, array[lb]);
  for i in 1 .. la loop
    newj2len := array_fill(0, array[lb]);
    for j in 1 .. lb loop
      if a[i] = b[j] then
        if j > 1 then k := j2len[j - 1] + 1; else k := 1; end if;
        newj2len[j] := k;
        if k > bestsize then
          bestsize := k;
          besti := i - k + 1;
          bestj := j - k + 1;
        end if;
      end if;
    end loop;
    j2len := newj2len;
  end loop;

  if bestsize = 0 then
    return 0;
  end if;

  total := bestsize;
  -- recurse left of the block, then right of it (mirrors get_matching_blocks' queue;
  -- the SUM of block sizes is order-independent, which is all ratio() needs)
  if besti > 1 and bestj > 1 then
    total := total + difflib_matches(a[1 : besti - 1], b[1 : bestj - 1]);
  end if;
  if besti + bestsize <= la and bestj + bestsize <= lb then
    total := total + difflib_matches(a[besti + bestsize : la], b[bestj + bestsize : lb]);
  end if;

  return total;
end;
$$;

create or replace function difflib_ratio(a text, b text) returns real
language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  total int;
begin
  if a is null or b is null or length(a) + length(b) = 0 then
    return 0;
  end if;
  total := difflib_matches(regexp_split_to_array(a, ''), regexp_split_to_array(b, ''));
  return (2.0 * total) / (length(a) + length(b));
end;
$$;

-- Best brand match. Thresholds/gates unchanged — only the scorer changed.
--   >=0.92 high · 0.82–0.92 medium · <0.82 no suggestion ·
--   clinic-setting OR ATC L01 (chemo, incl. oral) require >=0.95 else refused.
create or replace function match_drug_brand(query text)
returns table (
  brand_name text, match_name text, strengths text, form text, setting_default text,
  atc text, ingredient text, molecule text, score real, confidence text
) language sql stable
set search_path = public, pg_temp
as $$
  with q as (select normalize_drug_query(query) as qn),
  cand as (
    -- pg_trgm RETRIEVES (GIN-indexed, cheap); it no longer scores.
    select d.* from drug_dictionary d, q
    where q.qn is not null and d.match_name % q.qn
  ),
  best as (
    select c.*, difflib_ratio((select qn from q), c.match_name) as s
    from cand c
    order by s desc, c.match_name   -- deterministic tie-break
    limit 1
  )
  select b.brand_name, b.match_name, b.strengths, b.form, b.setting_default,
         b.atc, b.ingredient, b.molecule, b.s,
         case when b.s >= 0.92 then 'high' else 'medium' end
  from best b
  where b.s >= 0.82
    and not ((b.setting_default = 'clinic' or coalesce(b.atc, '') like 'L01%') and b.s < 0.95)
$$;

-- Same divergence existed on the generic path (spec: difflib cutoff 0.9).
create or replace function match_drug_molecule(query text)
returns table (molecule text, brand_options text[]) language sql stable
set search_path = public, pg_temp
as $$
  with q as (select normalize_drug_query(query) as qn),
  hits as (
    select mol, d.brand_name
    from drug_dictionary d
    cross join unnest(string_to_array(coalesce(d.molecule, ''), '|')) as mol, q
    where q.qn is not null and mol <> ''
      and mol % q.qn                                  -- retrieve
      and difflib_ratio(q.qn, mol) >= 0.9             -- score (spec cutoff)
  )
  select h.mol, (array_agg(distinct h.brand_name order by h.brand_name))[1:6]
  from hits h group by h.mol
  order by count(*) desc limit 1
$$;