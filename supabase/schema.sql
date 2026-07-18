-- Dawa — schema for Ali's own Supabase project (transition off the Lovable-provisioned one).
-- Mirrors app/src/lib/types.ts exactly (the frozen UI contract) and the matcher spec in
-- scripts/match_drug.py (33-case regression). Run via MCP apply_migration or SQL editor.

create extension if not exists pg_trgm;

-- ───────────────────────────── tables ─────────────────────────────

create table if not exists prescriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  photo_url text,
  doctor_name text,
  doctor_specialty text,
  prescription_date date,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'confirmed', 'archived'))
);

create table if not exists medications (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references prescriptions(id) on delete cascade,
  name text,
  name_raw text,
  strength text,
  form text,
  route text,
  setting text not null default 'home' check (setting in ('home', 'clinic')),
  frequency_per_day int check (frequency_per_day between 1 and 12),
  timing text,
  duration_days int,
  confidence text not null default 'low' check (confidence in ('high', 'medium', 'low')),
  dictionary_matched boolean not null default false,
  atc text,
  ingredient text,
  molecule text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  note text,
  clinic_appointment_at timestamptz,   -- WIRING target: setClinicAppointment()
  created_at timestamptz not null default now()
);

create table if not exists doses (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references medications(id) on delete cascade,
  scheduled_at timestamptz not null,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'taken', 'missed', 'skipped')),
  taken_at timestamptz,
  notified_at timestamptz          -- set by the n8n reminder workflow (n8n/README.md)
);
create index if not exists doses_sched_idx on doses (scheduled_at);
create index if not exists doses_med_idx on doses (medication_id);

create table if not exists notification_settings (
  id int primary key default 1 check (id = 1),   -- single-user demo row
  channel text not null default 'app' check (channel in ('app', 'whatsapp')),
  whatsapp_number text,
  updated_at timestamptz not null default now()
);
insert into notification_settings (id) values (1) on conflict do nothing;

create table if not exists drug_dictionary (
  id serial primary key,
  brand_name text not null,
  match_name text not null,
  strengths text,
  form text,
  setting_default text not null default 'home' check (setting_default in ('home', 'clinic')),
  price_lbp text,
  status text,
  atc text,
  ingredient text,
  molecule text,
  generic text
);
create index if not exists drug_dict_trgm_idx on drug_dictionary using gin (match_name gin_trgm_ops);
create index if not exists drug_dict_molecule_idx on drug_dictionary using gin (molecule gin_trgm_ops);

-- ───────────────────────────── matching (mirrors scripts/match_drug.py) ─────────────────────────────

-- Normalization contract: uppercase → strip numbers+units → strip punctuation → drop
-- route/form noise tokens. "Rixathon 500mg IV" -> "RIXATHON".
create or replace function normalize_drug_query(raw text) returns text
language sql immutable as $$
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
      'EFFERVESCENT','EFFER','FORTE','RETARD','LP','SR','MG','MCG','ML','IU','U','UI','MU','MUI','G')
  ), '\s+', ' ', 'g')), '')
$$;

-- Best brand match with the safety gates baked in:
--   >=0.92 high · 0.82–0.92 medium · <0.82 no suggestion ·
--   clinic-setting OR ATC L01 (chemo, incl. oral) require >=0.95 else refused.
create or replace function match_drug_brand(query text)
returns table (
  brand_name text, match_name text, strengths text, form text, setting_default text,
  atc text, ingredient text, molecule text, score real, confidence text
) language sql stable as $$
  with q as (select normalize_drug_query(query) as qn),
  best as (
    select d.*, similarity(d.match_name, q.qn) as s
    from drug_dictionary d, q
    where q.qn is not null and d.match_name % q.qn
    order by s desc limit 1
  )
  select b.brand_name, b.match_name, b.strengths, b.form, b.setting_default,
         b.atc, b.ingredient, b.molecule, b.s,
         case when b.s >= 0.92 then 'high' else 'medium' end
  from best b
  where b.s >= 0.82
    and not ((b.setting_default = 'clinic' or coalesce(b.atc, '') like 'L01%') and b.s < 0.95)
$$;

-- Generic/molecule fallback: doctor wrote the molecule ("Clopidogrel") instead of a brand.
create or replace function match_drug_molecule(query text)
returns table (molecule text, brand_options text[]) language sql stable as $$
  with q as (select normalize_drug_query(query) as qn),
  hits as (
    select mol, d.brand_name
    from drug_dictionary d
    cross join unnest(string_to_array(coalesce(d.molecule, ''), '|')) as mol, q
    where q.qn is not null and mol <> '' and similarity(mol, q.qn) >= 0.9
  )
  select h.mol, (array_agg(distinct h.brand_name order by h.brand_name))[1:6]
  from hits h group by h.mol
  order by count(*) desc limit 1
$$;

-- ───────────────────────────── storage & RLS ─────────────────────────────

insert into storage.buckets (id, name, public) values ('prescription-photos', 'prescription-photos', false)
on conflict (id) do nothing;

-- Hackathon demo posture: permissive anon access (single demo user, no auth flow).
-- Documented limitation — tighten with real auth post-hackathon.
alter table prescriptions enable row level security;
alter table medications enable row level security;
alter table doses enable row level security;
alter table notification_settings enable row level security;
alter table drug_dictionary enable row level security;

do $$ begin
  create policy demo_all_prescriptions on prescriptions for all using (true) with check (true);
  create policy demo_all_medications on medications for all using (true) with check (true);
  create policy demo_all_doses on doses for all using (true) with check (true);
  create policy demo_all_notif on notification_settings for all using (true) with check (true);
  create policy demo_read_dict on drug_dictionary for select using (true);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy demo_photos_rw on storage.objects for all
    using (bucket_id = 'prescription-photos') with check (bucket_id = 'prescription-photos');
exception when duplicate_object then null; end $$;
