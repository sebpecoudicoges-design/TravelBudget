-- Candidate only: do not apply in a hosted environment before the rollout review.
-- Extends creation without changing the existing RPC or retargeting old drafts.
begin;
-- No accounts and disabled by default. Admin changes are outside the application.
create schema trip_offline_pilot_private;
revoke all on schema trip_offline_pilot_private from public, anon, authenticated;
create table trip_offline_pilot_private.settings (
  singleton boolean primary key check (singleton),
  accepting_new boolean not null default false
);
insert into trip_offline_pilot_private.settings(singleton) values(true);
create table trip_offline_pilot_private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table trip_offline_pilot_private.permits (
  request_id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  issued_at timestamptz not null default pg_catalog.now(),
  used_at timestamptz
);
create unique index trip_offline_one_unused_per_device on trip_offline_pilot_private.permits(user_id,device_id)
  where used_at is null;
revoke all on all tables in schema trip_offline_pilot_private from public, anon, authenticated;

create function public.trip_reserve_offline_budget_pilot_v1(p_device_id uuid)
returns uuid
language plpgsql security definer set search_path=''
as $permit$
declare
  v_uid uuid := auth.uid();
  v_request uuid;
begin
  if v_uid is null or p_device_id is null then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trip-offline-pilot:'||v_uid::text,0));
  if not exists(select 1 from trip_offline_pilot_private.settings s where s.singleton and s.accepting_new for share)
     or not exists(select 1 from trip_offline_pilot_private.accounts a where a.user_id=v_uid for share) then
    return null;
  end if;
  select p.request_id into v_request from trip_offline_pilot_private.permits p
    where p.user_id=v_uid and p.device_id=p_device_id and p.used_at is null;
  if found then return v_request; end if;
  if (select count(*) from trip_offline_pilot_private.permits p where p.user_id=v_uid and p.used_at is null)>=2 then
    return null;
  end if;
  insert into trip_offline_pilot_private.permits(user_id,device_id)
    values(v_uid,p_device_id) returning request_id into v_request;
  return v_request;
end;
$permit$;
revoke all on function public.trip_reserve_offline_budget_pilot_v1(uuid) from public, anon;
grant execute on function public.trip_reserve_offline_budget_pilot_v1(uuid) to authenticated;

create table public.trip_budget_create_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  request_id uuid not null,
  intent_hash bytea not null,
  expense_id uuid not null,
  budget_transaction_id uuid not null,
  payer_approval_id uuid,
  budget_conversion jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, trip_id, request_id)
);
alter table public.trip_budget_create_receipts enable row level security;
revoke all on public.trip_budget_create_receipts from public, anon, authenticated;

create function public.trip_create_third_party_budget_expense_v1(
  p_trip_id uuid, p_request_id uuid, p_wallet_id uuid, p_payload jsonb
) returns table(expense_id uuid, budget_transaction_id uuid, payer_approval_id uuid)
language plpgsql security definer set search_path = ''
as $rpc$
declare
  v_uid uuid := auth.uid();
  v_me uuid;
  v_own_count integer;
  v_payer uuid;
  v_payer_account uuid;
  v_expected_payer_account uuid;
  v_approval uuid;
  v_period uuid;
  v_travel uuid;
  v_date date;
  v_budget_start date;
  v_budget_end date;
  v_currency text;
  v_budget_currency text;
  v_budget_share numeric;
  v_fx jsonb;
  v_fx_rate numeric;
  v_fx_normalized jsonb;
  v_label text;
  v_category text;
  v_subcategory text;
  v_amount numeric;
  v_share numeric;
  v_expense uuid;
  v_tx uuid;
  v_input jsonb;
  v_intent_hash bytea;
  v_existing public.trip_budget_create_receipts%rowtype;
  v_closed_at timestamptz;
begin
  if v_uid is null or p_trip_id is null or p_request_id is null or p_wallet_id is null
     or pg_catalog.jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Invalid authenticated Trip creation request';
  end if;
  if not exists (select 1 from public.trip_participants p where p.trip_id=p_trip_id and p.auth_user_id=v_uid and p.role in ('owner','member')) then
    raise exception 'Trip membership required';
  end if;

  if pg_catalog.pg_column_size(p_payload)>16384
     or p_payload - array['date','label','amount','currency','paid_by_member_id','category','subcategory','budget_date_start','budget_date_end','expected_period_id','expected_travel_id','expected_payer_account_id','budget_fx','shares'] <> '{}'::jsonb
     or pg_catalog.jsonb_typeof(p_payload->'shares') is distinct from 'array' then
    raise exception 'Unsupported Trip creation fields';
  end if;
  v_currency := pg_catalog.upper(pg_catalog.btrim(p_payload->>'currency'));
  v_label := pg_catalog.btrim(p_payload->>'label');
  v_category := coalesce(nullif(pg_catalog.btrim(p_payload->>'category'),''),'Partage');
  v_subcategory := nullif(pg_catalog.btrim(p_payload->>'subcategory'),'');
  v_date := (p_payload->>'date')::date;
  v_budget_start := coalesce((p_payload->>'budget_date_start')::date,v_date);
  v_budget_end := coalesce((p_payload->>'budget_date_end')::date,v_budget_start);
  v_amount := (p_payload->>'amount')::numeric;
  v_payer := (p_payload->>'paid_by_member_id')::uuid;
  v_expected_payer_account := (p_payload->>'expected_payer_account_id')::uuid;
  v_fx := p_payload->'budget_fx';
  v_budget_currency := v_currency;
  if v_fx is not null then
    if pg_catalog.jsonb_typeof(v_fx) is distinct from 'object'
       or v_fx - array['from','to','rate','anchor_date','source'] <> '{}'::jsonb
       or v_fx->>'from' is distinct from v_currency
       or coalesce(v_fx->>'to','') !~ '^[A-Z]{3}$'
       or v_fx->>'to'=v_currency
       or v_fx->>'anchor_date' is distinct from v_date::text
       or coalesce(v_fx->>'source','') not in ('budget-segment-fixed','budget-segment-cached')
       or pg_catalog.jsonb_typeof(v_fx->'rate') is distinct from 'number' then
      raise exception 'Invalid saved Budget conversion';
    end if;
    v_fx_rate := (v_fx->>'rate')::numeric;
    if not (v_fx_rate>=0.000000000001 and v_fx_rate<=1000000 and v_fx_rate=pg_catalog.round(v_fx_rate,12)) then
      raise exception 'Invalid saved Budget rate';
    end if;
    v_budget_currency := v_fx->>'to';
    v_fx_normalized := pg_catalog.jsonb_build_object('from',v_currency,'to',v_budget_currency,
      'rate',pg_catalog.round(v_fx_rate,12),'anchor_date',v_date,'source',v_fx->>'source');
  end if;
  v_period := (p_payload->>'expected_period_id')::uuid;
  v_travel := (p_payload->>'expected_travel_id')::uuid;

  if v_date is null or not pg_catalog.isfinite(v_date)
     or not pg_catalog.isfinite(v_budget_start) or not pg_catalog.isfinite(v_budget_end) or v_budget_end<v_budget_start
     or coalesce(v_currency,'') !~ '^[A-Z]{3}$'
     or coalesce(pg_catalog.length(v_label),0) not between 1 and 240
     or pg_catalog.length(v_category)>120 or coalesce(pg_catalog.length(v_subcategory),0)>120
     or v_amount is null or not(v_amount>0 and v_amount<=999999999 and v_amount=pg_catalog.round(v_amount,2))
     or v_payer is null or v_period is null or v_travel is null or pg_catalog.jsonb_array_length(p_payload->'shares') not between 2 and 100 then
    raise exception 'Invalid Trip expense details';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(p_payload->'shares') item
    where pg_catalog.jsonb_typeof(item) is distinct from 'object'
      or item - array['member_id','share_amount'] <> '{}'::jsonb
      or item->>'member_id' is null or item->>'share_amount' is null) then
    raise exception 'Invalid Trip shares';
  end if;

  if exists(select 1 from pg_catalog.jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric)
            where not(s.share_amount>=0 and s.share_amount<=v_amount and s.share_amount=pg_catalog.round(s.share_amount,2))
               or not exists(select 1 from public.trip_members m where m.id=s.member_id and m.trip_id=p_trip_id)) then
    raise exception 'Invalid Trip share member or amount';
  end if;
  if (select sum(s.share_amount)<>v_amount or count(distinct s.member_id)<>count(*) from
       pg_catalog.jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric)) then
    raise exception 'Trip shares do not match the expense';
  end if;

  v_input := pg_catalog.jsonb_build_object('date',v_date,'label',v_label,'amount',pg_catalog.round(v_amount,2),'currency',v_currency,
    'category',v_category,'subcategory',v_subcategory,'paid_by_member_id',v_payer,
    'budget_date_start',v_budget_start,'budget_date_end',v_budget_end,
    'shares',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('member_id',s.member_id,'share_amount',pg_catalog.round(s.share_amount,2)) order by s.member_id)
       from pg_catalog.jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric)));
  v_intent_hash := pg_catalog.sha256(pg_catalog.convert_to((v_input || pg_catalog.jsonb_build_object('wallet',p_wallet_id,'period',v_period,'travel',v_travel,'payer_account',v_expected_payer_account,'budget_fx',v_fx_normalized))::text,'UTF8'));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text||':'||p_trip_id::text||':'||p_request_id::text,0));
  select r.* into v_existing from public.trip_budget_create_receipts r
    where r.user_id=v_uid and r.trip_id=p_trip_id and r.request_id=p_request_id;
  if found then
    if v_existing.intent_hash<>v_intent_hash then raise exception 'Trip request already used with different details'; end if;
    if not exists (select 1 from public.trip_expenses e where e.id=v_existing.expense_id and e.user_id=v_uid and e.trip_id=p_trip_id)
       or not exists (select 1 from public.trip_expense_budget_links l where l.expense_id=v_existing.expense_id
         and l.transaction_id=v_existing.budget_transaction_id and l.user_id=v_uid and l.trip_id=p_trip_id) then
      raise exception 'Previously recorded Trip expense or Budget link no longer present';
    end if;
    return query select v_existing.expense_id,v_existing.budget_transaction_id,v_existing.payer_approval_id;
    return;
  end if;

  -- Receipts above remain available; an unused permit reserved before a pause
  -- can be used once so that an already saved offline draft can still drain.
  update trip_offline_pilot_private.permits p set used_at=pg_catalog.now()
    where p.request_id=p_request_id and p.user_id=v_uid and p.used_at is null;
  if not found then raise exception 'A reserved Trip offline pilot permit is required'; end if;

  select g.closed_at into v_closed_at from public.trip_groups g where g.id=p_trip_id for share;
  if not found or v_closed_at is not null then raise exception 'Trip not open'; end if;
  select count(*),(array_agg(m.id order by m.id))[1] into v_own_count,v_me
    from public.trip_members m where m.trip_id=p_trip_id and m.auth_user_id=v_uid;
  select m.auth_user_id into v_payer_account from public.trip_members m
    where m.id=v_payer and m.trip_id=p_trip_id for share;
  if not found or v_own_count<>1 or v_me=v_payer or v_payer_account=v_uid
     or v_payer_account is distinct from v_expected_payer_account then
    raise exception 'Other payer and one linked personal member must match the saved request';
  end if;
  if v_payer_account is not null and (
    not exists(select 1 from public.trip_participants tp where tp.trip_id=p_trip_id and tp.auth_user_id=v_payer_account and tp.role in ('owner','member') for share)
    or not exists(select 1 from pg_catalog.jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric) where s.member_id=v_payer and s.share_amount>0)
  ) then
    raise exception 'Registered payer must be an active participant with a positive share';
  end if;
  select s.share_amount into v_share from pg_catalog.jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric) where s.member_id=v_me;
  if coalesce(v_share,0)<=0 then raise exception 'Personal share must be positive'; end if;
  v_budget_share := pg_catalog.round(v_share*coalesce(v_fx_rate,1),2);
  if not(v_budget_share>0 and v_budget_share<=999999999) then
    raise exception 'Converted Budget share is outside supported amount range';
  end if;
  if not exists (select 1 from public.wallets w where w.id=p_wallet_id and w.user_id=v_uid
                 and w.currency=v_budget_currency and not coalesce(w.archived,false)
                 and w.period_id=v_period and w.travel_id=v_travel for share) then
    raise exception 'Active Wallet of matching currency and scope required';
  end if;
  if not exists (select 1 from public.periods p where p.id=v_period and p.user_id=v_uid and p.travel_id=v_travel
      and p.base_currency=v_budget_currency and v_date between p.start_date and p.end_date
      and v_budget_start>=p.start_date and v_budget_end<=p.end_date for share) then
    raise exception 'Budget dates and currency must belong to expected Wallet period';
  end if;

  select r.expense_id into strict v_expense from public.trip_apply_expense_v2(
    p_trip_id, v_input || pg_catalog.jsonb_build_object('wallet_tx',pg_catalog.jsonb_build_object('enabled',false))) as r;
  update public.trip_expenses e set kind='expense' where e.id=v_expense and e.trip_id=p_trip_id and e.user_id=v_uid;
  if not found then raise exception 'Trip expense receipt missing'; end if;

  v_tx := public.apply_transaction_v2(p_wallet_id=>p_wallet_id, p_type=>'expense',
    p_label=>'[Trip] '||v_label, p_amount=>v_budget_share, p_currency=>v_budget_currency,
    p_date_start=>v_date,p_date_end=>v_date,p_budget_date_start=>v_budget_start,p_budget_date_end=>v_budget_end,
    p_category=>v_category,p_subcategory=>v_subcategory,p_pay_now=>false,p_out_of_budget=>false,p_affects_budget=>true,
    p_offline_dedupe_key=>'trip-budget-share:'||v_expense::text||':'||v_me::text);
  update public.transactions t set is_internal=true where t.id=v_tx and t.user_id=v_uid and t.wallet_id=p_wallet_id
    and t.period_id=v_period and t.travel_id=v_travel and t.amount=v_budget_share and t.currency=v_budget_currency and t.pay_now=false and t.affects_budget=true;
  if not found then raise exception 'Trip Budget transaction receipt missing'; end if;
  insert into public.trip_expense_budget_links(id,user_id,trip_id,expense_id,member_id,transaction_id,created_at)
    values (pg_catalog.gen_random_uuid(),v_uid,p_trip_id,v_expense,v_me,v_tx,pg_catalog.now());
  if v_payer_account is not null then
    perform public.trip_request_payer_approval(v_expense);
    select i.id into strict v_approval from public.inbox_items i
      where i.user_id=v_payer_account and i.source='trip_payer_approval'
        and i.target_type='trip_expense' and i.target_id=v_expense and i.status='pending'
        and i.media->>'member_id'=v_payer::text;
  end if;
  insert into public.trip_budget_create_receipts(user_id,trip_id,request_id,intent_hash,expense_id,budget_transaction_id,payer_approval_id,budget_conversion)
    values (v_uid,p_trip_id,p_request_id,v_intent_hash,v_expense,v_tx,v_approval,v_fx_normalized);
  return query select v_expense,v_tx,v_approval;
end;
$rpc$;
revoke all on function public.trip_create_third_party_budget_expense_v1(uuid,uuid,uuid,jsonb) from public, anon;
grant execute on function public.trip_create_third_party_budget_expense_v1(uuid,uuid,uuid,jsonb) to authenticated;
commit;
