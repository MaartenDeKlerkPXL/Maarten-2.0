-- Thuistraining: welke warming-up waar kan, en push-ups uit een training tellen mee voor het pushup-dagdoel.
alter table public.exercises
  -- leeg = kan overal
  add column place text check (place in ('sportschool', 'thuis')),
  add column counts_as_pushups boolean not null default false;

-- Aanvulling op fitness_defaults(), voor bestaande en nieuwe accounts. Mag vaker draaien.
create or replace function public.fitness_home_defaults(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.exercises (user_id, name, kind, grp, increment_kg, sort, place)
  select p_user, 'Wandelen', 'cardio', 'warmup', 0, 4, 'thuis'
  where not exists (select 1 from public.exercises e where e.user_id = p_user and lower(e.name) = 'wandelen');
  update public.exercises set place = 'sportschool' where user_id = p_user and name = 'Loopband' and place is null;
  update public.exercises set counts_as_pushups = true where user_id = p_user and name = 'Push-ups' and grp = 'thuis';
end $$;
revoke execute on function public.fitness_home_defaults(uuid) from public, anon, authenticated;

create or replace function public.seed_fitness(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.exercises where user_id = p_user) then return; end if;
  insert into public.exercises (user_id, name, kind, grp, increment_kg, sort, weight_steps, instructions)
  select p_user, d.name, d.kind, d.grp, d.increment_kg, d.sort, d.weight_steps, d.instructions from public.fitness_defaults() d;
  perform public.fitness_home_defaults(p_user);
end $$;
revoke execute on function public.seed_fitness(uuid) from public, anon, authenticated;

select public.fitness_home_defaults(u.user_id) from (select distinct user_id from public.exercises) u;

-- Zelfde melding als voorheen; alleen de push-ups uit trainingen van vandaag tellen nu mee.
create or replace function public.claim_fitness_notifications()
returns table (n_user uuid, n_key text, n_title text, n_body text, n_url text)
language plpgsql security definer set search_path = '' as $$
declare
  s record; now_local timestamp; today date; done int; k text;
begin
  for s in
    select st.* from public.settings st
    where exists (select 1 from public.push_subscriptions p where p.user_id = st.user_id)
  loop
    now_local := now() at time zone s.timezone;
    today := now_local::date;
    if now_local::time - s.reminder_time >= interval '0' and now_local::time - s.reminder_time < interval '3 hours' then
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
