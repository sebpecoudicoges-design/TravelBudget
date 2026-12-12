-- After support-tickets-fixture.sql; apply member role and Plus migrations next.
alter table auth.users add column deleted_at timestamptz;
grant usage on schema auth to authenticated;
create table public.work_days (id integer primary key, user_id uuid not null);
create table public.wallets (id integer primary key, user_id uuid not null);
alter table public.work_days enable row level security;
alter table public.wallets enable row level security;
create policy own_days on public.work_days to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy own_wallets on public.wallets to authenticated using (user_id=auth.uid());
grant select, insert, update, delete on public.work_days, public.wallets to authenticated;
