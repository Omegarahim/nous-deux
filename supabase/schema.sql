-- Nous deux : données partagées du couple (Supabase).
-- Une seule table générique "items" : col = type (members, tasks, events, imports, recurring, activity), id, data (JSON).
create extension if not exists pg_net;

create table if not exists public.items (
  col        text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
alter table public.items enable row level security;

-- Les deux personnes du couple (ajoutées par la fonction "join" après vérification du code du couple).
-- Toute autre personne qui créerait un compte sur ce projet ne voit et ne modifie rien.
create table if not exists public.couple_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.couple_members enable row level security;
revoke all on public.couple_members from anon, authenticated;
create or replace function public.in_couple() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from couple_members where user_id = auth.uid());
$$;
revoke execute on function public.in_couple() from public, anon;
grant execute on function public.in_couple() to authenticated;

-- Chacun voit et modifie tout, sauf les notifications, que seuls leur destinataire et leur auteur voient.
drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated
  using (public.in_couple() and (col <> 'activity' or data->'to' ? auth.uid()::text or data->>'by' = auth.uid()::text));
drop policy if exists items_insert on public.items;
create policy items_insert on public.items for insert to authenticated
  with check (public.in_couple() and (col <> 'activity' or data->>'by' = auth.uid()::text));
drop policy if exists items_update on public.items;
create policy items_update on public.items for update to authenticated
  using (public.in_couple() and col <> 'activity') with check (public.in_couple() and col <> 'activity');
drop policy if exists items_delete on public.items;
create policy items_delete on public.items for delete to authenticated using (public.in_couple());
revoke all on public.items from anon;

-- Mises à jour en direct entre les deux téléphones.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;

-- Code du couple (empreinte seulement), lu uniquement par la fonction "join".
create table if not exists public.couple_config (
  id        int primary key default 1 check (id = 1),
  code_hash text
);
alter table public.couple_config enable row level security;
revoke all on public.couple_config from anon, authenticated;

-- Notifications push (téléphone, même appli fermée)
create table if not exists public.push_config (
  id            int primary key default 1 check (id = 1),
  hook_secret   text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  vapid_public  text,
  vapid_private text
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
insert into public.push_config (id) values (1) on conflict do nothing;

create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language sql security definer set search_path = public as $$
  insert into push_subscriptions (endpoint, user_id, p256dh, auth)
  select p_endpoint, auth.uid(), p_p256dh, p_auth where public.in_couple()
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
$$;
create or replace function public.remove_push(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke execute on function public.save_push(text, text, text), public.remove_push(text) from public, anon;
grant execute on function public.save_push(text, text, text), public.remove_push(text) to authenticated;

-- Pastille de l'icône : notifications arrivées depuis la dernière ouverture de la cloche.
create or replace function public.badge_count(u uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from items a
  where a.col = 'activity' and a.data->'to' ? u::text
    and (a.data->>'at')::bigint > coalesce((select (m.data->>'lastSeen')::bigint from items m where m.col = 'members' and m.id = u::text), 0);
$$;
revoke execute on function public.badge_count(uuid) from public, anon, authenticated;

create or replace function public.push_on_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select hook_secret into s from push_config where id = 1;
  perform net.http_post(
    url := 'https://msqkeuaylczcpekrdmvk.supabase.co/functions/v1/nd-push',
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', s),
    timeout_milliseconds := 20000);
  return null;
exception when others then return null;
end $$;
revoke execute on function public.push_on_activity() from public, anon, authenticated;
drop trigger if exists items_push on public.items;
create trigger items_push after insert on public.items for each row when (new.col = 'activity') execute function public.push_on_activity();

-- Droits (les nouveaux projets Supabase n'en donnent plus par défaut aux tables créées en SQL).
grant all on public.items, public.couple_members, public.couple_config, public.push_config, public.push_subscriptions to service_role;
grant select, insert, update, delete on public.items to authenticated;
grant execute on function public.badge_count(uuid) to service_role;
