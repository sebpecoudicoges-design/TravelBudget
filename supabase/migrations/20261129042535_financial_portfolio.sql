-- Account-scoped, manually tracked non-cash assets. No Wallet or Budget writes.
create table public.financial_portfolios (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  entries jsonb not null check (jsonb_typeof(entries) = 'array' and octet_length(entries::text) <= 200000)
);
alter table public.financial_portfolios enable row level security;
revoke all on public.financial_portfolios from anon, authenticated, public;
grant select, insert on public.financial_portfolios to authenticated;
-- Account export reads the same user-scoped records with the server role.
grant select on public.financial_portfolios to service_role;
grant update (revision, entries) on public.financial_portfolios to authenticated;
create policy financial_portfolios_read on public.financial_portfolios
  for select to authenticated using ((select auth.uid()) = user_id);
create policy financial_portfolios_insert on public.financial_portfolios
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy financial_portfolios_update on public.financial_portfolios
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
