-- Optional visual metadata, independent from the wallet balance and transactions.
begin;
set local lock_timeout = '5s';
alter table public.wallets add column card_network text;
alter table public.wallets add constraint wallets_card_network_ck check (
  card_network is null or (
    coalesce(lower(btrim(type)), '') = 'card'
    and card_network in ('visa', 'mastercard', 'amex', 'unionpay', 'other')
  )
);
create function public.wallet_clear_network_on_reclassify() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(lower(btrim(old.type)), '') = 'card'
      and coalesce(lower(btrim(new.type)), '') <> 'card'
  then new.card_network := null; end if;
  return new;
end;
$$;
revoke all on function public.wallet_clear_network_on_reclassify() from public, anon, authenticated;
create trigger wallet_clear_network_on_reclassify
before update of type on public.wallets for each row
execute function public.wallet_clear_network_on_reclassify();
commit;
