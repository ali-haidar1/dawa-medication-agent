-- The timing->clock-slots rule now lives in ONE place. It was previously inlined in
-- confirm_prescription and then re-typed by the history backfill, which promptly drifted:
-- NEXIUM (1x daily, before_meals) got the full [7,12,18] slot list in history but [8] going
-- forward, so the same drug appeared 3x/day in the past and 1x/day in the future.
-- Same class of bug as #6 (two implementations of one rule) — don't reintroduce it.
create or replace function dose_slots(p_timing text, p_freq int)
returns int[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    -- Use the slots the timing word implies, but ONLY when they agree with how many doses
    -- per day were actually prescribed; otherwise fall back to an even spread.
    when t.slots is not null and array_length(t.slots, 1) = p_freq then t.slots
    when p_freq = 1 then array[8]
    when p_freq = 2 then array[8, 20]
    when p_freq = 3 then array[8, 14, 20]
    when p_freq = 4 then array[8, 12, 16, 20]
    else (select array_agg(8 + (12 * g / greatest(p_freq - 1, 1)))
            from generate_series(0, p_freq - 1) g)
  end
  from (select case p_timing
          when 'morning'         then array[8]
          when 'evening'         then array[20]
          when 'morning_evening' then array[8, 20]
          when 'with_meals'      then array[8, 13, 19]
          when 'before_meals'    then array[7, 12, 18]
          when 'after_meals'     then array[9, 14, 20]
        end as slots) t
$$;

create or replace function confirm_prescription(p_id uuid)
returns int
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  med       record;
  slots     int[];
  per_day   int;
  target    int;
  made      int;
  total     int := 0;
  d         int;
  h         int;
  at_ts     timestamptz;
begin
  update medications set status = 'confirmed'
   where prescription_id = p_id and status = 'pending';

  update prescriptions set status = 'confirmed' where id = p_id;

  delete from doses
   where medication_id in (select id from medications where prescription_id = p_id);

  for med in
    select * from medications
     where prescription_id = p_id
       and status = 'confirmed'
       and setting = 'home'              -- SAFETY: clinic meds are appointment-only
       and frequency_per_day is not null
  loop
    slots   := dose_slots(med.timing, med.frequency_per_day);
    per_day := array_length(slots, 1);
    target  := coalesce(med.duration_days, 30) * per_day;
    made    := 0;

    for d in 0 .. coalesce(med.duration_days, 30) + 1 loop
      exit when made >= target;
      foreach h in array slots loop
        exit when made >= target;
        at_ts := timezone('Asia/Beirut', (current_date + d)::timestamp + make_interval(hours => h));
        if at_ts > now() then                        -- never back-date a dose
          insert into doses (medication_id, scheduled_at, status)
          values (med.id, at_ts, 'upcoming');
          made := made + 1;
        end if;
      end loop;
    end loop;

    total := total + made;
  end loop;

  return total;
end;
$$;