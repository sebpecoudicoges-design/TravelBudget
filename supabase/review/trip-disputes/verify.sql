-- Runs only with the fictitious payer fixture in an empty database.
alter table public.trip_expense_shares add column trip_id uuid;
do $$
declare
  a uuid:='00000000-0000-0000-0000-000000000001';
  b uuid:='00000000-0000-0000-0000-000000000002';
  c uuid:='00000000-0000-0000-0000-000000000003';
  ma uuid:='20000000-0000-0000-0000-000000000001';
  mb uuid:='20000000-0000-0000-0000-000000000002';
  t uuid:='10000000-0000-0000-0000-000000000001';
  e uuid:=gen_random_uuid(); provisional uuid:=gen_random_uuid();
  tx uuid:=gen_random_uuid(); request uuid:=gen_random_uuid(); response uuid:=gen_random_uuid();
  cid uuid; denied uuid; outcome text; completion uuid:=gen_random_uuid();
begin
  insert into trip_expenses(id,trip_id,user_id,paid_by_member_id,amount,label,currency)
    values(e,t,b,mb,60,'Bus fictif','AUD'),(provisional,t,a,mb,60,'Autre bus fictif','AUD');
  insert into trip_expense_shares values(e,ma,30,t),(e,mb,30,t),(provisional,ma,30,t),(provisional,mb,30,t);
  insert into transactions(id,user_id,pay_now,is_internal,amount) values(tx,b,true,false,60);
  perform set_config('fixture.user',a::text,true);
  perform trip_payer_review_private.register_pending(provisional);

  begin perform trip_open_share_dispute_v1(e,request,'Part à vérifier');
    raise exception 'Pilot unexpectedly enabled';
  exception when insufficient_privilege then null; end;
  update trip_dispute_private.settings set accepting_new=true;
  update trip_payer_review_private.bridge_config set accepting_new=true;
  insert into trip_payer_review_private.pilot_accounts values(a),(b);
  update trip_groups set name='Pilote Partage' where id=t;
  delete from trip_participants where auth_user_id=c and trip_id=t;
  begin perform trip_open_share_dispute_v1(provisional,gen_random_uuid(),'Part à vérifier');
    raise exception 'Pending expense can be disputed';
  exception when insufficient_privilege then null; end;

  cid:=trip_open_share_dispute_v1(e,request,'Part à vérifier');
  if cid is distinct from trip_open_share_dispute_v1(e,request,'Part à vérifier') then
    raise exception 'Duplicate on replay';
  end if;
  begin perform trip_open_share_dispute_v1(e,gen_random_uuid(),'Autre demande');
    raise exception 'Two active files for the same share';
  exception when check_violation then null; end;

  perform set_config('fixture.user',c::text,true);
  if exists(select 1 from trip_share_disputes_v1(t,e)) then raise exception 'Other participant sees a private reason'; end if;
  begin perform trip_open_share_dispute_v1(e,gen_random_uuid(),'Aucune part');
    raise exception 'User without a share can open a dispute';
  exception when insufficient_privilege then null; end;

  perform set_config('fixture.user',b::text,true);
  if not exists(select 1 from trip_share_disputes_v1(t,e) d where d.id=cid and d.side='payer'
      and d.share_amount=30 and d.reason='Part à vérifier') then raise exception 'Payer cannot see dispute'; end if;
  outcome:=trip_reply_share_dispute_v1(cid,response,'agree');
  if outcome<>'correction_needed' or trip_reply_share_dispute_v1(cid,response,'agree')<>outcome then
    raise exception 'Response is not stable';
  end if;
  if trip_reply_share_dispute_v1(cid,completion,'complete')<>'corrected'
     or trip_reply_share_dispute_v1(cid,completion,'complete')<>'corrected'
     or trip_reply_share_dispute_v1(cid,response,'agree')<>'correction_needed' then
    raise exception 'Manual completion or replay of earlier agreement failed';
  end if;
  if not exists(select 1 from trip_share_disputes_v1(t,e) d where d.id=cid and d.status='corrected') then
    raise exception 'Completion is not visible';
  end if;
  perform set_config('fixture.user',a::text,true);
  denied:=trip_open_share_dispute_v1(e,gen_random_uuid(),'Autre motif');
  perform set_config('fixture.user',b::text,true);
  begin
    perform trip_reply_share_dispute_v1(denied,gen_random_uuid(),'complete');
    raise exception 'Skipped the agreement';
  exception when check_violation then null; end;
  if trip_reply_share_dispute_v1(denied,gen_random_uuid(),'disagree')<>'disagreed' then
    raise exception 'Refusal not recorded';
  end if;
  if not exists(select 1 from trip_expenses where id=e and amount=60)
     or not exists(select 1 from transactions where id=tx and pay_now and amount=60)
     or (select sum(share_amount) from trip_expense_shares where expense_id=e)<>60 then
    raise exception 'Dispute altered expense, split or wallet';
  end if;
end$$;
