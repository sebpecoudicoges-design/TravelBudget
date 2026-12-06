-- Test doubles only for the hosted RPCs called by the unchanged local F2/F7 SQL.
alter table trip_groups add column closed_at timestamptz, add column name text default 'Fixture Trip', add column user_id uuid default '00000000-0000-0000-0000-000000000001';
alter table trip_expenses add column label text, add column currency text, add column date date,
  add column budget_date_start date, add column budget_date_end date,
  add column category text, add column subcategory text;
alter table trip_expense_shares rename column amount to share_amount;
alter table transactions add column wallet_id uuid, add column period_id uuid, add column travel_id uuid,
  add column currency text, add column affects_budget boolean;
alter table trip_expense_budget_links add column created_at timestamptz;
create table wallets(id uuid primary key,user_id uuid,currency text,archived boolean,period_id uuid,travel_id uuid);
create table periods(id uuid primary key,user_id uuid,travel_id uuid,base_currency text,start_date date,end_date date);
create table trip_settlement_events(id uuid primary key,trip_id uuid references trip_groups);
create table trip_settlements(id uuid primary key,trip_id uuid references trip_groups);
create table inbox_items(id uuid primary key default gen_random_uuid(),user_id uuid,source text,source_message_id text unique,
  status text,raw_text text,media_count integer,media jsonb,target_type text,target_id uuid,
  deleted_at timestamptz,processed_at timestamptz,snoozed_until timestamptz);

create function trip_apply_expense_v2(p_trip_id uuid,p_payload jsonb)
returns table(expense_id uuid,transaction_id uuid) language plpgsql set search_path=public as $$
declare e uuid:=gen_random_uuid();
begin
  insert into trip_expenses(id,trip_id,user_id,paid_by_member_id,amount,label,currency,date,budget_date_start,budget_date_end,category,subcategory)
  values(e,p_trip_id,auth.uid(),(p_payload->>'paid_by_member_id')::uuid,
     (p_payload->>'amount')::numeric,p_payload->>'label',p_payload->>'currency',(p_payload->>'date')::date,
     (p_payload->>'budget_date_start')::date,(p_payload->>'budget_date_end')::date,p_payload->>'category',p_payload->>'subcategory');
  insert into trip_expense_shares select e,s.member_id,s.share_amount
  from jsonb_to_recordset(p_payload->'shares') as s(member_id uuid,share_amount numeric);
  return query select e,null::uuid;
end$$;

-- Fields used by the real apply_transaction_v2 migration, included verbatim
-- by load-wallet-rpc.mjs before the F2/F7 candidate is loaded.
alter table transactions alter column id set default gen_random_uuid(),
  alter column is_internal set default false,
  add column type text, add column label text,
  add column date_start date, add column date_end date,
  add column budget_date_start date, add column budget_date_end date,
  add column category text, add column subcategory text,
  add column out_of_budget boolean, add column night_covered boolean,
  add column fx_rate_snapshot numeric, add column fx_source_snapshot text,
  add column fx_snapshot_at timestamptz, add column fx_base_currency_snapshot text,
  add column fx_tx_currency_snapshot text, add column created_at timestamptz default now(),
  add unique(user_id,offline_dedupe_key);

create function trip_request_payer_approval(p_expense_id uuid) returns uuid language plpgsql set search_path=public as $$
declare i uuid;
begin
  insert into inbox_items(user_id,source,source_message_id,status,media,target_type,target_id)
  select m.auth_user_id,'trip_payer_approval','fixture-payer:'||e.id::text,'pending',
    jsonb_build_object('member_id',m.id),'trip_expense',e.id from trip_expenses e
  join trip_members m on m.id=e.paid_by_member_id where e.id=p_expense_id returning id into i;
  insert into inbox_items(user_id,source,source_message_id,status,media,target_type,target_id)
  values('00000000-0000-0000-0000-000000000003','trip_payer_approval',
    'fixture-third:'||p_expense_id::text,'pending','{}','trip_expense',p_expense_id);
  return i;
end$$;
