-- Correct amounts as a group, keeping the original wallet entries and their links.
-- Preview uses the same calculation as the actual write. Never substitute today's FX.
create function public.correct_wallet_transfer_v1(
  p_transfer_id uuid, p_expected_updated_at timestamptz,
  p_from_amount numeric, p_to_amount numeric,
  p_preview boolean, p_expected_fee numeric
) returns jsonb
language plpgsql security invoker set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_transfer public.wallet_transfers%rowtype;
  v_source public.transactions%rowtype;
  v_dest public.transactions%rowtype;
  v_fee_row public.transactions%rowtype;
  v_fee_id uuid;
  v_rate numeric;
  v_from_rate numeric;
  v_to_rate numeric;
  v_from_source text;
  v_to_source text;
  v_fx_source text;
  v_fee numeric;
begin
  if v_user is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  if p_preview is null or not coalesce(p_from_amount > 0 and p_to_amount > 0
                                      and p_from_amount = round(p_from_amount, 2)
                                      and p_to_amount = round(p_to_amount, 2)
                                      and p_from_amount < 1000000000 and p_to_amount < 1000000000, false) then
    raise exception 'TRANSFER_INVALID_AMOUNTS';
  end if;

  select * into v_transfer from public.wallet_transfers
    where id = p_transfer_id and user_id = v_user for update;
  if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;
  if v_transfer.updated_at is distinct from p_expected_updated_at then
    raise exception 'TRANSFER_STALE';
  end if;

  -- Same row-lock order on every replacement; reconciliation also locks its transaction.
  perform id from public.transactions
    where user_id = v_user and internal_transfer_id = p_transfer_id order by id for update;
  select * into v_source from public.transactions where id = v_transfer.from_transaction_id
    and user_id = v_user and internal_transfer_id = p_transfer_id;
  select * into v_dest from public.transactions where id = v_transfer.to_transaction_id
    and user_id = v_user and internal_transfer_id = p_transfer_id;
  if v_source.id is null or v_dest.id is null or v_source.id = v_dest.id
     or v_source.type is distinct from 'expense' or v_dest.type is distinct from 'income'
     or v_source.wallet_id is distinct from v_transfer.from_wallet_id
     or v_dest.wallet_id is distinct from v_transfer.to_wallet_id
     or v_source.currency is distinct from v_transfer.from_currency
     or v_dest.currency is distinct from v_transfer.to_currency
     or v_source.amount is distinct from v_transfer.from_amount
     or v_dest.amount is distinct from v_transfer.to_amount
     or v_source.pay_now is not true or v_dest.pay_now is not true
     or v_source.out_of_budget is not true or v_dest.out_of_budget is not true
     or v_source.affects_budget is not false or v_dest.affects_budget is not false then
    raise exception 'TRANSFER_INCOMPLETE';
  end if;
  v_fee_id := v_transfer.fee_transaction_id;
  if (select count(*) from public.transactions where user_id = v_user and internal_transfer_id = p_transfer_id)
        <> (case when v_fee_id is null then 2 else 3 end) then
    raise exception 'TRANSFER_INCOMPLETE';
  end if;
  if v_fee_id is not null then
    select * into v_fee_row from public.transactions where id = v_fee_id
      and user_id = v_user and internal_transfer_id = p_transfer_id;
    if v_fee_row.id is null or v_fee_row.type is distinct from 'expense'
       or v_fee_row.pay_now is not false or v_fee_row.affects_budget is not true
       or v_fee_row.out_of_budget is not false or v_fee_row.wallet_id is distinct from v_source.wallet_id
       or v_fee_row.currency is distinct from v_source.currency
       or v_fee_row.amount is distinct from v_transfer.fee_amount then
      raise exception 'TRANSFER_INCOMPLETE';
    end if;
  end if;
  if exists (select 1 from public.wallet_transaction_reconciliation
             where transaction_id in (v_source.id, v_dest.id, v_fee_id) and user_id = v_user) then
    raise exception 'TRANSFER_RECONCILED';
  end if;

  if v_transfer.fee_enabled is true then
    if v_transfer.from_currency = v_transfer.to_currency then
      v_rate := 1;
      v_fx_source := 'same_currency';
    elsif coalesce(v_fee_row.fx_rate_snapshot, v_transfer.fee_fx_rate) > 0 then
      v_rate := coalesce(v_fee_row.fx_rate_snapshot, v_transfer.fee_fx_rate);
      v_fx_source := coalesce(v_fee_row.fx_source_snapshot, v_transfer.fee_fx_source, 'original_transfer');
    else
      -- Use only historical rates readable by this account; do not grant access
      -- to the existing elevated FX helper, which takes an arbitrary user ID.
      with currencies(side, currency) as (
        values (1, v_transfer.from_currency), (2, v_transfer.to_currency)
      ), dated as (
        select c.side,
          case when c.currency = 'EUR' then 1
               else coalesce(1 / nullif(official.units_per_eur, 0), manual.rate_to_eur) end as rate,
          case when c.currency = 'EUR' then 'EUR'
               else coalesce(official.source, case when manual.rate_to_eur > 0 then 'manual' end) end as source
        from currencies c
        left join lateral (
          select (r.rates ->> c.currency)::numeric as units_per_eur, coalesce(r.source, 'ECB') as source
          from public.fx_rates r
          where r.as_of <= v_transfer.transfer_date and r.rates ? c.currency
            and (r.rates ->> c.currency)::numeric > 0
          order by r.as_of desc limit 1
        ) official on c.currency <> 'EUR'
        left join lateral (
          select m.rate_to_eur from public.fx_manual_rates m
          where m.user_id = v_user and m.currency = c.currency
            and m.as_of <= v_transfer.transfer_date and m.rate_to_eur > 0
          order by m.as_of desc limit 1
        ) manual on c.currency <> 'EUR' and official.units_per_eur is null
      )
      select max(rate) filter (where side = 1), max(rate) filter (where side = 2),
             max(source) filter (where side = 1), max(source) filter (where side = 2)
      into v_from_rate, v_to_rate, v_from_source, v_to_source from dated;
      if not coalesce(v_from_rate > 0 and v_to_rate > 0, false) then
        raise exception 'TRANSFER_FX_UNAVAILABLE';
      end if;
      v_rate := v_to_rate / v_from_rate;
      v_fx_source := concat_ws('+', v_to_source, v_from_source);
    end if;
    v_fee := greatest(0, round(p_from_amount - p_to_amount * v_rate, 2));
  end if;

  if v_fee_id is not null and coalesce(v_fee, 0) = 0 and (
     exists (select 1 from public.transaction_documents where transaction_id = v_fee_id)
     or exists (select 1 from public.trip_expenses where transaction_id = v_fee_id)
     or exists (select 1 from public.trip_settlement_events where transaction_id = v_fee_id)
     or exists (select 1 from public.trip_expense_budget_links where transaction_id = v_fee_id)
     or exists (select 1 from public.asset_ownership_events where linked_transaction_id = v_fee_id)
     or exists (select 1 from public.asset_transaction_links where transaction_id = v_fee_id)
     or exists (select 1 from public.work_income_events where transaction_id = v_fee_id)
  ) then
    raise exception 'TRANSFER_FEE_LINKED';
  end if;

  if not p_preview then
    if p_expected_fee is distinct from v_fee then raise exception 'TRANSFER_PREVIEW_CHANGED'; end if;
    update public.transactions set amount = p_from_amount, updated_at = now()
      where id = v_source.id and user_id = v_user;
    if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;
    update public.transactions set amount = p_to_amount, updated_at = now()
      where id = v_dest.id and user_id = v_user;
    if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;

    if v_fee > 0 and v_fee_id is not null then
      update public.transactions set amount = v_fee, updated_at = now()
        where id = v_fee_id and user_id = v_user;
      if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;
    elsif v_fee > 0 then
      insert into public.transactions (
        user_id, wallet_id, period_id, travel_id, type, amount, currency,
        category, subcategory, label, date_start, date_end, budget_date_start, budget_date_end,
        pay_now, out_of_budget, night_covered, affects_budget, is_internal, internal_transfer_id,
        fx_rate_snapshot, fx_source_snapshot, fx_snapshot_at, fx_base_currency_snapshot, fx_tx_currency_snapshot
      ) values (
        v_user, v_source.wallet_id, v_source.period_id, v_source.travel_id, 'expense', v_fee, v_source.currency,
        coalesce(nullif(v_transfer.fee_category, ''), 'Frais bancaires'),
        coalesce(nullif(v_transfer.fee_subcategory, ''), 'Change / transfert'),
        concat(v_transfer.label, ' — frais estimés'), v_transfer.transfer_date, v_transfer.transfer_date,
        v_transfer.transfer_date, v_transfer.transfer_date, false, false, false, true, false, p_transfer_id,
        v_rate, v_fx_source, now(), v_source.currency, v_dest.currency
      ) returning id into v_fee_id;
    elsif v_fee_id is not null then
      delete from public.transactions where id = v_fee_id and user_id = v_user;
      if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;
      v_fee_id := null;
    end if;

    update public.wallet_transfers
      set from_amount = p_from_amount, to_amount = p_to_amount, fee_amount = nullif(v_fee, 0),
          fee_currency = case when v_fee > 0 then v_source.currency end,
          fee_fx_rate = v_rate, fee_fx_source = v_fx_source, fee_transaction_id = v_fee_id,
          updated_at = now()
      where id = p_transfer_id and user_id = v_user;
    if not found then raise exception 'TRANSFER_UNAVAILABLE'; end if;
  end if;

  return jsonb_build_object('fee', v_fee, 'feeCurrency', v_source.currency);
end;
$function$;

revoke all on function public.correct_wallet_transfer_v1(uuid, timestamptz, numeric, numeric, boolean, numeric) from public, anon;
grant execute on function public.correct_wallet_transfer_v1(uuid, timestamptz, numeric, numeric, boolean, numeric) to authenticated;
