-- Klaargezette oefeningen per training: volgorde, doel en het gekozen gewicht van die dag.
-- Sets komen pas in workout_sets als ze zijn afgevinkt, dus wat hier staat telt nergens als gedaan.
create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  workout_id uuid not null references public.workouts on delete cascade,
  exercise_id uuid not null references public.exercises on delete cascade,
  -- voor vandaag vervangen: de oefening die eigenlijk in het schema stond
  replaces_id uuid references public.exercises on delete set null,
  sort int not null default 0,
  sets smallint not null default 3 check (sets between 1 and 10),
  target_low smallint check (target_low > 0),
  target_high smallint check (target_high > 0),
  rest_seconds smallint not null default 90 check (rest_seconds between 0 and 600),
  note text,
  -- zelf aangepast gewicht; leeg = het advies van de app
  weight_kg numeric(6, 2) check (weight_kg >= 0),
  -- vandaag: telt niet mee voor het volgende advies · vanaf_nu: het volgende advies gaat vanaf dit gewicht verder
  weight_choice text check (weight_choice in ('vandaag', 'vanaf_nu')),
  created_at timestamptz not null default now(),
  unique (workout_id, exercise_id),
  check (target_high >= target_low)
);
create index workout_exercises_exercise_idx on public.workout_exercises (exercise_id);
create index workout_exercises_replaces_idx on public.workout_exercises (replaces_id);
create index workout_exercises_user_idx on public.workout_exercises (user_id);

alter table public.workout_exercises enable row level security;
create policy "eigen data" on public.workout_exercises for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
