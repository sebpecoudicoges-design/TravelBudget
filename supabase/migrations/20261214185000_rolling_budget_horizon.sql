begin;

alter table public.travels add column if not exists rolling_12_months boolean not null default false;
alter table public.periods add column if not exists rolling_12_months boolean not null default false;

-- Called with a civil date, not with a fixed number of days or a billing anniversary.
-- Keep the same budget, period and terminal segment identifiers and all existing entries.
create or replace function public.refresh_rolling_budget_horizon_v1(p_travel_id uuid, p_today date)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b public.travels%rowtype;
  p public.periods%rowtype;
  horizon date;
  next_start date;
  end_at date;
  terminal_id uuid;
  changed integer;
  n integer := 0;
begin
  if uid is null or p_today is null or abs(p_today-(pg_catalog.now() at time zone 'UTC')::date)>1 then
    raise exception 'Invalid rolling budget context' using errcode='22023';
  end if;
  select * into b from public.travels where id=p_travel_id and user_id=uid for update;
  if not found then return jsonb_build_object('count',0); end if;
  horizon := (p_today + interval '12 months')::date;
  if b.rolling_12_months and (b.start_date is null or b.start_date<=horizon)
    and (b.end_date is null or b.end_date<horizon) then
    update public.travels set end_date=horizon where id=b.id and user_id=uid;
    if not found then raise exception 'Budget horizon not saved'; end if;
    b.end_date := horizon;
    n := n+1;
  end if;

  for p in select * from public.periods where travel_id=b.id and user_id=uid
     and rolling_12_months and renewal_days is null order by start_date,id for update
  loop
    -- The existing exclusion constraint applies across all periods owned by this account.
    select min(q.start_date) into next_start from public.periods q
      where q.user_id=uid and q.id<>p.id and q.start_date>p.start_date;
    end_at := least(horizon,b.end_date,next_start-1);
    if end_at<=p.end_date or p.end_date is null then continue; end if;
    if exists(select 1 from public.periods q where q.user_id=uid
      and q.id<>p.id and q.start_date<=p.end_date and q.end_date>=p.start_date) then
      raise exception 'Review overlapping budget periods before extending' using errcode='23514';
    end if;
    select id into terminal_id from public.budget_segments
      where period_id=p.id and user_id=uid and end_date=p.end_date
      order by start_date desc limit 1 for update;
    if not found or exists(select 1 from public.budget_segments q where q.period_id=p.id
      and q.user_id=uid and q.id<>terminal_id and q.end_date>=p.end_date) then
      raise exception 'Review existing budget segments before extending' using errcode='23514';
    end if;
    update public.periods set end_date=end_at where id=p.id and user_id=uid;
    if not found then raise exception 'Period horizon not saved'; end if;
    update public.budget_segments set end_date=end_at where id=terminal_id and user_id=uid;
    get diagnostics changed = row_count;
    if changed<>1 then raise exception 'Segment horizon not saved'; end if;
    n := n+1;
  end loop;
  return jsonb_build_object('count',n,'end_date',b.end_date);
end;
$$;

revoke all on function public.refresh_rolling_budget_horizon_v1(uuid,date) from public,anon;
grant execute on function public.refresh_rolling_budget_horizon_v1(uuid,date) to authenticated;

create or replace function public.set_rolling_budget_horizon_v1(
  p_travel_id uuid, p_period_id uuid, p_roll_budget boolean, p_roll_period boolean, p_today date
) returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_roll_budget is null or p_roll_period is null or p_today is null
     or abs(p_today-(pg_catalog.now() at time zone 'UTC')::date)>1 then
    raise exception 'Invalid rolling preferences' using errcode='22023';
  end if;
  -- Do not change an existing schedule by silently shortening a longer fixed plan.
  if (p_roll_budget and exists(select 1 from public.travels b where b.user_id=uid
       and b.id=p_travel_id and not b.rolling_12_months and b.end_date>(p_today+interval '12 months')::date))
    or (p_roll_period and exists(select 1 from public.periods p where p.user_id=uid
       and p.id=p_period_id and p.travel_id=p_travel_id and not p.rolling_12_months
       and p.end_date>(p_today+interval '12 months')::date)) then
    raise exception 'Shorten the fixed end date before switching to a rolling horizon' using errcode='23514';
  end if;
  update public.travels set rolling_12_months=p_roll_budget where id=p_travel_id and user_id=uid;
  if not found then raise exception 'Budget not found'; end if;
  update public.periods set rolling_12_months=p_roll_period,renewal_days=null
    where id=p_period_id and travel_id=p_travel_id and user_id=uid;
  if not found then raise exception 'Period not found'; end if;
  return public.refresh_rolling_budget_horizon_v1(p_travel_id,p_today);
end;
$$;
revoke all on function public.set_rolling_budget_horizon_v1(uuid,uuid,boolean,boolean,date) from public,anon;
grant execute on function public.set_rolling_budget_horizon_v1(uuid,uuid,boolean,boolean,date) to authenticated;

commit;
