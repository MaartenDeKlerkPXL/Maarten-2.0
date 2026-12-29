-- Eigen trainingsregels, en weken die je hebt vastgezet.
create table public.training_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  sort int not null default 0,
  text text not null check (length(text) between 1 and 300),
  -- waar de app deze regel zelf laat zien: na een gemiste training, of als je geen zin hebt
  shown_at text check (shown_at in ('na_missen', 'geen_zin')),
  created_at timestamptz not null default now()
);
create index training_rules_user_idx on public.training_rules (user_id, sort);

create table public.training_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- maandag van de week die vaststaat
  week_start date not null check (extract(isodow from week_start) = 1),
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

do $$
declare t text;
begin
  foreach t in array array['training_rules', 'training_weeks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "eigen data" on public.%I for all to authenticated
                     using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;
