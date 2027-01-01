-- =====================================================================
-- « Agenda » : les rendez-vous de Pierre et Raph (titre, date, heure, lieu,
-- avec qui, notes), éventuellement reliés à une liste de choses à voir ensemble.
-- Rappels dans l'app la veille et 1 h avant, même quand l'app est fermée (pg_cron).
-- Visible par son auteur et les super-admins. Relançable sans risque.
-- =====================================================================

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text check (location is null or char_length(location) <= 200),
  with_whom text check (with_whom is null or char_length(with_whom) <= 200),
  notes text check (notes is null or char_length(notes) <= 5000),
  list_id uuid references public.quick_lists (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  reminded_day_at timestamptz,
  reminded_hour_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index if not exists appointments_starts on public.appointments (starts_at);

drop trigger if exists trg_appointments_touch on public.appointments;
create trigger trg_appointments_touch before update on public.appointments
  for each row execute function public.touch_updated_at();

-- Si la date change, les rappels repartent de zéro.
create or replace function public.appointment_reset_reminders()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at or new.all_day is distinct from old.all_day then
    new.reminded_day_at := null;
    new.reminded_hour_at := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_appointment_reset_reminders on public.appointments;
create trigger trg_appointment_reset_reminders before update on public.appointments
  for each row execute function public.appointment_reset_reminders();

alter table public.appointments enable row level security;
revoke all on public.appointments from anon;
grant select, insert, update, delete on public.appointments to authenticated;

drop policy if exists appointments_select on public.appointments;
drop policy if exists appointments_insert on public.appointments;
drop policy if exists appointments_update on public.appointments;
drop policy if exists appointments_delete on public.appointments;
create policy appointments_select on public.appointments for select to authenticated
  using ((public.is_super_admin() or created_by = auth.uid())
         and exists (select 1 from public.profiles where id = auth.uid() and is_active));
create policy appointments_insert on public.appointments for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and is_active)
              and (list_id is null or public.can_see_quick_list(list_id)));
create policy appointments_update on public.appointments for update to authenticated
  using (public.is_super_admin() or created_by = auth.uid())
  with check ((public.is_super_admin() or created_by = auth.uid())
              and (list_id is null or public.can_see_quick_list(list_id)));
create policy appointments_delete on public.appointments for delete to authenticated
  using (public.is_super_admin() or created_by = auth.uid());

-- Rappels : la veille (à partir de 18 h pour un rendez-vous « toute la journée ») et 1 h avant.
-- Prévenus : l'auteur et les super-admins (Pierre et Raph).
create or replace function public.send_appointment_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  a record; n int := 0; quand text;
begin
  for a in
    select * from appointments
    where reminded_day_at is null and starts_at > now()
      -- À moins d'1 h, seul le rappel « dans moins d'1 h » part.
      and (all_day or starts_at > now() + interval '1 hour')
      and now() >= case when all_day
                        then ((starts_at at time zone 'Europe/Paris')::date - 1 + time '18:00') at time zone 'Europe/Paris'
                        else starts_at - interval '24 hours' end
    for update skip locked
  loop
    quand := case when a.all_day then 'Demain'
                  else 'Demain à ' || to_char(a.starts_at at time zone 'Europe/Paris', 'HH24"h"MI') end;
    insert into notifications (user_id, type, title, body, link)
    select p.id, 'reminder', 'Rendez-vous demain',
           a.title || ' · ' || quand || coalesce(' · ' || a.location, ''), '/agenda?rdv=' || a.id
    from profiles p
    where p.is_active and (p.id = a.created_by or p.id in (select user_id from platform_admins));
    update appointments set reminded_day_at = now() where id = a.id;
    n := n + 1;
  end loop;

  for a in
    select * from appointments
    where reminded_hour_at is null and not all_day and starts_at > now()
      and now() >= starts_at - interval '1 hour'
    for update skip locked
  loop
    insert into notifications (user_id, type, title, body, link)
    select p.id, 'reminder', 'Rendez-vous dans moins d''1 h',
           a.title || ' · à ' || to_char(a.starts_at at time zone 'Europe/Paris', 'HH24"h"MI') || coalesce(' · ' || a.location, ''),
           '/agenda?rdv=' || a.id
    from profiles p
    where p.is_active and (p.id = a.created_by or p.id in (select user_id from platform_admins));
    update appointments set reminded_hour_at = now(), reminded_day_at = coalesce(reminded_day_at, now()) where id = a.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_appointment_reminders() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('rappels-rendez-vous', '*/5 * * * *', 'select public.send_appointment_reminders()');
exception when others then
  raise notice 'pg_cron indisponible (%), activez-le dans Supabase > Database > Extensions puis relancez ce script', sqlerrm;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.appointments;
exception when others then
  raise notice 'Publication temps réel non modifiée : %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
