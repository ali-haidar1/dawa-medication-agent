-- Supersedes dawa_schedule_skips_past_slots, which used one global `created` counter as if
-- it were per-medication: after the first drug filled its quota the cap was already tripped,
-- so every later drug would have been starved of doses.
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
  target    int;      -- doses this medication should end up with
  made      int;      -- doses made for THIS medication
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

    per_day := array_length(slots, 1);
    target  := coalesce(med.duration_days, 30) * per_day;
    made    := 0;

    -- Walk day by day, skipping slots already past, until this med has its full course.
    -- The +2 day margin covers a prescription confirmed late in the evening.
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