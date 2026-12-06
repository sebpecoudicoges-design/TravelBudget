-- Restricted web-only Partage pilot. New accounting and decisions remain disabled until enrollments are explicitly configured.
begin;
-- Candidate only: do not apply in a hosted environment before the rollout review.
-- Extends creation without changing the existing RPC or retargeting old drafts.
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
-- LOCAL CANDIDATE: this is intentionally not in migrations and is not exposed
-- to the browser. Registration must be wired inside the v2 creation transaction.
create schema trip_payer_review_private;
revoke all on schema trip_payer_review_private from public, anon, authenticated;

create table trip_payer_review_private.decisions (
  expense_id uuid primary key,
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','confirmed','declined')),
  decision_id uuid,
  budget_receipt jsonb not null,
  changed_at timestamptz not null default now(),
  check (payer_id <> author_id),
  check ((status='pending') = (decision_id is null))
);
alter table trip_payer_review_private.decisions enable row level security;

create function trip_payer_review_private.register_pending(p_expense_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_expense public.trip_expenses%rowtype;
  v_payer uuid;
  v_receipt jsonb;
begin
  select e.* into strict v_expense from public.trip_expenses e
    where e.id=p_expense_id and e.kind='expense' and e.user_id=auth.uid()
    for update;
  if v_expense.transaction_id is not null then
    raise exception 'Pending expense already links a cash transaction';
  end if;
  select m.auth_user_id into strict v_payer from public.trip_members m
    where m.id=v_expense.paid_by_member_id and m.trip_id=v_expense.trip_id;
  if v_payer is null or v_payer=v_expense.user_id then
    raise exception 'Expense does not need the external payer’s approval';
  end if;
  if not exists (select 1 from public.trip_participants p where p.trip_id=v_expense.trip_id
                  and p.auth_user_id=v_payer and p.role in ('owner','member'))
     or not exists (select 1 from public.trip_participants p where p.trip_id=v_expense.trip_id
                  and p.auth_user_id=v_expense.user_id and p.role in ('owner','member')) then
    raise exception using errcode='42501', message='Trip membership required';
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(l.id,l.transaction_id,l.member_id,l.user_id,l.trip_id,to_jsonb(t)) order by l.id),'[]'::jsonb)
  into v_receipt from public.trip_expense_budget_links l
    join public.transactions t on t.id=l.transaction_id where l.expense_id=p_expense_id;
  insert into trip_payer_review_private.decisions(expense_id,trip_id,payer_id,author_id,budget_receipt)
  values (p_expense_id,v_expense.trip_id,v_payer,v_expense.user_id,v_receipt);
end;
$$;

create function trip_payer_review_private.decide(p_expense_id uuid, p_request_id uuid, p_accept boolean)
returns text language plpgsql set search_path='' as $$
declare
  v_decision trip_payer_review_private.decisions%rowtype;
  v_expense public.trip_expenses%rowtype;
  v_receipt jsonb;
  v_next text := case when p_accept then 'confirmed' else 'declined' end;
begin
  if auth.uid() is null or p_request_id is null or p_accept is null then
    raise exception using errcode='42501', message='Payer decision unavailable';
  end if;
  select d.* into v_decision from trip_payer_review_private.decisions d
    where d.expense_id=p_expense_id and d.payer_id=auth.uid() for update;
  if not found or not exists (
    select 1 from public.trip_participants p where p.trip_id=v_decision.trip_id
      and p.auth_user_id=auth.uid() and p.role in ('owner','member')
  ) then raise exception using errcode='42501', message='Payer decision unavailable'; end if;
  if v_decision.status <> 'pending' then
    if v_decision.decision_id=p_request_id and v_decision.status=v_next then return v_next; end if;
    raise exception using errcode='23514', message='Payer decision already final';
  end if;
  select e.* into strict v_expense from public.trip_expenses e where e.id=p_expense_id
    and e.trip_id=v_decision.trip_id and e.user_id=v_decision.author_id for update;
  if not exists (select 1 from public.trip_members m where m.id=v_expense.paid_by_member_id
    and m.trip_id=v_expense.trip_id and m.auth_user_id=v_decision.payer_id) then
    raise exception 'Payer no longer matches decision';
  end if;

  -- Serialize against retargeting already-linked accounting rows. The expense
  -- lock above also conflicts with the foreign-key lock of a new link.
  perform l.id from public.trip_expense_budget_links l where l.expense_id=p_expense_id order by l.id for update;
  perform t.id from public.transactions t
    join public.trip_expense_budget_links l on l.transaction_id=t.id
    where l.expense_id=p_expense_id order by t.id for update of t;
  select coalesce(jsonb_agg(jsonb_build_array(l.id,l.transaction_id,l.member_id,l.user_id,l.trip_id,to_jsonb(t)) order by l.id),'[]'::jsonb)
  into v_receipt from public.trip_expense_budget_links l
    join public.transactions t on t.id=l.transaction_id where l.expense_id=p_expense_id;
  if v_receipt is distinct from v_decision.budget_receipt then
    raise exception 'Expense budget allocations changed: renew the request';
  end if;

  if not p_accept then
    -- A provisional budget line is not a cash payment. Refuse to mutate
    -- an unfamiliar link rather than detach or delete a real bank movement.
    if v_expense.transaction_id is not null or exists (
      select 1 from public.trip_expense_budget_links l
      left join public.transactions t on t.id=l.transaction_id
      left join public.trip_members m on m.id=l.member_id and m.trip_id=l.trip_id
      where l.expense_id=p_expense_id and
        (l.trip_id is distinct from v_decision.trip_id or t.id is null or t.user_id is distinct from l.user_id
        or m.auth_user_id is distinct from l.user_id
        or t.pay_now is distinct from false or t.is_internal is distinct from true
        or t.detached_trip_payment is distinct from false or
        t.offline_dedupe_key is distinct from ('trip-budget-share:'||p_expense_id::text||':'||l.member_id::text)
        or (t.trip_expense_id is not null and t.trip_expense_id<>p_expense_id)
        or (t.trip_share_link_id is not null and t.trip_share_link_id<>l.id))
    ) or exists (
      select 1 from public.transactions t where t.trip_expense_id=p_expense_id
        and not exists(select 1 from public.trip_expense_budget_links l
          where l.expense_id=p_expense_id and l.transaction_id=t.id)
    ) then raise exception 'Unrecognized financial link: no effect was changed'; end if;

    -- Mark in the same transaction so the versioned lifecycle guards can
    -- distinguish this exact reversal from ordinary edits. Any later error
    -- rolls back this status together with the financial writes.
    update trip_payer_review_private.decisions d set status=v_next,decision_id=p_request_id,
      changed_at=now() where d.expense_id=p_expense_id;
    delete from public.transactions t using public.trip_expense_budget_links l
      where l.expense_id=p_expense_id and l.trip_id=v_decision.trip_id
        and t.id=l.transaction_id and t.user_id=l.user_id;
    -- FK cascades remove shares/budget links. The separate decision is the
    -- tombstone and remains readable only through a future scoped endpoint.
    delete from public.trip_expenses e where e.id=p_expense_id and e.trip_id=v_decision.trip_id;
  end if;
  update trip_payer_review_private.decisions d set status=v_next, decision_id=p_request_id,
    changed_at=now() where d.expense_id=p_expense_id;
  return v_next;
end;
$$;
revoke all on all functions in schema trip_payer_review_private from public, anon, authenticated;
-- Apply only in an isolated workspace, after decision.candidate.sql and the
-- unchanged F2/F7 atomic-third-party candidate. Existing RPCs are not replaced.
alter table trip_payer_review_private.decisions
  add column inbox_id uuid unique,
  add column creation_request_id uuid,
  add column payer_wallet_id uuid,
  add unique (author_id,trip_id,creation_request_id);
create table trip_payer_review_private.bridge_config (
  singleton boolean primary key check(singleton),
  accepting_new boolean not null default false
);
insert into trip_payer_review_private.bridge_config(singleton) values(true);
-- Only approved pairs in a deliberately named two-person test Trip.
-- The account list is configured operationally, never in the frontend.
create table trip_payer_review_private.pilot_accounts(
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on table trip_payer_review_private.pilot_accounts from public,anon,authenticated;
create function trip_payer_review_private.eligible_trip(p_trip_id uuid,p_uid uuid,p_other uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(
    exists(select 1 from trip_payer_review_private.bridge_config c where c.singleton and c.accepting_new)
    and exists(select 1 from public.trip_groups g where g.id=p_trip_id and lower(btrim(g.name))='pilote partage' and g.closed_at is null
      and exists(select 1 from public.trip_participants o join trip_payer_review_private.pilot_accounts a on a.user_id=o.auth_user_id where o.trip_id=g.id and o.role='owner' and g.user_id=o.auth_user_id))
    and (select count(*) from public.trip_participants p where p.trip_id=p_trip_id)=2
    and (select count(*) from public.trip_participants p
      join trip_payer_review_private.pilot_accounts a on a.user_id=p.auth_user_id
      where p.trip_id=p_trip_id and p.role in ('owner','member'))=2
    and exists(select 1 from public.trip_participants p where p.trip_id=p_trip_id and p.auth_user_id=p_uid)
    and (p_other is null or (p_other<>p_uid and exists(select 1 from public.trip_participants p
      where p.trip_id=p_trip_id and p.auth_user_id=p_other))), false)
$$;
create function public.trip_web_pilot_available_v2(p_trip_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select trip_payer_review_private.eligible_trip(p_trip_id,auth.uid())
$$;
revoke all on function public.trip_web_pilot_available_v2(uuid) from public,anon,authenticated;
grant execute on function public.trip_web_pilot_available_v2(uuid) to authenticated;


-- Keep historical rows unchanged. Only new, versioned rows are protected
-- from the old edit/delete/link actions while the payer is deciding.
create function trip_payer_review_private.assert_mutable(p_expense uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if exists(select 1 from trip_payer_review_private.decisions d
    where d.expense_id=p_expense and d.status='pending') then
    raise exception using errcode='23514',message='Expense is awaiting the payer';
  end if;
end;
$$;

create function trip_payer_review_private.protect_pending_children()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op <> 'INSERT' then perform trip_payer_review_private.assert_mutable(old.expense_id); end if;
  if tg_op <> 'DELETE' then perform trip_payer_review_private.assert_mutable(new.expense_id); end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create function trip_payer_review_private.protect_pending_expense()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform trip_payer_review_private.assert_mutable(old.id);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create function trip_payer_review_private.protect_pending_budget_transaction()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.trip_expense_budget_links l
    join trip_payer_review_private.decisions d on d.expense_id=l.expense_id
    where l.transaction_id=old.id and d.status='pending') then
    raise exception using errcode='23514',message='Budget share is awaiting the payer';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger trip_payer_v2_guard_expense before update or delete on public.trip_expenses
for each row execute function trip_payer_review_private.protect_pending_expense();
create trigger trip_payer_v2_guard_shares before insert or update or delete on public.trip_expense_shares
for each row execute function trip_payer_review_private.protect_pending_children();
create trigger trip_payer_v2_guard_budget_links before insert or update or delete on public.trip_expense_budget_links
for each row execute function trip_payer_review_private.protect_pending_children();
create trigger trip_payer_v2_guard_budget_transaction before update or delete on public.transactions
for each row execute function trip_payer_review_private.protect_pending_budget_transaction();
revoke all on all functions in schema trip_payer_review_private from public,anon,authenticated;

-- Older clients do not know which balances are provisional. Keep a pending
-- decision resolvable and prevent settlement of a provisional balance.
create function trip_payer_review_private.assert_trip_resolved(p_trip_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from trip_payer_review_private.decisions d where d.trip_id=p_trip_id and d.status='pending') then
    raise exception using errcode='23514',message='Confirm or decline pending shared payments first';
  end if;
end;
$$;
create function trip_payer_review_private.guard_closure()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    perform trip_payer_review_private.assert_trip_resolved(old.id);
    return old;
  end if;
  if old.closed_at is null and new.closed_at is not null then
    perform trip_payer_review_private.assert_trip_resolved(old.id);
  end if;
  return new;
end;
$$;
create function trip_payer_review_private.guard_new_settlement()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Serializes with the shared group lock in the new expense creator.
  perform 1 from public.trip_groups g where g.id=new.trip_id for update;
  perform trip_payer_review_private.assert_trip_resolved(new.trip_id);
  return new;
end;
$$;
create trigger trip_payer_v2_guard_closure before update of closed_at or delete on public.trip_groups
for each row execute function trip_payer_review_private.guard_closure();
create trigger trip_payer_v2_guard_settlement_events before insert on public.trip_settlement_events
for each row execute function trip_payer_review_private.guard_new_settlement();
create trigger trip_payer_v2_guard_settlements before insert on public.trip_settlements
for each row execute function trip_payer_review_private.guard_new_settlement();
revoke all on function trip_payer_review_private.assert_trip_resolved(uuid),
  trip_payer_review_private.guard_closure(),trip_payer_review_private.guard_new_settlement()
  from public,anon,authenticated;

-- Older releases list unknown inbox entries with generic archive/cleanup
-- actions. Keep the decision reachable until the payer resolves it.
create function trip_payer_review_private.protect_pending_inbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.source='trip_payer_decision' and exists(
    select 1 from trip_payer_review_private.decisions d
    where d.inbox_id=old.id and d.status='pending'
  ) then
    raise exception using errcode='23514',message='Open the latest app to resolve this shared expense';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger trip_payer_v2_guard_inbox before update or delete on public.inbox_items
for each row execute function trip_payer_review_private.protect_pending_inbox();
revoke all on function trip_payer_review_private.protect_pending_inbox() from public,anon,authenticated;

create function public.trip_create_payer_decision_expense_v2(
  p_trip_id uuid, p_request_id uuid, p_wallet_id uuid, p_payload jsonb
) returns table(expense_id uuid, budget_transaction_id uuid, payer_approval_id uuid, payer_status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid:=auth.uid();
  v_created record;
  v_state trip_payer_review_private.decisions%rowtype;
  v_inbox uuid;
  v_details jsonb;
begin
  if v_uid is null or p_trip_id is null or p_request_id is null
     or nullif(p_payload->>'expected_payer_account_id','') is null
     or not exists(select 1 from public.trip_participants p
       where p.trip_id=p_trip_id and p.auth_user_id=v_uid and p.role in ('owner','member')) then
    raise exception using errcode='42501',message='Payer confirmation not available';
  end if;
  -- Same key as F2/F7, so retry and cross-version requests serialize.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text||':'||p_trip_id::text||':'||p_request_id::text,0));
  select d.* into v_state from trip_payer_review_private.decisions d
    where d.author_id=v_uid and d.trip_id=p_trip_id and d.creation_request_id=p_request_id;
  if found then
    if v_state.status='declined' then
      -- A terminal refusal has no live transaction: never run creation again.
      return query select v_state.expense_id,null::uuid,v_state.inbox_id,v_state.status;
      return;
    end if;
    select * into strict v_created from public.trip_create_third_party_budget_expense_v1(
      p_trip_id,p_request_id,p_wallet_id,p_payload);
    return query select v_created.expense_id,v_created.budget_transaction_id,v_state.inbox_id,v_state.status;
    return;
  end if;
  if not trip_payer_review_private.eligible_trip(p_trip_id,v_uid,(p_payload->>'expected_payer_account_id')::uuid)
     or exists(select 1 from public.trip_budget_create_receipts r where r.user_id=v_uid
                   and r.trip_id=p_trip_id and r.request_id=p_request_id) then
    raise exception using errcode='42501',message='Payer confirmation pilot unavailable for this request';
  end if;
  select * into strict v_created from public.trip_create_third_party_budget_expense_v1(
    p_trip_id,p_request_id,p_wallet_id,p_payload);
  perform trip_payer_review_private.register_pending(v_created.expense_id);
  select d.* into strict v_state from trip_payer_review_private.decisions d
  where d.expense_id=v_created.expense_id;

  -- The legacy creator can fan out Budget invitations. For this newly created
  -- expense only, hide those rows before commit; they are not payment decisions.
  update public.inbox_items i set status='deleted',deleted_at=now()
    where i.source='trip_payer_approval' and i.target_type='trip_expense'
      and i.target_id=v_created.expense_id;
  select jsonb_build_object('expense_label',e.label,'trip_name',g.name,'amount',e.amount,'currency',e.currency)
    into strict v_details from public.trip_expenses e join public.trip_groups g on g.id=e.trip_id
    where e.id=v_created.expense_id;
  insert into public.inbox_items(user_id,source,source_message_id,status,raw_text,media_count,media,target_type,target_id)
  values(v_state.payer_id,'trip_payer_decision','trip-payer-decision:'||v_created.expense_id::text,
    'pending','Shared expense to confirm',0,jsonb_build_object('kind','trip_payer_decision',
       'trip_id',p_trip_id,'expense_id',v_created.expense_id)||v_details,'trip_expense',v_created.expense_id)
  returning id into v_inbox;
  update trip_payer_review_private.decisions d set inbox_id=v_inbox,creation_request_id=p_request_id
  where d.expense_id=v_created.expense_id;
  return query select v_created.expense_id,v_created.budget_transaction_id,v_inbox,'pending'::text;
end;
$$;

-- Called only after the authoritative payer decision has been locked and
-- validated. Both writes and their links roll back with the inbox receipt.
create function trip_payer_review_private.post_confirmed_payment(p_expense_id uuid,p_wallet_id uuid)
returns void language plpgsql set search_path='' as $$
declare
  uid uuid:=auth.uid();
  e public.trip_expenses%rowtype;
  w public.wallets%rowtype;
  share numeric;
  start_on date;
  finish_on date;
  payment_id uuid;
  budget_id uuid;
begin
  select * into strict e from public.trip_expenses where id=p_expense_id for update;
  if e.kind<>'expense' or e.transaction_id is not null or e.amount<=0
     or not exists(select 1 from public.trip_members m where m.id=e.paid_by_member_id
                   and m.trip_id=e.trip_id and m.auth_user_id=uid)
     or exists(select 1 from public.trip_expense_budget_links l where l.expense_id=e.id
                 and (l.member_id=e.paid_by_member_id or l.user_id=uid)) then
    raise exception using errcode='23514',message='Payment cannot be safely posted';
  end if;
  perform 1 from public.trip_groups g where g.id=e.trip_id and g.closed_at is null for share;
  if not found then raise exception using errcode='23514',message='The trip is closed'; end if;
  select * into w from public.wallets a where a.id=p_wallet_id and a.user_id=uid
    and upper(btrim(a.currency))=upper(btrim(e.currency)) and not coalesce(a.archived,false)
    and a.period_id is not null for share;
  if not found then raise exception using errcode='22023',message='Choose an active Wallet in the payment currency'; end if;
  select coalesce(sum(s.share_amount),0) into share from public.trip_expense_shares s
    where s.expense_id=e.id and s.member_id=e.paid_by_member_id;
  if share<0 or share>e.amount then raise exception using errcode='23514',message='Invalid payer share'; end if;
  start_on:=coalesce(e.budget_date_start,e.date);
  finish_on:=coalesce(e.budget_date_end,start_on);

  payment_id:=public.apply_transaction_v2(p_wallet_id=>w.id,p_type=>'expense',
    p_label=>'[Trip] Avance - '||e.label,p_amount=>e.amount,p_currency=>e.currency,
    p_date_start=>e.date,p_date_end=>e.date,p_budget_date_start=>start_on,p_budget_date_end=>finish_on,
    p_category=>coalesce(nullif(e.category,''),'Autre'),p_subcategory=>nullif(e.subcategory,''),
    p_pay_now=>true,p_out_of_budget=>true,p_affects_budget=>false,p_offline_dedupe_key=>null);
  update public.transactions t set trip_expense_id=e.id
    where t.id=payment_id and t.user_id=uid and t.wallet_id=w.id
      and t.amount=e.amount and t.currency=e.currency and t.pay_now
      and not t.affects_budget and not t.is_internal;
  if not found then raise exception 'Payment receipt missing'; end if;
  update public.trip_expenses set transaction_id=payment_id where id=e.id;

  if share>0 then
    budget_id:=public.apply_transaction_v2(p_wallet_id=>w.id,p_type=>'expense',
      p_label=>'[Trip] '||e.label,p_amount=>share,p_currency=>e.currency,
      p_date_start=>e.date,p_date_end=>e.date,p_budget_date_start=>start_on,p_budget_date_end=>finish_on,
      p_category=>coalesce(nullif(e.category,''),'Autre'),p_subcategory=>nullif(e.subcategory,''),
      p_pay_now=>false,p_out_of_budget=>false,p_affects_budget=>true,p_offline_dedupe_key=>null);
    update public.transactions t set is_internal=true
      where t.id=budget_id and t.user_id=uid and t.wallet_id=w.id
        and t.amount=share and t.currency=e.currency and not t.pay_now and t.affects_budget;
    if not found then raise exception 'Payer budget receipt missing'; end if;
    insert into public.trip_expense_budget_links(id,user_id,trip_id,expense_id,member_id,transaction_id,created_at)
      values(gen_random_uuid(),uid,e.trip_id,e.id,e.paid_by_member_id,budget_id,now());
  end if;
end;
$$;
revoke all on function trip_payer_review_private.post_confirmed_payment(uuid,uuid) from public,anon,authenticated;

create function public.trip_decide_payer_request_v2(p_inbox_id uuid,p_request_id uuid,p_accept boolean,p_wallet_id uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  d trip_payer_review_private.decisions%rowtype;
  v_status text;
begin
  if p_accept is null or p_accept is distinct from (p_wallet_id is not null) then
    raise exception using errcode='22023',message='A Wallet is required only to confirm payment';
  end if;
  select r.* into d from trip_payer_review_private.decisions r
    where r.inbox_id=p_inbox_id and r.payer_id=auth.uid() for update;
  if not found then raise exception using errcode='42501',message='Payer decision unavailable'; end if;
  if d.status<>'pending' and d.payer_wallet_id is distinct from p_wallet_id then
    raise exception using errcode='23514',message='Payer decision already used a different Wallet';
  end if;
  v_status := trip_payer_review_private.decide(d.expense_id,p_request_id,p_accept);
  if d.status='pending' and p_accept then
    perform trip_payer_review_private.post_confirmed_payment(d.expense_id,p_wallet_id);
    update trip_payer_review_private.decisions set payer_wallet_id=p_wallet_id where expense_id=d.expense_id;
  end if;
  update public.inbox_items i set status='processed',processed_at=coalesce(i.processed_at,now()),
    snoozed_until=null, media=i.media||jsonb_build_object('payer_status',v_status)
  where i.id=p_inbox_id and i.user_id=auth.uid() and i.source='trip_payer_decision'
    and i.target_type='trip_expense' and i.target_id=d.expense_id;
  if not found then raise exception 'Payer notification no longer present'; end if;
  return v_status;
end;
$$;

create function public.trip_payer_statuses_v2(p_trip_id uuid)
returns table(expense_id uuid,payer_status text,changed_at timestamptz)
language sql stable security definer set search_path='' as $$
  select d.expense_id,d.status,d.changed_at
  from trip_payer_review_private.decisions d
  where d.trip_id=p_trip_id and exists(select 1 from public.trip_participants p
    where p.trip_id=p_trip_id and p.auth_user_id=auth.uid())
  order by d.changed_at desc;
$$;
revoke all on function public.trip_create_payer_decision_expense_v2(uuid,uuid,uuid,jsonb),
  public.trip_decide_payer_request_v2(uuid,uuid,boolean,uuid),public.trip_payer_statuses_v2(uuid) from public,anon;
grant execute on function public.trip_create_payer_decision_expense_v2(uuid,uuid,uuid,jsonb),
  public.trip_decide_payer_request_v2(uuid,uuid,boolean,uuid),public.trip_payer_statuses_v2(uuid) to authenticated;
revoke execute on function public.trip_create_third_party_budget_expense_v1(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
-- Local review only, after trip-payer/decision.candidate.sql. No ledger writes.
create schema trip_dispute_private;
revoke all on schema trip_dispute_private from public,anon,authenticated;
create table trip_dispute_private.settings (
  singleton boolean primary key check(singleton),
  accepting_new boolean not null default false
);
insert into trip_dispute_private.settings(singleton) values(true);

create table trip_dispute_private.cases (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  expense_id uuid not null,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  status text not null default 'open' check(status in ('open','correction_needed','corrected','disagreed','withdrawn')),
  reason text not null check(length(reason) between 1 and 500),
  share_amount numeric not null check(share_amount>0),
  currency text not null,
  expense_label text not null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(claimant_id,request_id),
  check(claimant_id<>payer_id)
);
create table trip_dispute_private.case_events (
  case_id uuid not null references trip_dispute_private.cases(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  action text not null check(action in ('agree','complete','disagree','withdraw')),
  result text not null check(result in ('correction_needed','corrected','disagreed','withdrawn')),
  created_at timestamptz not null default now(),
  primary key(case_id,request_id)
);
alter table trip_dispute_private.case_events enable row level security;
create unique index trip_open_dispute_per_claimant on trip_dispute_private.cases(expense_id,claimant_id)
where status in ('open','correction_needed');
alter table trip_dispute_private.cases enable row level security;

create function public.trip_open_share_dispute_v1(p_expense_id uuid,p_request_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid:=auth.uid();
  v_exp public.trip_expenses%rowtype;
  v_case trip_dispute_private.cases%rowtype;
  v_payer uuid;
  v_share numeric;
  v_reason text:=btrim(p_reason);
  v_id uuid;
begin
  if v_uid is null or p_expense_id is null or p_request_id is null
     or v_reason is null or length(v_reason) not between 1 and 500 then
    raise exception using errcode='22023',message='A reason of 1 to 500 characters is required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('trip-dispute:'||v_uid::text||':'||p_request_id::text,0));
  select d.* into v_case from trip_dispute_private.cases d
   where d.claimant_id=v_uid and d.request_id=p_request_id;
  if found then
    if v_case.expense_id<>p_expense_id or v_case.reason<>v_reason
      or not exists(select 1 from public.trip_participants p where p.trip_id=v_case.trip_id
        and p.auth_user_id=v_uid and p.role in ('owner','member')) then
      raise exception using errcode='42501',message='Dispute request unavailable';
    end if;
    return v_case.id;
  end if;
  if not exists(select 1 from trip_dispute_private.settings s where s.singleton and s.accepting_new) then
    raise exception using errcode='42501',message='Disputes are not enabled';
  end if;
  select e.* into v_exp from public.trip_expenses e
    join public.trip_groups g on g.id=e.trip_id and g.closed_at is null
    where e.id=p_expense_id and e.kind='expense' and exists (
      select 1 from public.trip_participants p where p.trip_id=e.trip_id
        and p.auth_user_id=v_uid and p.role in ('owner','member')
    ) for share of e,g;
  if not found or exists(select 1 from trip_payer_review_private.decisions d
    where d.expense_id=p_expense_id and d.status<>'confirmed') then
    raise exception using errcode='42501',message='Only a confirmed expense in an open trip can be disputed';
  end if;
  select m.auth_user_id into v_payer from public.trip_members m
    where m.id=v_exp.paid_by_member_id and m.trip_id=v_exp.trip_id;
  select s.share_amount into v_share from public.trip_expense_shares s
    join public.trip_members m on m.id=s.member_id and m.trip_id=s.trip_id
    where s.expense_id=p_expense_id and s.trip_id=v_exp.trip_id and m.auth_user_id=v_uid;
  if v_payer is null or v_payer=v_uid or coalesce(v_share,0)<=0
    or not trip_payer_review_private.eligible_trip(v_exp.trip_id,v_uid,v_payer) or not exists (
     select 1 from public.trip_participants p where p.trip_id=v_exp.trip_id
       and p.auth_user_id=v_payer and p.role in ('owner','member')
  ) then raise exception using errcode='42501',message='Only someone with a share can dispute it with the payer'; end if;
  insert into trip_dispute_private.cases(trip_id,expense_id,claimant_id,payer_id,request_id,reason,share_amount,currency,expense_label)
    values(v_exp.trip_id,v_exp.id,v_uid,v_payer,p_request_id,v_reason,v_share,v_exp.currency,v_exp.label)
    on conflict (expense_id,claimant_id) where status in ('open','correction_needed') do nothing
    returning id into v_id;
  if v_id is null then
    raise exception using errcode='23514',message='An active dispute already exists';
  end if;
  return v_id;
end;
$$;

create function public.trip_reply_share_dispute_v1(p_case_id uuid,p_response_id uuid,p_action text)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid:=auth.uid();
  v_case trip_dispute_private.cases%rowtype;
  v_next text;
  v_prior trip_dispute_private.case_events%rowtype;
begin
  if v_uid is null or p_response_id is null or p_action is null then
    raise exception using errcode='42501',message='Dispute unavailable';
  end if;
  select d.* into v_case from trip_dispute_private.cases d
    where d.id=p_case_id and v_uid in(d.claimant_id,d.payer_id)
      and exists(select 1 from public.trip_participants p where p.trip_id=d.trip_id
         and p.auth_user_id=v_uid and p.role in ('owner','member'))
    for update;
  if not found then raise exception using errcode='42501',message='Dispute unavailable'; end if;
  select h.* into v_prior from trip_dispute_private.case_events h
    where h.case_id=v_case.id and h.request_id=p_response_id;
  if found then
    if v_prior.actor_id=v_uid and v_prior.action=p_action then return v_prior.result; end if;
    raise exception using errcode='42501',message='Response request unavailable';
  end if;
  v_next:=case
    when v_uid=v_case.claimant_id and p_action='withdraw' and v_case.status='open' then 'withdrawn'
    when v_uid=v_case.payer_id and p_action='agree' and v_case.status='open' then 'correction_needed'
    when v_uid=v_case.payer_id and p_action='complete' and v_case.status='correction_needed' then 'corrected'
    when v_uid=v_case.payer_id and p_action='disagree'
      and v_case.status in ('open','correction_needed') then 'disagreed'
    else null end;
  if v_next is null then raise exception using errcode='23514',message='Action not permitted in this dispute state'; end if;
  insert into trip_dispute_private.case_events(case_id,request_id,actor_id,action,result)
  values(v_case.id,p_response_id,v_uid,p_action,v_next);
  update trip_dispute_private.cases d set status=v_next,responded_at=now()
   where d.id=v_case.id;
  return v_next;
end;
$$;

create function public.trip_share_disputes_v1(p_trip_id uuid,p_expense_id uuid default null)
returns table(id uuid,expense_id uuid,status text,reason text,share_amount numeric,
  currency text,expense_label text,side text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select d.id,d.expense_id,d.status,d.reason,d.share_amount,d.currency,d.expense_label,
    case when d.claimant_id=auth.uid() then 'claimant' else 'payer' end,d.created_at
  from trip_dispute_private.cases d where d.trip_id=p_trip_id
    and (p_expense_id is null or d.expense_id=p_expense_id)
    and auth.uid() in (d.claimant_id,d.payer_id)
    and exists(select 1 from public.trip_participants p
      where p.trip_id=d.trip_id and p.auth_user_id=auth.uid())
  order by d.created_at desc,d.id desc limit 200;
$$;
revoke all on function public.trip_open_share_dispute_v1(uuid,uuid,text),
  public.trip_reply_share_dispute_v1(uuid,uuid,text),public.trip_share_disputes_v1(uuid,uuid) from public,anon;
grant execute on function public.trip_open_share_dispute_v1(uuid,uuid,text),
  public.trip_reply_share_dispute_v1(uuid,uuid,text),public.trip_share_disputes_v1(uuid,uuid) to authenticated;
commit;
