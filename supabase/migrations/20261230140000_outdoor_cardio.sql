-- Buitencardio: vaste dag per periode, en per week een andere dag of activiteit.
-- De ritten en wandelingen zelf staan in workouts (kind = 'cardio') met één rij in workout_sets.
create table public.cardio_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  valid_from date not null,
  valid_until date,
  created_at timestamptz not null default now(),
  check (valid_until >= valid_from)
);
create index cardio_schedule_user_idx on public.cardio_schedule (user_id, valid_from);

-- Alleen afwijkingen: leeg = de vaste dag, of om en om wandelen en fietsen.
create table public.cardio_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  planned_date date,
  activity text check (activity in ('wandelen', 'fietsen', 'roeien', 'conditietest')),
  created_at timestamptz not null default now(),
  unique (user_id, week_start),
  check (planned_date between week_start and week_start + 6)
);

do $$
declare t text;
begin
  foreach t in array array['cardio_schedule', 'cardio_weeks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "eigen data" on public.%I for all to authenticated
                     using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;
