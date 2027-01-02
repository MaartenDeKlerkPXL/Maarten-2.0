-- Afvinkkaart op het vergrendelscherm en beginscherm van de iPhone (script in scripting/, zie docs/AFVINKKAART.md).
-- De kaart logt niet in, maar heeft een eigen sleutel waarmee hij alleen de lijst van vandaag kan lezen en afvinken.
create table public.card_keys (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  -- sha256 van de sleutel (hex); de sleutel zelf staat alleen op de telefoon
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.card_keys enable row level security;
create policy "eigen rijen" on public.card_keys for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.card_keys from anon;

-- Wat er vandaag op de kaart staat: training, taken van vandaag, gewoontes en daarna taken die te laat zijn.
-- Gewoontes volgen dezelfde regels als weeklyStatus() en useWeekly() in de app.
create function public.card_items(p_user uuid, p_today date, p_tz text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with h as (
    select h.*, extract(isodow from p_today)::int as dow,
           h.frequency = 'weekly' and h.name ~* 'sport' and exists (select 1 from public.training_schedule s where s.user_id = p_user) as training,
           exists (select 1 from public.habit_logs l where l.habit_id = h.id and l.log_date = p_today) as done,
           (select count(*) from public.habit_logs l where l.habit_id = h.id and l.log_date between date_trunc('week', p_today)::date and p_today) as week_count
    from public.habits h where h.user_id = p_user and h.active
  ), t as (
    select o.name, o.done from public.training_occurrences(p_user, p_today - 7, p_today) o
    where not o.skipped and (o.planned = p_today or (not o.done and o.last_day >= p_today))
    order by o.planned desc limit 1
  ), items as (
    select 'habit' as kind, h.id, coalesce(t.name, h.name) as title, h.done or coalesce(t.done, false) as done, false as late, null::time as at,
           case when h.training then 0 else 2 end as grp, h.sort::bigint as pos
    from h left join t on h.training
    where h.done or case
      when h.training then t.name is not null
      when h.frequency = 'daily' then true
      when h.week_count >= h.target_per_week then false
      when cardinality(h.planned_days) = 0 or h.dow = any (h.planned_days) then true
      else h.dow = any (h.backup_days) and exists (
        select 1 from unnest(h.planned_days) p where p < h.dow
          and not exists (select 1 from public.habit_logs l where l.habit_id = h.id and l.log_date = p_today - (h.dow - p)))
      end
    union all
    select 'todo', d.id, d.title, d.done_at is not null, d.due_date < p_today, d.due_time,
           case when d.due_date < p_today then 3 else 1 end, (d.due_date - date '2020-01-01') * -1
    from public.todos d
    where d.user_id = p_user and d.archived_at is null and not d.is_event and d.due_date <= p_today
      and (d.done_at is null or (d.done_at at time zone p_tz)::date = p_today)
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'title', left(title, 60), 'done', done, 'late', late, 'time', to_char(at, 'HH24:MI'))
                            order by grp, at nulls last, pos, title, id), '[]')
  from (select * from items order by grp, at nulls last, pos, title, id limit 40) i
$$;
revoke execute on function public.card_items(uuid, date, text) from public, anon, authenticated;

-- De kaart van vandaag. Met p_id wordt eerst dat bolletje aan- of uitgezet.
-- Een tik op de kaart van gisteren telt niet: je krijgt dan gewoon de kaart van vandaag terug.
create function public.tick_card(p_key text, p_day date default null, p_kind text default null, p_id uuid default null, p_done boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid; tz text; today date;
begin
  update public.card_keys set last_used_at = now() where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') returning user_id into u;
  if u is null then raise exception 'sleutel ongeldig' using errcode = '28000'; end if;
  select s.timezone into tz from public.settings s where s.user_id = u;
  tz := coalesce(tz, 'Europe/Amsterdam');
  today := (now() at time zone tz)::date;
  if p_id is not null and p_done is not null and p_day = today then
    if p_kind = 'todo' then
      update public.todos set done_at = case when p_done then coalesce(done_at, now()) end where id = p_id and user_id = u and not is_event;
    elsif p_kind = 'habit' and p_done then
      insert into public.habit_logs (user_id, habit_id, log_date) select u, h.id, today from public.habits h where h.id = p_id and h.user_id = u
      on conflict (habit_id, log_date) do nothing;
    elsif p_kind = 'habit' then
      delete from public.habit_logs where habit_id = p_id and user_id = u and log_date = today;
    end if;
  end if;
  return jsonb_build_object('day', today, 'items', public.card_items(u, today, tz));
end $$;
revoke execute on function public.tick_card(text, date, text, uuid, boolean) from public;
grant execute on function public.tick_card(text, date, text, uuid, boolean) to anon, authenticated;
