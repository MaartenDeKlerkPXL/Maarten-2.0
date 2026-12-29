-- Meldingen rond trainen (per stuk uit te zetten) en de conditietest.
alter table public.settings
  add column training_eve_push boolean not null default true,
  add column week_plan_push boolean not null default true,
  add column missed_training_push boolean not null default true,
  add column pushup_push boolean not null default true,
  -- week van de eerste conditietest; daarna elke 4 weken. Leeg = geen test.
  add column fitness_test_start date;

-- Op dagen met deze training geen pushup-melding.
alter table public.workout_templates add column mute_pushups boolean not null default false;

-- Conditietest: afstand en tijd in één set, level = hoe buiten adem (1-10), de route in workouts.notes.
create or replace function public.fitness_home_defaults(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.exercises (user_id, name, kind, grp, increment_kg, sort, place)
  select p_user, 'Wandelen', 'cardio', 'warmup', 0, 4, 'thuis'
  where not exists (select 1 from public.exercises e where e.user_id = p_user and lower(e.name) = 'wandelen');
  insert into public.exercises (user_id, name, kind, grp, increment_kg, sort)
  select p_user, 'Conditietest', 'cardio', 'cardio', 0, 53
  where not exists (select 1 from public.exercises e where e.user_id = p_user and lower(e.name) = 'conditietest');
  update public.exercises set place = 'sportschool' where user_id = p_user and name = 'Loopband' and place is null;
  update public.exercises set counts_as_pushups = true where user_id = p_user and name = 'Push-ups' and grp = 'thuis';
end $$;
revoke execute on function public.fitness_home_defaults(uuid) from public, anon, authenticated;

select public.fitness_home_defaults(u.user_id) from (select distinct user_id from public.exercises) u;

-- Geplande trainingen, met dezelfde regels als occurrences() en isDone() in src/lib/fitness.ts.
create function public.training_occurrences(p_user uuid, p_from date, p_to date)
returns table (original date, planned date, last_day date, name text, place text, mute_pushups boolean, skipped boolean, excused boolean, done boolean)
language sql stable security definer set search_path = '' as $$
  with slots as (
    -- één training per dag volgens het weekschema
    select distinct on (d.day) d.day, s.template_id, s.fallback_weekday
    from (select p_from - 31 + i as day from generate_series(0, p_to - p_from + 62) i) d
    join public.training_schedule s on s.user_id = p_user and s.weekday = extract(isodow from d.day)
      and s.valid_from <= d.day and (s.valid_until is null or d.day <= s.valid_until)
    order by d.day, s.valid_from, s.id
  ), days as (
    select coalesce(s.day, p.original_date) as day, coalesce(p.template_id, s.template_id) as template_id, coalesce(p.planned_date, s.day) as planned,
           -- eerstvolgende uitwijkdag na de dag uit het schema
           s.day + ((s.fallback_weekday - extract(isodow from s.day)::int + 6) % 7) + 1 as fallback, p.status, p.reason
    from slots s
    full join (select * from public.planned_trainings where user_id = p_user and original_date between p_from - 31 and p_to + 31) p on p.original_date = s.day
  )
  select d.day, d.planned, greatest(d.planned, d.fallback), t.name, t.place, t.mute_pushups,
         coalesce(d.status = 'overgeslagen', false),
         coalesce(d.status = 'overgeslagen' and d.reason in ('ziek', 'geblesseerd', 'vakantie'), false),
         exists (
           select 1 from public.workouts w
           where w.user_id = p_user and coalesce(w.plan_date = d.day, w.workout_date = d.planned)
             and exists (select 1 from public.workout_sets ws join public.exercises e on e.id = ws.exercise_id
                         where ws.workout_id = w.id and e.grp not in ('warmup', 'cardio')))
  from days d join public.workout_templates t on t.id = d.template_id
  where d.planned between p_from and p_to
$$;
revoke execute on function public.training_occurrences(uuid, date, date) from public, anon, authenticated;

-- Gemiste trainingen achter elkaar, zoals missedInRow() in de app.
create function public.trainings_missed(p_user uuid, p_today date) returns int
language plpgsql stable security definer set search_path = '' as $$
declare o record; n int := 0;
begin
  for o in select * from public.training_occurrences(p_user, p_today - 60, p_today + 14) order by planned desc, original desc loop
    if o.done then exit; end if;
    if o.excused or (not o.skipped and o.last_day >= p_today) then continue; end if;
    if exists (
      select 1 from public.workouts w where w.user_id = p_user and w.workout_date > o.planned
        and exists (select 1 from public.workout_sets ws join public.exercises e on e.id = ws.exercise_id
                    where ws.workout_id = w.id and e.grp not in ('warmup', 'cardio'))) then exit; end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.trainings_missed(uuid, date) from public, anon, authenticated;

-- p_now alleen om te testen; in gebruik is het altijd nu.
create function public.claim_training_notifications(p_now timestamptz default now())
returns table (n_user uuid, n_key text, n_title text, n_body text, n_url text)
language plpgsql security definer set search_path = '' as $$
declare
  s record; o record; now_local timestamp; today date; clock time; monday date; k text;
begin
  for s in
    select st.* from public.settings st
    where exists (select 1 from public.push_subscriptions p where p.user_id = st.user_id)
      and exists (select 1 from public.training_schedule t where t.user_id = st.user_id)
  loop
    now_local := p_now at time zone s.timezone;
    today := now_local::date;
    clock := now_local::time;

    -- ── Avond ervoor (20:00): de training van morgen, of anders een gemiste die morgen nog kan
    if s.training_eve_push and clock >= '20:00' and clock < '23:00' then
      select x.*, x.planned = today + 1 as is_planned into o
      from public.training_occurrences(s.user_id, today - 7, today + 1) x
      where not x.skipped and not x.done and (x.planned = today + 1 or (x.planned <= today and x.last_day = today + 1))
      order by (x.planned = today + 1) desc, x.original limit 1;
      if found then
        k := 'training-eve:' || today;
        if public._claim(s.user_id, k) then
          n_user := s.user_id; n_key := k; n_url := '/fitness';
          n_title := case when o.is_planned then '🎒 Morgen ' || lower(left(o.name, 1)) || substr(o.name, 2)
                          else '🎒 Morgen kun je ' || lower(left(o.name, 1)) || substr(o.name, 2) || ' nog inhalen' end;
          n_body := case when o.place = 'thuis' then 'Leg je spullen klaar.' else 'Zet je tas klaar.' end;
          return next;
        end if;
      end if;
    end if;

    -- ── Zondagavond (19:00): komende week vastzetten, tenzij dat al gebeurd is
    if s.week_plan_push and extract(isodow from today) = 7 and clock >= '19:00' and clock < '22:00' then
      monday := today + 1;
      if not exists (select 1 from public.training_weeks w where w.user_id = s.user_id and w.week_start = monday)
         and exists (select 1 from public.training_occurrences(s.user_id, monday, monday + 6) x where not x.skipped) then
        k := 'training-week:' || monday;
        if public._claim(s.user_id, k) then
          n_user := s.user_id; n_key := k; n_url := '/fitness';
          n_title := '📅 Zet je trainingen voor komende week vast.';
          n_body := (select string_agg((array['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'])[extract(isodow from x.planned)::int] || ' ' || x.name, ' · ' order by x.planned)
                     from public.training_occurrences(s.user_id, monday, monday + 6) x where not x.skipped);
          return next;
        end if;
      end if;
    end if;

    -- ── Na een gemiste training (09:00): op de dag van de volgende
    if s.missed_training_push and clock >= '09:00' and clock < '12:00' then
      select x.* into o from public.training_occurrences(s.user_id, today, today) x where not x.skipped and not x.done order by x.original limit 1;
      if found and public.trainings_missed(s.user_id, today) > 0 then
        k := 'training-missed:' || today;
        if public._claim(s.user_id, k) then
          n_user := s.user_id; n_key := k; n_url := '/fitness';
          n_title := '💪 Vandaag ' || lower(left(o.name, 1)) || substr(o.name, 2);
          n_body := 'Je vorige training heb je gemist. Deze sla je niet over.';
          return next;
        end if;
      end if;
    end if;
  end loop;
end $$;
revoke execute on function public.claim_training_notifications(timestamptz) from public, anon, authenticated;

-- Pushup-melding: uit te zetten, en stil op dagen met een training waar dat bij is ingesteld.
create or replace function public.claim_fitness_notifications()
returns table (n_user uuid, n_key text, n_title text, n_body text, n_url text)
language plpgsql security definer set search_path = '' as $$
declare
  s record; now_local timestamp; today date; done int; k text;
begin
  for s in
    select st.* from public.settings st
    where st.pushup_push and exists (select 1 from public.push_subscriptions p where p.user_id = st.user_id)
  loop
    now_local := now() at time zone s.timezone;
    today := now_local::date;
    if now_local::time - s.reminder_time >= interval '0' and now_local::time - s.reminder_time < interval '3 hours'
       and not exists (select 1 from public.training_occurrences(s.user_id, today, today) x where x.mute_pushups and not x.skipped)
       and not exists (select 1 from public.workouts w join public.workout_templates t on t.id = w.template_id
                       where w.user_id = s.user_id and w.workout_date = today and t.mute_pushups) then
      select coalesce((select sum(l.reps) from public.pushup_logs l where l.user_id = s.user_id and l.log_date = today), 0)
           + coalesce((select sum(ws.reps) from public.workout_sets ws
                       join public.workouts w on w.id = ws.workout_id
                       join public.exercises e on e.id = ws.exercise_id
                       where w.user_id = s.user_id and w.workout_date = today and e.counts_as_pushups), 0)
        into done;
      if done < s.pushup_current_target then
        k := 'pushups:' || today;
        if public._claim(s.user_id, k) then
          n_user := s.user_id; n_key := k; n_url := '/';
          n_title := '💪 Pushups: nog ' || (s.pushup_current_target - done) || ' te gaan';
          n_body := done || ' van ' || s.pushup_current_target || ' gedaan vandaag. Op weg naar ' || s.pushup_goal || '!';
          return next;
        end if;
      end if;
    end if;
  end loop;
end $$;
revoke execute on function public.claim_fitness_notifications() from public, anon, authenticated;

create or replace function public.dispatch_notifications() returns void
language plpgsql security definer set search_path = '' as $$
declare payload jsonb;
begin
  select jsonb_agg(jsonb_build_object('user_id', n_user, 'key', n_key, 'title', n_title, 'body', n_body, 'url', n_url))
  into payload
  from (
    select * from public.claim_due_notifications()
    union all select * from public.claim_fitness_notifications()
    union all select * from public.claim_training_notifications()
    union all select * from public.claim_project_notifications()
  ) n;
  if payload is not null then
    perform public.call_function('send-push', jsonb_build_object('notifications', payload));
  end if;
end $$;
revoke execute on function public.dispatch_notifications() from public, anon, authenticated;

-- Sporten uit de algemene gewoonteherinnering zodra er een trainingsschema is: dat heeft nu eigen meldingen.
do $$
declare
  def text;
  anchor text := 'where h.user_id = s.user_id and h.active';
begin
  select pg_get_functiondef('public.claim_due_notifications()'::regprocedure) into def;
  if (length(def) - length(replace(def, anchor, ''))) <> length(anchor) then
    raise exception 'claim_due_notifications: verwachte tekst niet precies één keer gevonden';
  end if;
  execute replace(def, anchor, anchor || '
        and not (h.name ~* ''sport'' and h.frequency = ''weekly'' and exists (select 1 from public.training_schedule plan where plan.user_id = s.user_id))');
end $$;
revoke execute on function public.claim_due_notifications() from public, anon, authenticated;
