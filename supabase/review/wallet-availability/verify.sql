\set ON_ERROR_STOP 1
-- Disposable PostgreSQL only, all rows synthetic.
create role anon;
create role authenticated;
create table public.wallets(id int primary key,type text,balance numeric);
insert into public.wallets values(1,'savings',1000),(2,'bank',600);
\ir ../../migrations/20261206041000_wallet_savings_blocked_balance.sql
do $$
begin
  if exists(select 1 from wallets where blocked_balance<>0) then raise exception 'Legacy value changed'; end if;
  update wallets set blocked_balance=650 where id=1;
  if not exists(select 1 from wallets where id=1 and balance=1000 and blocked_balance=650) then raise exception 'Savings lock unavailable'; end if;
  begin
    update wallets set blocked_balance=100 where id=2;
    raise exception 'Bank cannot carry Savings hold';
  exception when check_violation then null; end;
  begin
    update wallets set blocked_balance=-5 where id=1;
    raise exception 'Negative hold was accepted';
  exception when check_violation then null; end;
  update wallets set type='bank' where id=1;
  if not exists(select 1 from wallets where id=1 and balance=1000 and blocked_balance=0) then
    raise exception 'Legacy reclassification failed';
  end if;
end$$;
