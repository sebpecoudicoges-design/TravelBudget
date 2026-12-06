-- Savings remains an owned balance; the extra amount only marks availability.
begin;
set local lock_timeout = '5s';
alter table public.wallets add column if not exists blocked_balance numeric(16,4) not null default 0;
alter table public.wallets add constraint wallets_blocked_savings_amount_ck
  check (blocked_balance >= 0 and blocked_balance < 1000000000000
    and (blocked_balance = 0 or coalesce(lower(btrim(type)),'') = 'savings'));
-- Older clients can still change the wallet type. Reclassification away from
-- savings explicitly clears the marker, it does not change the balance.
create function public.wallet_clear_blocked_on_reclassify() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(lower(btrim(old.type)),'')='savings'
      and coalesce(lower(btrim(new.type)),'')<>'savings' then new.blocked_balance:=0; end if;
  return new;
end;
$$;
revoke all on function public.wallet_clear_blocked_on_reclassify() from public,anon,authenticated;
create trigger wallet_clear_blocked_on_reclassify
before update of type on public.wallets for each row
execute function public.wallet_clear_blocked_on_reclassify();
commit;
