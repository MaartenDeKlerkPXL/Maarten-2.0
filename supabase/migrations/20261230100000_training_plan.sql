-- Trainingsplan: uitleg en extra oefeningen, sjablonen, weekschema, periodes en afwijkingen in de planning.
-- Het eigen schema (sjablonen, dagen, datums) staat alleen in de database, niet in deze repo.

-- ───────────────────────── Oefeningen ─────────────────────────
alter table public.exercises add column instructions text;
alter table public.exercises drop constraint exercises_grp_check;
-- thuis: zonder apparaten · cardio: losse cardio (buiten of roeien), geen warming-up
alter table public.exercises add constraint exercises_grp_check check (grp in ('warmup', 'kracht', 'core', 'thuis', 'cardio'));

-- Eén bron voor de standaardoefeningen: gebruikt door seed_fitness() en hieronder voor bestaande accounts.
create or replace function public.fitness_defaults()
returns table (name text, kind text, grp text, increment_kg numeric, sort int, weight_steps numeric[], instructions text)
language sql immutable set search_path = '' as $$
  with s as (select '{27,32,36,41,45,50,54,59,63,68,72,77,81,86,90}'::numeric[] as machine,
                    '{11,13,16,18,21,23,26,28,31,33,36,38,41,43,46,48}'::numeric[] as arms)
  select v.name, v.kind, v.grp, v.inc::numeric, v.sort,
         case v.stack when 'machine' then s.machine when 'arms' then s.arms end, v.instructions
  from s, (values
    ('Fietsen',        'cardio', 'warmup', 0,   1,  null, null),
    ('Loopband',       'cardio', 'warmup', 0,   2,  null, null),
    ('Hardlopen',      'cardio', 'warmup', 0,   3,  null, null),
    ('Seated row',     'weight', 'kracht', 2.5, 10, 'machine', 'Borst vooruit, rug recht. Trek naar je buik en knijp je schouderbladen samen. Niet naar achteren zwaaien.'),
    ('Lat pulldown',   'weight', 'kracht', 5,   11, null,      'Trek de stang naar je bovenborst met je ellebogen omlaag. Laat rustig omhoog gaan. Niet achter je nek.'),
    ('Pec fly',        'weight', 'kracht', 2.5, 12, 'machine', 'Ellebogen licht gebogen. Breng je armen voor je borst samen en ga niet verder terug dan prettig voelt.'),
    ('Chest press',    'weight', 'kracht', 2.5, 13, 'machine', 'Handvatten op borsthoogte, schouders laag en naar achteren. Duw uit en kom langzaam terug.'),
    ('Shoulder press', 'weight', 'kracht', 2,   14, null,      'Dumbbells op schouderhoogte, buik aangespannen. Duw omhoog zonder je onderrug hol te trekken.'),
    ('Biceps',         'weight', 'kracht', 2.5, 15, 'arms',    'Ellebogen naast je lichaam. Buig je armen zonder te zwaaien en laat langzaam zakken.'),
    ('Triceps',        'weight', 'kracht', 2.5, 16, 'arms',    'Ellebogen naast je lichaam. Strek je armen helemaal en kom rustig terug.'),
    ('Leg curl',       'weight', 'kracht', 2.5, 17, 'machine', 'Zet de rol net boven je hielen. Trek je hielen naar je toe en laat langzaam terugkomen. Houd je heupen stil.'),
    ('Leg extension',  'weight', 'kracht', 2.5, 18, 'machine', 'Zet de rol net boven je voeten. Strek je benen rustig en laat het gewicht langzaam zakken.'),
    ('Leg press',      'weight', 'kracht', 5,   19, 'machine', 'Voeten op heupbreedte op de plaat, onderrug tegen de leuning. Zak rustig tot je knieën ongeveer 90 graden zijn. Duw terug en zet je knieën niet op slot.'),
    ('Optrekken',      'reps',   'kracht', 0,   20, null, null),
    ('Planken',        'time',   'core',   0,   30, null, 'Steun op je onderarmen, lichaam in één rechte lijn, buik en billen aangespannen. Stop als je heupen zakken.'),
    ('Stairs',         'cardio', 'core',   0,   31, null, null),
    ('Squat met rugzak', 'weight', 'thuis', 1, 40, null, 'Voeten op schouderbreedte. Zak alsof je gaat zitten, hielen op de grond, borst omhoog.'),
    ('Push-ups',       'reps',   'thuis',  0,   41, null, 'Handen iets breder dan je schouders, lichaam recht. Te zwaar? Zet je handen op een bank of tafel die stevig staat.'),
    ('Lunges',         'reps',   'thuis',  0,   42, null, 'Grote stap naar voren en rustig zakken. Duw terug via je voorste hiel en wissel van been.'),
    ('Superman',       'reps',   'thuis',  0,   43, null, 'Lig op je buik. Til je armen, borst en benen een klein stukje op, houd 2 seconden vast en zak rustig.'),
    ('Glute bridge',   'reps',   'thuis',  0,   44, null, 'Lig op je rug met gebogen knieën. Duw je heupen omhoog, span je billen aan en zak langzaam.'),
    ('Roeien',         'cardio', 'cardio', 0,   50, null, null),
    ('Wandelen met rugzak', 'cardio', 'cardio', 0, 51, null, null),
    ('Buiten fietsen', 'cardio', 'cardio', 0,   52, null, null)
  ) v(name, kind, grp, inc, sort, stack, instructions)
$$;
revoke execute on function public.fitness_defaults() from public, anon, authenticated;

create or replace function public.seed_fitness(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.exercises where user_id = p_user) then return; end if;
  insert into public.exercises (user_id, name, kind, grp, increment_kg, sort, weight_steps, instructions)
  select p_user, d.name, d.kind, d.grp, d.increment_kg, d.sort, d.weight_steps, d.instructions from public.fitness_defaults() d;
end $$;
revoke execute on function public.seed_fitness(uuid) from public, anon, authenticated;

-- Bestaande accounts: alleen de nieuwe oefeningen toevoegen, en uitleg waar die nog ontbreekt.
insert into public.exercises (user_id, name, kind, grp, increment_kg, sort, weight_steps, instructions)
select u.user_id, d.name, d.kind, d.grp, d.increment_kg, d.sort, d.weight_steps, d.instructions
from (select distinct user_id from public.exercises) u
cross join public.fitness_defaults() d
where d.grp in ('thuis', 'cardio')
  and not exists (select 1 from public.exercises e where e.user_id = u.user_id and lower(e.name) = lower(d.name));

update public.exercises e set instructions = d.instructions
from public.fitness_defaults() d
where lower(d.name) = lower(e.name) and e.instructions is null and d.instructions is not null;

-- ───────────────────────── Sjablonen ─────────────────────────
create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 60),
  place text not null default 'sportschool' check (place in ('sportschool', 'thuis')),
  warmup_minutes smallint not null default 10 check (warmup_minutes between 0 and 60),
  warmup_note text,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index workout_templates_user_idx on public.workout_templates (user_id, sort);

create table public.template_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  template_id uuid not null references public.workout_templates on delete cascade,
  exercise_id uuid not null references public.exercises on delete cascade,
  sort int not null default 0,
  sets smallint not null default 3 check (sets between 1 and 10),
  -- herhalingen, of seconden bij oefeningen op tijd; leeg = zoveel als netjes lukt
  target_low smallint check (target_low > 0),
  target_high smallint check (target_high > 0),
  rest_seconds smallint not null default 90 check (rest_seconds between 0 and 600),
  note text,
  valid_from date,
  valid_until date,
  created_at timestamptz not null default now(),
  check (target_high >= target_low),
  check (valid_until >= valid_from)
);
create index template_exercises_template_idx on public.template_exercises (template_id, sort);
create index template_exercises_exercise_idx on public.template_exercises (exercise_id);
create index template_exercises_user_idx on public.template_exercises (user_id);

-- ───────────────────────── Weekschema ─────────────────────────
create table public.training_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  template_id uuid not null references public.workout_templates on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  fallback_weekday smallint check (fallback_weekday between 1 and 7),
  valid_from date not null,
  valid_until date,
  created_at timestamptz not null default now(),
  check (valid_until >= valid_from)
);
create index training_schedule_user_idx on public.training_schedule (user_id, valid_from);
create index training_schedule_template_idx on public.training_schedule (template_id);

-- Weekdoel en opbouw per periode: oude weken houden het doel dat toen gold.
create table public.training_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  valid_from date not null,
  valid_until date,
  week_goal smallint not null check (week_goal between 1 and 7),
  max_sets smallint check (max_sets between 1 and 10),
  created_at timestamptz not null default now(),
  check (valid_until >= valid_from)
);
create index training_periods_user_idx on public.training_periods (user_id, valid_from);

-- Alleen afwijkingen van het weekschema: original_date is de dag volgens het schema.
-- "Gedaan" volgt uit de gelogde training (workouts.plan_date), dus dat staat hier niet nog een keer.
create table public.planned_trainings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  original_date date not null,
  planned_date date not null,
  template_id uuid references public.workout_templates on delete set null,
  status text not null default 'gepland' check (status in ('gepland', 'overgeslagen')),
  reason text,
  created_at timestamptz not null default now(),
  unique (user_id, original_date)
);
create index planned_trainings_template_idx on public.planned_trainings (template_id);

-- ───────────────────────── Trainingen koppelen ─────────────────────────
alter table public.workouts
  add column kind text not null default 'kracht' check (kind in ('kracht', 'thuis', 'cardio', 'conditietest')),
  add column template_id uuid references public.workout_templates on delete set null,
  add column plan_date date;
create index workouts_template_idx on public.workouts (template_id);

do $$
declare t text;
begin
  foreach t in array array['workout_templates', 'template_exercises', 'training_schedule', 'training_periods', 'planned_trainings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "eigen data" on public.%I for all to authenticated
                     using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;
