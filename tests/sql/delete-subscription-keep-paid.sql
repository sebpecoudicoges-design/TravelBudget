-- Runs on the recurring-budget-spread fixture with the actual delete RPC.
insert into public.recurring_rules(id,user_id,travel_id,label) values
('40000000-0000-0000-0000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Subscription'),
('40000000-0000-0000-0000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Protected'),
('40000000-0000-0000-0000-000000000003','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Other user');
insert into public.transactions(id,user_id,recurring_rule_id,date_start,budget_date_start,budget_date_end,amount,pay_now,paid_at,generated_by_rule)
select ('50000000-0000-0000-0000-00000000000'||n)::uuid,
 '10000000-0000-4000-8000-000000000001',
 (case when n <= 4 then '40000000-0000-0000-0000-000000000001' else '40000000-0000-0000-0000-000000000002' end)::uuid,
 date '2028-01-01'+n,'2028-01-01','2028-01-31',600,
 case when n=1 then true when n=2 then null else false end,
 case when n=1 then timestamptz '2028-01-02 12:00:00Z' end, n in (1,3)
from generate_series(1,5) n;
insert into public.transaction_documents(transaction_id) values ('50000000-0000-0000-0000-000000000005');

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
begin
  begin
    perform public.delete_subscription_keep_paid('40000000-0000-0000-0000-000000000003');
    raise exception 'deleted foreign subscription';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_subscription_keep_paid('40000000-0000-0000-0000-000000000002');
    raise exception 'deleted subscription with a protected link';
  exception when foreign_key_violation then null;
  end;
end;
$$;
select public.delete_subscription_keep_paid('40000000-0000-0000-0000-000000000001');
reset role;
do $$
begin
  if (select count(*) from public.recurring_rules) <> 2 then raise exception 'wrong rules removed'; end if;
  if (select count(*) from public.transactions) <> 3 then raise exception 'wrong transactions removed'; end if;
  if (select count(*) from public.transactions where recurring_rule_id is null and amount=600
      and budget_date_start='2028-01-01' and budget_date_end='2028-01-31'
      and recurring_instance_status='detached' and not generated_by_rule) <> 2
  then raise exception 'paid or legacy transaction changed/lost'; end if;
  if not exists (select 1 from public.transactions where id='50000000-0000-0000-0000-000000000001'
       and paid_at='2028-01-02 12:00:00Z' and pay_now)
  then raise exception 'payment timestamp or flag changed'; end if;
  if (select count(*) from public.transaction_documents) <> 1 then raise exception 'document link lost'; end if;
  if has_function_privilege('anon','public.delete_subscription_keep_paid(uuid)','EXECUTE') then raise exception 'anonymous grant'; end if;
end;
$$;
