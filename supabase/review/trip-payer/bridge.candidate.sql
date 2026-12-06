-- Apply only in an isolated workspace, after decision.candidate.sql and the
-- unchanged F2/F7 atomic-third-party candidate. Existing RPCs are not replaced.
begin;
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
commit;
