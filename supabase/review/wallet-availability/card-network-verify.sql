\set ON_ERROR_STOP 1
-- Disposable PostgreSQL only with synthetic balances.
create role anon;
create role authenticated;
create table public.wallets(id int primary key,type text,balance numeric);
insert into public.wallets values(1,'card',540.86),(2,'bank',200);
\ir ../../migrations/20261206042700_wallet_card_network.sql
do $$
begin
  if exists(select 1 from wallets where card_network is not null) then raise exception 'Legacy network guessing'; end if;
  update wallets set card_network='mastercard' where id=1;
  if not exists(select 1 from wallets where id=1 and balance=540.86 and card_network='mastercard') then raise exception 'Card metadata not stored independently'; end if;
  begin
    update wallets set card_network='visa' where id=2;
    raise exception 'Non-card network was accepted';
  exception when check_violation then null; end;
  begin
    update wallets set card_network='unexpected' where id=1;
    raise exception 'Unknown network was accepted';
  exception when check_violation then null; end;
  update wallets set type='bank' where id=1;
  if not exists(select 1 from wallets where id=1 and balance=540.86 and card_network is null) then
    raise exception 'Legacy reclassification failed';
  end if;
end$$;
