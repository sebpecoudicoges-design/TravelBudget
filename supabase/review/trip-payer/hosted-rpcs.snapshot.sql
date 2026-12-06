CREATE OR REPLACE FUNCTION public.trip_apply_expense_v2(p_trip_id uuid, p_payload jsonb)
 RETURNS TABLE(expense_id uuid, transaction_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid;
  v_expense_id uuid;
  v_existing_tx_id uuid;
  v_tx_id uuid;

  v_date date;
  v_label text;
  v_amount numeric;
  v_currency text;
  v_paid_by_member_id uuid;
  v_sum numeric;
  v_category text;
  v_subcategory text;
  v_budget_date_start date;
  v_budget_date_end date;

  v_wallet_enabled boolean;
  v_wallet_id uuid;
  v_tx_type text;
  v_pay_now boolean;
  v_out_of_budget boolean;
  v_night_covered boolean;
  v_affects_budget boolean;

  v_fx_rate_snapshot numeric;
  v_fx_source_snapshot text;
  v_fx_snapshot_at timestamptz;
  v_fx_base_currency_snapshot text;
  v_fx_tx_currency_snapshot text;
begin
  v_uid := auth.uid();

  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if p_trip_id is null then
    raise exception 'trip_id required';
  end if;

  if not exists (
    select 1
    from public.trip_participants tp
    where tp.trip_id = p_trip_id
      and tp.auth_user_id = v_uid
  ) then
    raise exception 'not authorized';
  end if;

  v_expense_id := nullif(p_payload->>'expense_id', '')::uuid;
  v_date := (p_payload->>'date')::date;
  v_label := coalesce(p_payload->>'label', '');
  v_amount := (p_payload->>'amount')::numeric;
  v_currency := coalesce(p_payload->>'currency', '');
  v_paid_by_member_id := nullif(p_payload->>'paid_by_member_id', '')::uuid;
  v_category := nullif(trim(coalesce(p_payload->>'category', '')), '');
  v_subcategory := nullif(trim(coalesce(p_payload->>'subcategory', '')), '');
  v_budget_date_start := coalesce((p_payload->>'budget_date_start')::date, v_date);
  v_budget_date_end := coalesce((p_payload->>'budget_date_end')::date, v_budget_date_start, v_date);

  if v_date is null or v_label = '' or v_amount is null or v_currency = '' or v_paid_by_member_id is null then
    raise exception 'missing fields';
  end if;

  if v_budget_date_end < v_budget_date_start then
    raise exception 'budget_date_end before budget_date_start';
  end if;

  if not exists (
    select 1
    from public.trip_members tm
    where tm.id = v_paid_by_member_id
      and tm.trip_id = p_trip_id
  ) then
    raise exception 'paid_by_member_id invalid';
  end if;

  if v_expense_id is null then
    insert into public.trip_expenses(
      id,
      user_id,
      trip_id,
      date,
      label,
      amount,
      currency,
      paid_by_member_id,
      category,
      subcategory,
      budget_date_start,
      budget_date_end,
      created_at,
      transaction_id
    )
    values(
      gen_random_uuid(),
      v_uid,
      p_trip_id,
      v_date,
      v_label,
      v_amount,
      v_currency,
      v_paid_by_member_id,
      v_category,
      v_subcategory,
      v_budget_date_start,
      v_budget_date_end,
      now(),
      null
    )
    returning trip_expenses.id, trip_expenses.transaction_id
    into v_expense_id, v_existing_tx_id;
  else
    update public.trip_expenses e
    set
      date = v_date,
      label = v_label,
      amount = v_amount,
      currency = v_currency,
      paid_by_member_id = v_paid_by_member_id,
      category = v_category,
      subcategory = v_subcategory,
      budget_date_start = v_budget_date_start,
      budget_date_end = v_budget_date_end
    where e.id = v_expense_id
      and e.trip_id = p_trip_id
    returning e.transaction_id
    into v_existing_tx_id;

    if not found then
      raise exception 'expense not found';
    end if;

    delete from public.trip_expense_shares s
    where s.trip_id = p_trip_id
      and s.expense_id = v_expense_id;

    delete from public.trip_expense_budget_links l
    where l.trip_id = p_trip_id
      and l.expense_id = v_expense_id;
  end if;

  insert into public.trip_expense_shares(
    id,
    user_id,
    expense_id,
    member_id,
    share_amount,
    created_at,
    trip_id
  )
  select
    gen_random_uuid(),
    v_uid,
    v_expense_id,
    (x->>'member_id')::uuid,
    (x->>'share_amount')::numeric,
    now(),
    p_trip_id
  from jsonb_array_elements(coalesce(p_payload->'shares', '[]'::jsonb)) as x;

  select coalesce(sum(s.share_amount), 0)
  into v_sum
  from public.trip_expense_shares s
  where s.trip_id = p_trip_id
    and s.expense_id = v_expense_id;

  if abs(v_sum - v_amount) > 0.01 then
    raise exception 'shares_sum_mismatch: sum=% amount=%', v_sum, v_amount;
  end if;

  v_wallet_enabled := coalesce((p_payload->'wallet_tx'->>'enabled')::boolean, false);
  v_tx_id := null;

  if v_wallet_enabled then
    v_wallet_id := nullif(p_payload->'wallet_tx'->>'wallet_id', '')::uuid;
    v_tx_type := coalesce(p_payload->'wallet_tx'->>'type', 'expense');
    v_pay_now := coalesce((p_payload->'wallet_tx'->>'pay_now')::boolean, true);
    v_out_of_budget := coalesce((p_payload->'wallet_tx'->>'out_of_budget')::boolean, false);
    v_night_covered := coalesce((p_payload->'wallet_tx'->>'night_covered')::boolean, false);
    v_affects_budget := coalesce((p_payload->'wallet_tx'->>'affects_budget')::boolean, true);

    if v_wallet_id is null then
      raise exception 'wallet_id required when wallet_tx.enabled=true';
    end if;

    if not exists (
      select 1
      from public.wallets w
      where w.id = v_wallet_id
        and w.user_id = v_uid
    ) then
      raise exception 'wallet_id invalid';
    end if;

    v_fx_rate_snapshot := nullif(p_payload->'wallet_tx'->>'fx_rate_snapshot', '')::numeric;
    v_fx_source_snapshot := nullif(p_payload->'wallet_tx'->>'fx_source_snapshot', '');
    v_fx_snapshot_at := nullif(p_payload->'wallet_tx'->>'fx_snapshot_at', '')::timestamptz;
    v_fx_base_currency_snapshot := nullif(p_payload->'wallet_tx'->>'fx_base_currency_snapshot', '');
    v_fx_tx_currency_snapshot := nullif(p_payload->'wallet_tx'->>'fx_tx_currency_snapshot', '');

    if v_existing_tx_id is not null then
      perform public.delete_transaction(v_existing_tx_id);
      v_existing_tx_id := null;
    end if;

    select public.apply_transaction_v2(
      v_wallet_id,
      v_tx_type,
      v_label,
      v_amount,
      v_currency,
      v_date,
      v_date,
      coalesce(v_category, 'Partage'),
      v_subcategory,
      v_pay_now,
      v_out_of_budget,
      v_night_covered,
      v_affects_budget,
      v_expense_id,
      null,
      v_fx_rate_snapshot,
      v_fx_source_snapshot,
      v_fx_snapshot_at,
      v_fx_base_currency_snapshot,
      v_fx_tx_currency_snapshot,
      v_uid,
      v_budget_date_start,
      v_budget_date_end
    )
    into v_tx_id;

    update public.trip_expenses e
    set transaction_id = v_tx_id
    where e.id = v_expense_id
      and e.trip_id = p_trip_id;

    insert into public.trip_expense_budget_links(
      id,
      user_id,
      trip_id,
      expense_id,
      member_id,
      transaction_id,
      created_at
    )
    values(
      gen_random_uuid(),
      v_uid,
      p_trip_id,
      v_expense_id,
      v_paid_by_member_id,
      v_tx_id,
      now()
    );
  else
    if v_existing_tx_id is not null then
      perform public.delete_transaction(v_existing_tx_id);

      update public.trip_expenses e
      set transaction_id = null
      where e.id = v_expense_id
        and e.trip_id = p_trip_id;
    end if;
  end if;

  return query
  select v_expense_id, v_tx_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trip_request_payer_approval(p_expense_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text := '';
  v_exp public.trip_expenses%rowtype;
  v_trip public.trip_groups%rowtype;
  v_payer public.trip_members%rowtype;
  v_share record;
  v_target_uid uuid;
  v_first_item_id uuid := null;
  v_item_id uuid;
  v_source_message_id text;
  v_raw text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select lower(trim(coalesce(u.email, '')))
    into v_email
  from auth.users u
  where u.id = v_uid;

  select *
    into v_exp
  from public.trip_expenses
  where id = p_expense_id;

  if not found then
    raise exception 'Trip expense not found';
  end if;

  if not exists (
    select 1
    from public.trip_participants tp
    where tp.trip_id = v_exp.trip_id
      and tp.auth_user_id = v_uid
  ) then
    raise exception 'Not a trip participant';
  end if;

  select *
    into v_trip
  from public.trip_groups
  where id = v_exp.trip_id;

  select *
    into v_payer
  from public.trip_members
  where id = v_exp.paid_by_member_id
    and trip_id = v_exp.trip_id;

  v_raw := 'Validation part Budget Trip - ' || coalesce(v_trip.name, 'Trip') || ' - ' || coalesce(v_exp.label, 'Dépense') || ' - ' || v_exp.amount::text || ' ' || v_exp.currency;

  for v_share in
    select
      s.member_id,
      s.share_amount,
      tm.name as member_name,
      tm.email as member_email,
      tm.auth_user_id as member_auth_user_id
    from public.trip_expense_shares s
    join public.trip_members tm
      on tm.id = s.member_id
     and tm.trip_id = s.trip_id
    where s.expense_id = v_exp.id
      and coalesce(s.share_amount, 0) > 0
  loop
    v_target_uid := v_share.member_auth_user_id;

    if v_target_uid is null and coalesce(v_share.member_email, '') <> '' then
      select u.id
        into v_target_uid
      from auth.users u
      where lower(u.email) = lower(trim(v_share.member_email))
      order by u.created_at desc
      limit 1;
    end if;

    if v_target_uid is null or v_target_uid = v_uid then
      continue;
    end if;

    if exists (
      select 1
      from public.trip_expense_budget_links l
      where l.expense_id = v_exp.id
        and l.member_id = v_share.member_id
    ) then
      continue;
    end if;

    v_source_message_id := 'trip-budget-share-approval:' || v_exp.id::text || ':' || v_share.member_id::text || ':' || v_target_uid::text;

    insert into public.inbox_items (
      user_id,
      travel_id,
      source,
      source_from,
      source_message_id,
      status,
      raw_text,
      media_count,
      media,
      target_type,
      target_id,
      snoozed_until,
      deleted_at,
      error_message
    )
    values (
      v_target_uid,
      null,
      'trip_payer_approval',
      v_email,
      v_source_message_id,
      'pending',
      v_raw,
      0,
      jsonb_build_object(
        'kind', 'trip_payer_approval',
        'trip_id', v_exp.trip_id,
        'trip_name', coalesce(v_trip.name, 'Trip'),
        'expense_id', v_exp.id,
        'expense_label', v_exp.label,
        'amount', v_exp.amount,
        'currency', v_exp.currency,
        'date', v_exp.date,
        'budget_date_start', v_exp.budget_date_start,
        'budget_date_end', v_exp.budget_date_end,
        'category', v_exp.category,
        'subcategory', v_exp.subcategory,
        'member_id', v_share.member_id,
        'member_name', v_share.member_name,
        'member_share_amount', v_share.share_amount,
        'payer_member_id', v_exp.paid_by_member_id,
        'payer_member_name', coalesce(v_payer.name, ''),
        'payer_share_amount', v_share.share_amount,
        'created_by', v_uid,
        'created_by_email', v_email
      ),
      'trip_expense',
      v_exp.id,
      null,
      null,
      null
    )
    on conflict (source_message_id) do update
      set status = 'pending',
          raw_text = excluded.raw_text,
          media = excluded.media,
          target_type = excluded.target_type,
          target_id = excluded.target_id,
          snoozed_until = null,
          deleted_at = null,
          error_message = null
    returning id into v_item_id;

    if v_first_item_id is null then
      v_first_item_id := v_item_id;
    end if;
  end loop;

  return v_first_item_id;
end;
$function$;
