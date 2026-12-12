-- Run after the fixture, the existing recurring functions and spread migration.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
declare
  b uuid := '20000000-0000-4000-8000-000000000001';
  w uuid := '30000000-0000-4000-8000-000000000001';
  r uuid;
  paid uuid;
  customized uuid;
begin
  if not exists(select 1 from public.recurring_budget_window('2028-01-01','week',0,0)
    where start_day='2027-12-27' and end_day='2028-01-02') then raise exception 'civil week incorrect'; end if;
  if not exists(select 1 from public.recurring_budget_window('2028-02-05','month',0,0)
    where start_day='2028-02-01' and end_day='2028-02-29') then raise exception 'leap month incorrect'; end if;

  r := public.save_subscription_rule_v4(null,b,w,'Loyer fictif',false,'expense',600,'EUR','Logement',null,'monthly',1,null,null,'2028-01-05',null,null,false,'month',0,0);
  if (select count(*) from public.transactions where recurring_rule_id=r)<>3 then raise exception 'one transaction per occurrence expected'; end if;
  if exists(select 1 from public.transactions where recurring_rule_id=r and (amount<>600 or date_start<>occurrence_date or date_end<>occurrence_date or pay_now)) then
    raise exception 'cash fields modified';
  end if;
  if not exists(select 1 from public.transactions where recurring_rule_id=r and occurrence_date='2028-02-05' and budget_date_start='2028-02-01' and budget_date_end='2028-02-29') then raise exception 'whole month not saved'; end if;
  if not exists(select 1 from public.transactions where recurring_rule_id=r and occurrence_date='2028-03-05' and budget_date_start='2028-03-05' and budget_date_end='2028-03-05') then raise exception 'incomplete budget coverage lost allocation'; end if;

  update public.transactions set pay_now=true,recurring_instance_status='confirmed'
    where recurring_rule_id=r and occurrence_date='2028-01-05' returning id into paid;
  update public.transactions set budget_date_start='2028-02-04',budget_date_end='2028-02-07'
    where recurring_rule_id=r and occurrence_date='2028-02-05' returning id into customized;

  perform public.save_subscription_rule_v4(r,b,w,'Loyer fictif',false,'expense',600,'EUR','Logement',null,'monthly',1,null,null,'2028-01-05',null,null,false,'around',1,3);
  if not exists(select 1 from public.transactions where id=paid and pay_now and budget_date_start='2028-01-01' and budget_date_end='2028-01-31') then raise exception 'paid history overwritten'; end if;
  if not exists(select 1 from public.transactions where id=customized and budget_date_start='2028-02-04' and budget_date_end='2028-02-07' and recurring_instance_status='detached') then raise exception 'manual range overwritten'; end if;
  if not exists(select 1 from public.transactions where recurring_rule_id=r and occurrence_date='2028-03-05' and budget_date_start='2028-03-04' and budget_date_end='2028-03-08' and recurring_instance_status='generated') then raise exception 'relative spread not applied'; end if;

  perform public.save_subscription_rule_v3(r,b,w,'Loyer fictif',false,'expense',600,'EUR','Logement',null,'monthly',1,null,null,'2028-01-05',null,null,false);
  if not exists(select 1 from public.recurring_rules where id=r and budget_spread_mode='around') then raise exception 'old Android lost the rule'; end if;
  if not exists(select 1 from public.transactions where recurring_rule_id=r and occurrence_date='2028-03-05' and budget_date_start='2028-03-04' and recurring_instance_status='generated') then raise exception 'old Android mistook auto allocation for manual'; end if;
  if (select count(*) from public.transactions where recurring_rule_id=r)<>3 then raise exception 'unexpected duplicate occurrence'; end if;
end $$;
reset role;
