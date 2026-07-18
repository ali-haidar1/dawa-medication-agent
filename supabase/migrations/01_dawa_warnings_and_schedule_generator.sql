-- 1. Persist extraction warnings (duplicate therapy, strength flags) so the Review screen
--    can show them on a direct load / deep link, not just via router state after a scan.
alter table prescriptions add column if not exists warnings text[] not null default '{}';

-- 2. Dose-schedule generator. Server-side + atomic so the UI can't half-confirm.
--    SAFETY INVARIANT: clinic-setting meds NEVER get daily doses (they use
--    clinic_appointment_at instead). Mirrors the 'two modes' rule in docs/HANDOFF.md.
create or replace function confirm_prescription(p_id uuid)
returns int
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  med           record;
  slots         int[];
  n_days        int;
  d             int;
  h             int;
  created       int := 0;
begin
  -- Confirm every pending medication on this prescription.
  update medications set status = 'confirmed'
   where prescription_id = p_id and status = 'pending';

  update prescriptions set status = 'confirmed' where id = p_id;

  -- Rebuild the schedule from scratch for this prescription (idempotent re-confirm).
  delete from doses
   where medication_id in (select id from medications where prescription_id = p_id);

  for med in
    select * from medications
     where prescription_id = p_id
       and status = 'confirmed'
       and setting = 'home'              -- clinic meds are appointment-only
       and frequency_per_day is not null
  loop
    -- Preferred clock slots implied by the timing word; fall back to an even
    -- spread derived from frequency when timing is absent or disagrees.
    slots := case med.timing
      when 'morning'         then array[8]
      when 'evening'         then array[20]
      when 'morning_evening' then array[8, 20]
      when 'with_meals'      then array[8, 13, 19]
      when 'before_meals'    then array[7, 12, 18]
      when 'after_meals'     then array[9, 14, 20]
      else null
    end;

    if slots is null or array_length(slots, 1) <> med.frequency_per_day then
      slots := case med.frequency_per_day
        when 1 then array[8]
        when 2 then array[8, 20]
        when 3 then array[8, 14, 20]
        when 4 then array[8, 12, 16, 20]
        else (select array_agg(8 + (12 * g / greatest(med.frequency_per_day - 1, 1)))
                from generate_series(0, med.frequency_per_day - 1) g)
      end;
    end if;

    -- null duration = ongoing; schedule a rolling 30-day window.
    n_days := coalesce(med.duration_days, 30);

    for d in 0 .. n_days - 1 loop
      foreach h in array slots loop
        insert into doses (medication_id, scheduled_at, status)
        values (
          med.id,
          timezone('Asia/Beirut', (current_date + d)::timestamp + make_interval(hours => h)),
          'upcoming'
        );
        created := created + 1;
      end loop;
    end loop;
  end loop;

  return created;
end;
$$;