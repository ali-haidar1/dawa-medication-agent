-- Demo START state (v5): EMPTY calendar + a medication History (finished courses).
-- Run AFTER the wipe:
--   delete from doses; delete from medications; delete from prescriptions;
-- Creates NO doses — the calendar stays empty (the demo's opening beat) while the Meds
-- tab shows a History section. All clinical fields are the registry's own
-- (AUGMENTIN J01CR02 / ADVIL M01AE01 — verified via match_drug_brand, 2026-07-17).
--
-- AUGMENTIN sits on an archived GP prescription  -> tappable (record kept).
-- ADVIL's archived prescription carries nothing  -> plain row, no link.

with rx_augmentin as (
  insert into prescriptions (created_at, doctor_specialty, prescription_date, status)
  values (now() - interval '24 days', 'General Practitioner', (current_date - 24), 'archived')
  returning id
),
rx_advil as (
  insert into prescriptions (created_at, status)
  values (now() - interval '45 days', 'archived')
  returning id
)
insert into medications
  (prescription_id, name, name_raw, strength, form, route, setting, frequency_per_day,
   timing, duration_days, confidence, dictionary_matched, atc, ingredient, molecule,
   status, created_at)
values
  ((select id from rx_augmentin), 'AUGMENTIN', 'Augmentin 625', '625mg', 'Tablet', 'oral',
   'home', 2, 'with_meals', 7, 'high', true, 'J01CR02',
   'Amoxicillin (trihydrate) - 250mg/5ml, Clavulanic Acid (potassium) - 62.5mg/5ml',
   'AMOXICILLIN|CLAVULANIC ACID', 'confirmed', now() - interval '24 days'),
  ((select id from rx_advil), 'ADVIL', 'Advil', '200mg', 'Tablet', 'oral',
   'home', 3, 'with_meals', 5, 'high', true, 'M01AE01',
   'Ibuprofen - 200mg', 'IBUPROFEN', 'confirmed', now() - interval '45 days');
