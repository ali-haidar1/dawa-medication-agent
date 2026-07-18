-- When a confirmed medication's timing/frequency changes (e.g. the AI advisor moves it to
-- the evening and the patient confirms), the FUTURE schedule must follow the change.
-- History is untouched; only not-yet-taken future doses are rebuilt. Uses dose_slots()
-- (the single source of truth) and never touches clinic meds.
create or replace function rebuild_medication_doses(p_med_id uuid)
returns int
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  med      record;
  slots    int[];
  per_day  int;
  target   int;
  made     int := 0;
  d        int;
  h        int;
  at_ts    timestamptz;
begin
  select * into med from medications where id = p_med_id;
  if med is null or med.setting <> 'home' or med.status <> 'confirmed'
     or med.frequency_per_day is null then
    return 0;
  end if;

  delete from doses
   where medication_id = p_med_id and status = 'upcoming' and scheduled_at > now();

  slots   := dose_slots(med.timing, med.frequency_per_day);
  per_day := array_length(slots, 1);
  target  := 30 * per_day;   -- rolling 30-day window forward

  for d in 0 .. 31 loop
    exit when made >= target;
    foreach h in array slots loop
      exit when made >= target;
      at_ts := timezone('Asia/Beirut', (current_date + d)::timestamp + make_interval(hours => h));
      if at_ts > now() then
        insert into doses (medication_id, scheduled_at, status)
        values (p_med_id, at_ts, 'upcoming');
        made := made + 1;
      end if;
    end loop;
  end loop;

  return made;
end;
$$;