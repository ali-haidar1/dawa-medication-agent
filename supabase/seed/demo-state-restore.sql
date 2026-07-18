-- Restore the seeded demo patient state (1 prescription · 3 meds · 175 doses,
-- ~88% 14-day adherence history) from the snapshot tables created 2026-07-17.
--
-- The snapshot lives IN the database (demo_snapshot_prescriptions / _medications /
-- _doses) because no script can regenerate the history. Use this after every
-- filming take:
--
--   1. Wipe the take's data:      (also removes the seeded state)
--        delete from doses; delete from medications; delete from prescriptions;
--   2. Bring the seeded state back:
--        run this file.
--
-- For the FILM itself you want the empty state — run step 1 only.

insert into prescriptions select * from demo_snapshot_prescriptions;
insert into medications   select * from demo_snapshot_medications;
insert into doses         select * from demo_snapshot_doses;
