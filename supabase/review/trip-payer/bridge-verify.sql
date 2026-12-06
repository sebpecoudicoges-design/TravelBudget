do $$
declare
  a uuid:='00000000-0000-0000-0000-000000000001';
  b uuid:='00000000-0000-0000-0000-000000000002';
  c uuid:='00000000-0000-0000-0000-000000000003';
  ma uuid:='20000000-0000-0000-0000-000000000001';
  mb uuid:='20000000-0000-0000-0000-000000000002';
  t uuid:='10000000-0000-0000-0000-000000000001';
  w uuid:=gen_random_uuid(); pe uuid:=gen_random_uuid(); tr uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid(); request uuid; answer uuid:=gen_random_uuid();
  payload jsonb; first_record record; retry record; legacy record;
begin
  perform set_config('fixture.user',a::text,true);
  insert into wallets values(w,a,'NZD',false,pe,tr);
  insert into periods values(pe,a,tr,'NZD','2026-12-01','2026-12-31');
  update trip_offline_pilot_private.settings set accepting_new=true;
  insert into trip_offline_pilot_private.accounts values(a);
  payload:=jsonb_build_object('date','2026-12-05','amount',60,'label','Bus','currency','AUD',
    'expected_period_id',pe,'expected_travel_id',tr,'paid_by_member_id',mb,'expected_payer_account_id',b,
    'budget_fx',jsonb_build_object('from','AUD','to','NZD','rate',0.9,'anchor_date','2026-12-05','source','budget-segment-fixed'),
    'shares',jsonb_build_array(jsonb_build_object('member_id',ma,'share_amount',30),jsonb_build_object('member_id',mb,'share_amount',30)));

  request:=trip_reserve_offline_budget_pilot_v1(device);
  select * into strict legacy from trip_create_third_party_budget_expense_v1(t,request,w,payload);
  if (select count(*) from inbox_items where target_id=legacy.expense_id and source='trip_payer_approval' and status='pending')<>2 then
    raise exception 'Legacy flow was changed';
  end if;
  request:=trip_reserve_offline_budget_pilot_v1(device);
  begin
    perform public.trip_create_payer_decision_expense_v2(t,request,w,payload);
    raise exception 'Pilot available while disabled';
  exception when insufficient_privilege then null; end;
  update trip_payer_review_private.bridge_config set accepting_new=true;
  insert into trip_payer_review_private.pilot_accounts values(a),(b);
  update trip_groups set name='Pilote Partage' where id=t;
  if public.trip_web_pilot_available_v2(t) then raise exception 'A third participant must keep the pilot off'; end if;
  delete from trip_participants where trip_id=t and auth_user_id=c;
  if not public.trip_web_pilot_available_v2(t) then raise exception 'Expected the dedicated two-account pilot'; end if;
  select * into strict first_record from public.trip_create_payer_decision_expense_v2(t,request,w,payload);
  select * into strict retry from public.trip_create_payer_decision_expense_v2(t,request,w,payload);
  if first_record is distinct from retry or first_record.payer_status<>'pending'
    or (select count(*) from inbox_items where target_id=first_record.expense_id and status='pending' and user_id=b
                                         and source='trip_payer_decision')<>1
    or exists(select 1 from inbox_items where target_id=first_record.expense_id and status='pending' and user_id<>b)
    or (select amount from transactions where id=first_record.budget_transaction_id)<>27
    or (select sum(share_amount) from trip_expense_shares where expense_id=first_record.expense_id)<>60 then
    raise exception 'Missing idempotent registration, isolated payer message or correct budget';
  end if;

  begin
    update trip_groups set closed_at=now() where id=t;
    raise exception 'An old client closed a trip with a pending payment';
  exception when check_violation then null; end;
  begin
    insert into trip_settlement_events values(gen_random_uuid(),t);
    raise exception 'An old client settled a pending payment';
  exception when check_violation then null; end;
  -- Standard inbox housekeeping remains available except while a V2
  -- decision is pending; older clients must not lose the request.
  begin
    update inbox_items set status='deleted' where id=first_record.payer_approval_id;
    raise exception 'Pending payer request lost from Inbox';
  exception when check_violation then null; end;
  update inbox_items set status='deleted' where target_id=legacy.expense_id and source='trip_payer_approval';
  -- A pre-v2 edit/delete leaves the pending expense and allocations untouched.
  begin
    update trip_expenses set label='stale edit' where id=first_record.expense_id;
    raise exception 'An old edit ignored the pending status';
  exception when check_violation then null; end;
  begin
    delete from transactions where id=first_record.budget_transaction_id;
    raise exception 'An old delete removed the provisional budget';
  exception when check_violation then null; end;
  -- Preserve the normal edit path on a legacy expense.
  update trip_expenses set label='legacy still editable' where id=legacy.expense_id;
  perform set_config('fixture.user',c::text,true);
  begin
    perform public.trip_decide_payer_request_v2(first_record.payer_approval_id,answer,false);
    raise exception 'Non-payer confirmed a decision';
  exception when insufficient_privilege then null; end;

  perform set_config('fixture.user',b::text,true);
  if trip_decide_payer_request_v2(first_record.payer_approval_id,answer,false)<>'declined'
     or trip_decide_payer_request_v2(first_record.payer_approval_id,answer,false)<>'declined' then
     raise exception 'Refusal replay failed';
  end if;
  perform set_config('fixture.user',a::text,true);
  select * into strict retry from public.trip_create_payer_decision_expense_v2(t,request,w,payload);
  if retry.payer_status<>'declined' or retry.budget_transaction_id is not null or
     exists(select 1 from trip_expenses where id=first_record.expense_id) or
     exists(select 1 from transactions where id=first_record.budget_transaction_id) or
     not exists(select 1 from transactions where id=legacy.budget_transaction_id) or
     not exists(select 1 from trip_payer_statuses_v2(t) s where s.expense_id=first_record.expense_id and s.payer_status='declined') then
    raise exception 'Refusal changed legacy scenario or recreated a refused expense';
  end if;
end$$;

-- New synthetic request: the author is already budgeted, the payer chooses
-- an active Wallet in the expense currency, including on retry.
do $$
declare
  a uuid:='00000000-0000-0000-0000-000000000001';
  b uuid:='00000000-0000-0000-0000-000000000002';
  ma uuid:='20000000-0000-0000-0000-000000000001';
  mb uuid:='20000000-0000-0000-0000-000000000002';
  t uuid:='10000000-0000-0000-0000-000000000001';
  w uuid; pe uuid; tr uuid; bw uuid:=gen_random_uuid(); bad uuid:=gen_random_uuid();
  request uuid; answer uuid:=gen_random_uuid(); receipt record; payload jsonb;
begin
  perform set_config('fixture.user',a::text,true);
  select id,period_id,travel_id into strict w,pe,tr from wallets where user_id=a;
  insert into wallets values(bw,b,'AUD',false,gen_random_uuid(),gen_random_uuid()),
    (bad,b,'AUD',true,gen_random_uuid(),gen_random_uuid());
  request:=trip_reserve_offline_budget_pilot_v1(gen_random_uuid());
  payload:=jsonb_build_object('date','2026-12-05','amount',60,'label','Test cash','currency','AUD',
    'expected_period_id',pe,'expected_travel_id',tr,'paid_by_member_id',mb,'expected_payer_account_id',b,
    'budget_fx',jsonb_build_object('from','AUD','to','NZD','rate',0.9,'anchor_date','2026-12-05','source','budget-segment-fixed'),
    'shares',jsonb_build_array(jsonb_build_object('member_id',ma,'share_amount',30),jsonb_build_object('member_id',mb,'share_amount',30)));
  select * into strict receipt from trip_create_payer_decision_expense_v2(t,request,w,payload);
  perform set_config('fixture.user',b::text,true);
  begin
    perform trip_decide_payer_request_v2(receipt.payer_approval_id,answer,true,bad);
    raise exception 'Archived Wallet accepted';
  exception when invalid_parameter_value then null; end;
  if exists(select 1 from transactions where user_id=b) or
     not exists(select 1 from trip_payer_statuses_v2(t) where expense_id=receipt.expense_id and payer_status='pending') then
    raise exception 'Invalid choice partially posted a payment';
  end if;
  if trip_decide_payer_request_v2(receipt.payer_approval_id,answer,true,bw)<>'confirmed'
     or trip_decide_payer_request_v2(receipt.payer_approval_id,answer,true,bw)<>'confirmed' then
    raise exception 'Payment did not confirm and replay';
  end if;
  if (select count(*) from transactions where user_id=b)<>2
     or not exists(select 1 from transactions x where x.user_id=b and x.wallet_id=bw and x.amount=60 and x.pay_now and not x.is_internal and not x.affects_budget and x.trip_expense_id=receipt.expense_id)
     or not exists(select 1 from transactions x join trip_expense_budget_links l on l.transaction_id=x.id where x.user_id=b and x.wallet_id=bw
       and x.amount=30 and not x.pay_now and x.is_internal and x.affects_budget and l.expense_id=receipt.expense_id and l.member_id=mb)
     or not exists(select 1 from transactions where id=receipt.budget_transaction_id and user_id=a and amount=27 and not pay_now) then
    raise exception 'Expected one 60 AUD payment, one 30 AUD share, and the original 27 NZD author share';
  end if;
  insert into trip_settlement_events values(gen_random_uuid(),t);
  update trip_groups set closed_at=now() where id=t;
end$$;
