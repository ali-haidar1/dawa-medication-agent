-- Fix: confirming a prescription must not back-date doses.
-- Confirming at 21:00 was generating an 08:00 dose for the SAME morning, which the UI
-- immediately renders as "Missed" — blaming the patient for a dose the app never asked
-- them to take. Only schedule slots that are still in the future.
create or replace function confirm_prescription(p_id uuid)
returns int
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  med      record;
  slots    int[];
  n_days   int;
  d        int;
  h        int;
  at_ts    timestamptz;
  created  int := 0;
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
       and setting = 'home'              -- clinic meds are appointment-only
       and frequency_per_day is not null
  loop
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

    n_days := coalesce(med.duration_days, 30);

    -- Walk one extra day so a course confirmed late still gets its full n_days of doses.
    for d in 0 .. n_days loop
      foreach h in array slots loop
        at_ts := timezone('Asia/Beirut', (current_date + d)::timestamp + make_interval(hours => h));
        continue when at_ts <= now();                 -- never back-date a dose
        exit when created >= n_days * array_length(slots, 1);
        insert into doses (medication_id, scheduled_at, status)
        values (med.id, at_ts, 'upcoming');
        created := created + 1;
      end loop;
    end loop;
  end loop;

  return created;
end;
$$;