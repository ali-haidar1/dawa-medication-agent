-- Keep the SQL normalizer byte-for-byte equivalent to scripts/match_drug.py's NOISE_TOKENS
-- (the spec). Added 2026-07-17 alongside the name_raw switch, which exposed both gaps:
--   EFFERV — "Fluimucil 600 efferv" -> "FLUIMUCIL EFFERV" scored 0.72 and was refused
--            (the list had EFFERVESCENT and EFFER, but not the EFFERV abbreviation)
--   X      — "Adol 1x3" -> "ADOL X" scored 0.80; the stray x of dosing shorthand
create or replace function normalize_drug_query(raw text) returns text
language sql immutable
set search_path = public, pg_temp
as $$
  select nullif(trim(regexp_replace((
    select coalesce(string_agg(tok, ' '), '')
    from unnest(string_to_array(
      regexp_replace(
        regexp_replace(upper(coalesce(raw, '')),
          '\m\d+(\.\d+)?\s*(MG|MCG|G|ML|IU|%|MG/ML)?\M', ' ', 'g'),
        '[^A-Z ]', ' ', 'g'), ' ')) as tok
    where tok <> '' and tok not in (
      'IV','IM','SC','PO','SPRAY','INJ','INJECTION','INJECTABLE','TAB','TABLET','TABLETS',
      'CAP','CAPS','CAPSULE','CAPSULES','SYRUP','SUSP','SUSPENSION','CREAM','GEL','DROPS',
      'INHALER','PATCH','SACHET','SACHETS','AMP','AMPOULE','VIAL','VIALS','SOLUTION',
      'EFFERVESCENT','EFFERV','EFFER','FORTE','RETARD','LP','SR',
      'MG','MCG','ML','IU','U','UI','MU','MUI','G','X')
  ), '\s+', ' ', 'g')), '')
$$;