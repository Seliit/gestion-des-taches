-- =====================================================================
-- Listes, suite : ligne urgente, date limite, réponse de la personne qui reçoit
-- la liste, et modèles de liste réutilisables. Relançable sans risque.
-- =====================================================================

alter table public.quick_list_items add column if not exists urgent boolean not null default false;
alter table public.quick_list_items add column if not exists due_date date;
alter table public.quick_list_items add column if not exists reply text check (reply is null or char_length(reply) <= 2000);
alter table public.quick_list_items add column if not exists reply_by uuid references public.profiles (id) on delete set null;
alter table public.quick_list_items add column if not exists reply_at timestamptz;

-- Qui a répondu et quand : rempli par la base, pas par l'app.
create or replace function public.quick_list_item_reply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.reply is distinct from old.reply then
    if nullif(btrim(coalesce(new.reply, '')), '') is null then
      new.reply := null; new.reply_by := null; new.reply_at := null;
    else
      new.reply_by := auth.uid(); new.reply_at := now();
    end if;
  else
    new.reply_by := old.reply_by; new.reply_at := old.reply_at;
  end if;
  return new;
end $$;
drop trigger if exists trg_quick_list_item_reply on public.quick_list_items;
create trigger trg_quick_list_item_reply before insert or update on public.quick_list_items
  for each row execute function public.quick_list_item_reply();

-- Prévenir l'auteur de la liste quand quelqu'un répond sur une ligne.
create or replace function public.quick_list_item_reply_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare l record;
begin
  if new.reply is not null and new.reply is distinct from old.reply then
    select id, title, created_by into l from quick_lists where id = new.list_id;
    perform notify(l.created_by, 'comment', coalesce(public.actor_name(), 'Quelqu''un') || ' a répondu',
                   new.text || ' : ' || left(new.reply, 200), null, null, '/listes/' || l.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_quick_list_item_reply_notify on public.quick_list_items;
create trigger trg_quick_list_item_reply_notify after update of reply on public.quick_list_items
  for each row execute function public.quick_list_item_reply_notify();

-- Modèles : une liste type (texte à coller) que l'on recrée en un clic.
create table if not exists public.quick_list_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null check (char_length(body) between 1 and 20000),
  created_by uuid references public.profiles (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.quick_list_templates enable row level security;
revoke all on public.quick_list_templates from anon;
grant select, insert, update, delete on public.quick_list_templates to authenticated;
drop policy if exists quick_list_templates_own on public.quick_list_templates;
drop policy if exists quick_list_templates_insert on public.quick_list_templates;
create policy quick_list_templates_own on public.quick_list_templates for all to authenticated
  using (created_by = auth.uid() or public.is_super_admin())
  with check (created_by = auth.uid() or public.is_super_admin());

notify pgrst, 'reload schema';
