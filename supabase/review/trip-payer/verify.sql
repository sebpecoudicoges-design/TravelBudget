\set ON_ERROR_STOP 1
\ir fixture.sql
\ir decision.candidate.sql
do $$
declare
  owner_id uuid := '00000000-0000-0000-0000-000000000001';
  payer uuid := '00000000-0000-0000-0000-000000000002';
  third_user uuid := '00000000-0000-0000-0000-000000000003';
  trip uuid := '10000000-0000-0000-0000-000000000001';
  owner_member uuid := '20000000-0000-0000-0000-000000000001';
  payer_member uuid := '20000000-0000-0000-0000-000000000002';
  e uuid; tx_owner uuid; tx_payer uuid; unrelated uuid := gen_random_uuid();
  request uuid; mode text; result text;
begin
  insert into transactions(id,user_id,pay_now,is_internal,amount)
  values(unrelated,owner_id,true,false,9);
  foreach mode in array array['decline','accept','cash_guard','updated_budget'] loop
    e:=gen_random_uuid(); tx_owner:=gen_random_uuid(); tx_payer:=gen_random_uuid(); request:=gen_random_uuid();
    perform set_config('fixture.user',owner_id::text,true);
    insert into trip_expenses(id,trip_id,user_id,paid_by_member_id,amount) values(e,trip,owner_id,payer_member,60);
    insert into trip_expense_shares values(e,owner_member,30),(e,payer_member,30);
    insert into transactions(id,user_id,pay_now,is_internal,offline_dedupe_key,trip_expense_id,amount)
    values (tx_owner,owner_id,false,true,'trip-budget-share:'||e::text||':'||owner_member::text,e,27),
           (tx_payer,payer,mode='cash_guard',true,'trip-budget-share:'||e::text||':'||payer_member::text,e,30);
    insert into trip_expense_budget_links
    values (gen_random_uuid(),e,trip,owner_id,owner_member,tx_owner),(gen_random_uuid(),e,trip,payer,payer_member,tx_payer);
    perform trip_payer_review_private.register_pending(e);
    if (select sum(amount) from transactions where id in (tx_owner,tx_payer)) <> 57
       or (select sum(amount) from trip_expense_shares where expense_id=e) <> 60 then
      raise exception 'Provisional effects missing';
    end if;
    perform set_config('fixture.user',third_user::text,true);
    begin
      perform trip_payer_review_private.decide(e,request,false);
      raise exception 'Non payer unexpectedly allowed';
    exception when insufficient_privilege then null; end;
    perform set_config('fixture.user',payer::text,true);
    if mode='updated_budget' then
      update transactions set amount=28 where id=tx_owner;
      begin
        perform trip_payer_review_private.decide(e,request,false);
        raise exception 'Expected a current receipt';
      exception when raise_exception then
        if sqlerrm not like 'Expense budget allocations changed:%' then raise; end if;
      end;
      if not exists(select 1 from transactions where id=tx_owner and amount=28)
         or (select status from trip_payer_review_private.decisions where expense_id=e)<>'pending' then
        raise exception 'Stale refusal changed the revised budget';
      end if;
      continue;
    end if;
    if mode='cash_guard' then
      begin
        perform trip_payer_review_private.decide(e,request,false);
        raise exception 'Cash protection missing';
      exception when raise_exception then
        if sqlerrm not like 'Unrecognized financial link:%' then raise; end if;
      end;
      if (select count(*) from transactions where id in (tx_owner,tx_payer))<>2
         or (select status from trip_payer_review_private.decisions where expense_id=e)<>'pending' then
        raise exception 'Cash rejection must roll back all writes';
      end if;
      continue;
    end if;
    result:=trip_payer_review_private.decide(e,request,mode='accept');
    if trip_payer_review_private.decide(e,request,mode='accept')<>result then
      raise exception 'Different replay result';
    end if;
    if mode='decline' and (
      result<>'declined' or exists(select 1 from trip_expenses where id=e)
      or exists(select 1 from trip_expense_shares where expense_id=e)
      or exists(select 1 from transactions where id in (tx_owner,tx_payer))
      or not exists(select 1 from transactions where id=unrelated and pay_now)
    ) then raise exception 'Decline did not isolate removal of provisional effects'; end if;
    if mode='accept' and (
      result<>'confirmed' or (select count(*) from transactions where id in (tx_owner,tx_payer))<>2
    ) then raise exception 'Acceptance modified the provisional entries'; end if;
  end loop;
  if has_schema_privilege('authenticated','trip_payer_review_private','USAGE') then
    raise exception 'Candidate must not be exposed to clients';
  end if;
end$$;
