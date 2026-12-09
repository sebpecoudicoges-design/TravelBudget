begin;
alter table public.periods add column if not exists renewal_days smallint
  check (renewal_days is null or renewal_days = 30);

create or replace function public.renew_budget_period_v1(p_period_id uuid, p_today date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  parent_id uuid;
  b public.travels%rowtype;
  p public.periods%rowtype;
  seg public.budget_segments%rowtype;
  last_day date;
  next_start date;
  next_end date;
  next_order integer;
  n integer;
  i integer;
  actual_day date := (pg_catalog.now() at time zone 'UTC')::date;
begin
  if uid is null or p_today is null or abs(p_today - actual_day) > 1 then
    raise exception 'Invalid renewal context' using errcode = '22023';
  end if;
  select travel_id into parent_id from public.periods where id=p_period_id and user_id=uid;
  if not found then return jsonb_build_object('count',0); end if;
  select * into b from public.travels where id=parent_id and user_id=uid for update;
  if not found then return jsonb_build_object('count',0); end if;
  select * into p from public.periods where id=p_period_id and user_id=uid and travel_id=b.id for update;
  if not found or p.renewal_days is null or p.end_date is null then
    return jsonb_build_object('count',0);
  end if;
  if p_today <= p.end_date then
    return jsonb_build_object('count',0,'end_date',p.end_date);
  end if;

  -- Only extend the last period and only if its end is the end of the budget.
  if b.end_date is distinct from p.end_date or exists(
    select 1 from public.periods q where q.travel_id=b.id and q.user_id=uid
      and q.id<>p.id and q.end_date>=p.end_date
  ) then raise exception 'Review budget boundaries before renewal' using errcode='23514'; end if;
  select * into seg from public.budget_segments
    where period_id=p.id and user_id=uid and end_date=p.end_date order by start_date desc limit 1 for update;
  if not found or exists(
    select 1 from public.budget_segments q where q.period_id=p.id and q.user_id=uid
      and q.id<>seg.id and q.end_date>=p.end_date
  ) then raise exception 'Review existing segments before renewal' using errcode='23514'; end if;

  n := ((p_today - p.end_date - 1) / p.renewal_days) + 1;
  if n>120 then raise exception 'Budget renewal requires review' using errcode='22023'; end if;
  last_day := p.end_date + n*p.renewal_days;
  update public.travels set end_date=last_day where id=b.id and user_id=uid;
  if not found then raise exception 'Budget could not be updated'; end if;
  update public.periods set end_date=last_day where id=p.id and user_id=uid;
  if not found then raise exception 'Period could not be updated'; end if;

  select coalesce(max(sort_order),0)+1 into next_order from public.budget_segments
    where period_id=p.id and user_id=uid;
  for i in 0..n-1 loop
    next_start:=p.end_date + i*p.renewal_days + 1;
    next_end:=next_start + p.renewal_days - 1;
    insert into public.budget_segments (
      user_id,period_id,start_date,end_date,base_currency,daily_budget_base,
      fx_mode,eur_base_rate_fixed,transport_night_budget,sort_order
    ) values (
      uid,p.id,next_start,next_end,seg.base_currency,seg.daily_budget_base,
      seg.fx_mode,seg.eur_base_rate_fixed,seg.transport_night_budget,next_order+i
    );
  end loop;
  return jsonb_build_object('count',n,'end_date',last_day);
end;
$$;
revoke all on function public.renew_budget_period_v1(uuid,date) from public, anon;
grant execute on function public.renew_budget_period_v1(uuid,date) to authenticated;
commit;
