-- Independent recurring budget dates. The real occurrence and wallet movement
-- are preserved, including for the prior Android client using v3.
alter table public.recurring_rules
  add column budget_spread_mode text not null default 'payment',
  add column budget_spread_before integer not null default 0,
  add column budget_spread_after integer not null default 0,
  add constraint recurring_rules_budget_spread_check check (
    budget_spread_mode in ('payment','week','month','around')
    and budget_spread_before between 0 and 31 and budget_spread_after between 0 and 31
    and (budget_spread_mode='around' or (budget_spread_before=0 and budget_spread_after=0))
  );

alter table public.transactions
  add column recurring_auto_budget_start date,
  add column recurring_auto_budget_end date;

create function public.recurring_budget_window(p_due date,p_mode text,p_before integer,p_after integer)
returns table(start_day date,end_day date)
language sql immutable strict set search_path='' as $$
  select case p_mode
    when 'month' then p_due-(extract(day from p_due)::integer-1)
    when 'week' then p_due-(extract(isodow from p_due)::integer-1)
    when 'around' then p_due-p_before else p_due end,
  case p_mode
    when 'month' then (date_trunc('month',p_due::timestamp)+interval '1 month -1 day')::date
    when 'week' then p_due+(7-extract(isodow from p_due)::integer)
    when 'around' then p_due+p_after else p_due end
$$;

revoke execute on function public.recurring_budget_window(date,text,integer,integer) from public,anon;
-- The existing transaction trigger is invoker and also runs for manual entries.
grant execute on function public.recurring_budget_window(date,text,integer,integer) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.recurring_assign_budget_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_rule public.recurring_rules%rowtype;
  v_budget_start date;
  v_budget_end date;
  v_occurrence_date date;
  v_period_id uuid;
  v_first date;
  v_last date;
begin
  if tg_op='UPDATE' then
    new.recurring_auto_budget_start := old.recurring_auto_budget_start;
    new.recurring_auto_budget_end := old.recurring_auto_budget_end;
    if coalesce(new.generated_by_rule,false) is not true
      or new.recurring_rule_id is distinct from old.recurring_rule_id then
      new.recurring_auto_budget_start := null;
      new.recurring_auto_budget_end := null;
    end if;
  else
    new.recurring_auto_budget_start := null;
    new.recurring_auto_budget_end := null;
  end if;
  if not coalesce(new.generated_by_rule, false) or new.recurring_rule_id is null then
    return new;
  end if;

  select * into v_rule
  from public.recurring_rules
  where id = new.recurring_rule_id;

  if not found then
    raise exception 'recurring rule not found for generated transaction';
  end if;
  if new.user_id is distinct from v_rule.user_id then
    raise exception 'generated transaction user does not match recurring rule';
  end if;

  v_occurrence_date := coalesce(new.occurrence_date, new.date_start, new.budget_date_start);
  v_budget_start := coalesce(new.budget_date_start, v_occurrence_date);
  v_budget_end := coalesce(new.budget_date_end, v_budget_start);
  if v_occurrence_date is null or v_budget_start is null then
    raise exception 'generated transaction requires occurrence and budget dates';
  end if;
  if tg_op='INSERT' and not coalesce(new.pay_now,false)
    and coalesce(new.recurring_instance_status,'generated')='generated'
    and not coalesce(v_rule.tracking_only,false) and not coalesce(v_rule.out_of_budget,false)
    and v_rule.budget_spread_mode<>'payment'
    and v_budget_start=v_occurrence_date and v_budget_end=v_occurrence_date
    and new.date_start=v_occurrence_date and coalesce(new.date_end,new.date_start)=v_occurrence_date then
    select w.start_day,w.end_day into v_first,v_last
    from public.recurring_budget_window(v_occurrence_date,v_rule.budget_spread_mode,
      v_rule.budget_spread_before,v_rule.budget_spread_after) w;
    -- If a day has no budget, keep the full amount on payment day instead of
    -- silently losing part of it or preventing the subscription from generating.
    if not exists (
      select 1 from generate_series(0,v_last-v_first) day_offset
      where public.get_period_for_travel_date(v_rule.travel_id,v_first+day_offset) is null
    ) then
      v_budget_start := v_first;
      v_budget_end := v_last;
      new.recurring_auto_budget_start := v_first;
      new.recurring_auto_budget_end := v_last;
    end if;
  end if;
  if v_budget_end < v_budget_start then
    raise exception 'budget end date cannot precede budget start date';
  end if;

  v_period_id := public.get_period_for_travel_date(v_rule.travel_id, v_budget_start);
  if v_period_id is null then
    raise exception 'no budget period for recurring budget date %', v_budget_start;
  end if;

  new.travel_id := v_rule.travel_id;
  new.period_id := v_period_id;
  new.occurrence_date := v_occurrence_date;
  new.budget_date_start := v_budget_start;
  new.budget_date_end := v_budget_end;
  return new;
end;
$function$;


drop trigger if exists transactions_recurring_budget_period on public.transactions;
create trigger transactions_recurring_budget_period
before insert or update of recurring_rule_id, occurrence_date, budget_date_start, budget_date_end, date_start,
  travel_id, period_id, recurring_auto_budget_start, recurring_auto_budget_end
on public.transactions for each row execute function public.recurring_assign_budget_period();

-- Keep the old API compatible without misclassifying a generated window as
-- a manual override. Actual custom ranges still preserve their occurrence.
CREATE OR REPLACE FUNCTION public.recurring_reconcile_rule(p_rule_id uuid, p_preserve_custom boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.recurring_rules%rowtype;
  v_detached integer := 0;
  v_deleted integer := 0;
  v_generated record;
  v_first_due date;
begin
  select * into r
  from public.recurring_rules
  where id = p_rule_id
  for update;

  if not found then raise exception 'recurring rule not found'; end if;
  if auth.uid() is not null and r.user_id <> auth.uid() then
    raise exception 'recurring rule not owned by current user' using errcode = '42501';
  end if;

  if p_preserve_custom then
    update public.transactions t
    set recurring_instance_status = 'detached', updated_at = now()
    where t.recurring_rule_id = r.id
      and t.user_id = r.user_id
      and coalesce(t.generated_by_rule, false)
      and coalesce(t.pay_now, false) = false
      and coalesce(t.recurring_instance_status, 'generated') = 'generated'
      and (
        t.wallet_id is distinct from r.wallet_id
        or t.type is distinct from r.type
        or t.amount is distinct from r.amount
        or t.currency is distinct from r.currency
        or t.category is distinct from coalesce(r.category, case when r.type = 'income' then 'Revenu' else 'Autre' end)
        or t.subcategory is distinct from r.subcategory
        or t.label is distinct from r.label
        or t.date_start is distinct from t.occurrence_date
        or t.date_end is distinct from t.occurrence_date
        or t.budget_date_start is distinct from coalesce(t.recurring_auto_budget_start,t.occurrence_date)
        or t.budget_date_end is distinct from coalesce(t.recurring_auto_budget_end,t.occurrence_date)
        or t.out_of_budget is distinct from r.out_of_budget
      );
    get diagnostics v_detached = row_count;
  end if;

  delete from public.transactions t
  where t.recurring_rule_id = r.id
    and t.user_id = r.user_id
    and coalesce(t.generated_by_rule, false)
    and coalesce(t.pay_now, false) = false
    and coalesce(t.recurring_instance_status, 'generated') = 'generated';
  get diagnostics v_deleted = row_count;

  v_first_due := public.recurring_first_occurrence(
    r.rule_type, r.start_date, r.weekday, r.monthday, r.week_of_month
  );
  if r.rule_type = 'weekly'
     and coalesce(r.interval_count, 1) > 1
     and v_first_due > r.start_date then
    v_first_due := v_first_due + (7 * r.interval_count);
  end if;

  update public.recurring_rules rr
  set next_due_at = v_first_due,
      generated_until = null,
      updated_at = now()
  where rr.id = r.id;

  select * into v_generated from public.recurring_generate_for_rule(r.id);

  return jsonb_build_object(
    'rule_id', r.id,
    'detached_count', v_detached,
    'deleted_count', v_deleted,
    'inserted_count', coalesce(v_generated.inserted_count, 0),
    'skipped_duplicates', coalesce(v_generated.skipped_duplicates, 0),
    'generated_until', v_generated.generated_until,
    'next_due_at', v_generated.next_due_at
  );
end;
$function$;


CREATE OR REPLACE FUNCTION public.recurring_update_rule_v2(p_rule_id uuid, p_wallet_id uuid, p_label text, p_amount numeric, p_currency text, p_type text, p_category text, p_subcategory text, p_rule_type text, p_interval_count integer, p_weekday integer, p_monthday integer, p_start_date date, p_end_date date, p_max_occurrences integer, p_out_of_budget boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  r public.recurring_rules%rowtype;
  v_first_due date;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into r
  from public.recurring_rules
  where id = p_rule_id
    and user_id = v_uid
  for update;

  if not found then
    raise exception 'recurring rule not found or not owned';
  end if;
  if not exists (
    select 1 from public.wallets w
    where w.id = p_wallet_id
      and w.user_id = v_uid
      and w.travel_id = r.travel_id
  ) then
    raise exception 'wallet not found in recurring rule travel';
  end if;
  if nullif(trim(coalesce(p_label, '')), '') is null then
    raise exception 'label is required';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'amount must be positive';
  end if;
  if lower(trim(coalesce(p_type, ''))) not in ('expense', 'income') then
    raise exception 'invalid transaction type';
  end if;
  if upper(trim(coalesce(p_currency, ''))) !~ '^[A-Z]{3}$' then
    raise exception 'invalid currency';
  end if;
  if p_start_date is null or (p_end_date is not null and p_end_date < p_start_date) then
    raise exception 'invalid recurring rule dates';
  end if;
  if coalesce(p_interval_count, 0) < 1 then
    raise exception 'interval_count must be >= 1';
  end if;
  if p_max_occurrences is not null and p_max_occurrences < 1 then
    raise exception 'max_occurrences must be >= 1';
  end if;

  -- Protect existing customized occurrences against the rule-wide replacement
  -- while the previous rule template is still available for comparison.
  update public.transactions t
  set recurring_instance_status = 'detached',
      updated_at = now()
  where t.recurring_rule_id = r.id
    and t.user_id = r.user_id
    and coalesce(t.generated_by_rule, false)
    and coalesce(t.pay_now, false) = false
    and coalesce(t.recurring_instance_status, 'generated') = 'generated'
    and (
      t.wallet_id is distinct from r.wallet_id
      or t.type is distinct from r.type
      or t.amount is distinct from r.amount
      or t.currency is distinct from r.currency
      or t.category is distinct from coalesce(r.category, case when r.type = 'income' then 'Revenu' else 'Autre' end)
      or t.subcategory is distinct from r.subcategory
      or t.label is distinct from r.label
      or t.date_start is distinct from t.occurrence_date
      or t.date_end is distinct from t.occurrence_date
      or t.budget_date_start is distinct from coalesce(t.recurring_auto_budget_start,t.occurrence_date)
      or t.budget_date_end is distinct from coalesce(t.recurring_auto_budget_end,t.occurrence_date)
      or t.out_of_budget is distinct from r.out_of_budget
    );

  v_first_due := public.recurring_first_occurrence(
    p_rule_type, p_start_date, p_weekday, p_monthday, null
  );

  update public.recurring_rules rr
  set wallet_id = p_wallet_id,
      label = trim(p_label),
      amount = p_amount,
      currency = upper(trim(p_currency)),
      type = lower(trim(p_type)),
      category = nullif(trim(coalesce(p_category, '')), ''),
      subcategory = nullif(trim(coalesce(p_subcategory, '')), ''),
      rule_type = p_rule_type,
      interval_count = p_interval_count,
      weekday = p_weekday,
      monthday = p_monthday,
      week_of_month = null,
      start_date = p_start_date,
      end_date = p_end_date,
      max_occurrences = p_max_occurrences,
      out_of_budget = coalesce(p_out_of_budget, false),
      next_due_at = v_first_due,
      generated_until = null,
      updated_at = now()
  where rr.id = r.id;

  -- recurring_reconcile_rule now sees the new rule and atomically regenerates it.
  return public.recurring_reconcile_rule(r.id, false);
end;
$function$;


CREATE OR REPLACE FUNCTION public.save_subscription_rule_v4(p_rule_id uuid, p_travel_id uuid, p_wallet_id uuid, p_label text, p_tracking_only boolean, p_type text, p_amount numeric, p_currency text, p_category text, p_subcategory text, p_rule_type text, p_interval_count integer, p_weekday integer, p_monthday integer, p_start_date date, p_end_date date, p_max_occurrences integer, p_out_of_budget boolean, p_budget_spread_mode text, p_budget_spread_before integer, p_budget_spread_after integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_rule_id uuid;
  v_spread text := coalesce(p_budget_spread_mode,'payment');
  v_before integer := coalesce(p_budget_spread_before,0);
  v_after integer := coalesce(p_budget_spread_after,0);
  v_tracking boolean := coalesce(p_tracking_only, false);
  v_label text := nullif(trim(coalesce(p_label, '')), '');
  v_type text := lower(trim(coalesce(p_type, 'expense')));
  v_currency text := upper(trim(coalesce(p_currency, '')));
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if v_spread not in ('payment','week','month','around')
    or v_before not between 0 and 31 or v_after not between 0 and 31
    then raise exception 'invalid budget spread' using errcode='22023'; end if;
  if v_tracking or coalesce(p_out_of_budget,false) then v_spread := 'payment'; end if;
  if v_spread<>'around' then v_before := 0; v_after := 0; end if;
  if v_label is null then raise exception 'subscription name is required'; end if;
  if not exists (
    select 1 from public.travels t
    where t.id = p_travel_id and t.user_id = v_uid
  ) then raise exception 'travel not found or not owned' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.wallets w
    where w.id = p_wallet_id
      and w.user_id = v_uid
      and (w.travel_id is null or w.travel_id = p_travel_id)
  ) then raise exception 'wallet not found in subscription travel' using errcode = '42501'; end if;
  if v_type not in ('expense', 'income') then raise exception 'invalid transaction type'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'invalid currency'; end if;

  if p_rule_id is null then
    insert into public.recurring_rules (
      user_id, travel_id, wallet_id, label, tracking_only, type, amount,
      currency, category, subcategory, rule_type, interval_count, weekday,
      monthday, week_of_month, start_date, next_due_at, end_date,
      max_occurrences, is_active, archived, out_of_budget,
      budget_spread_mode, budget_spread_before, budget_spread_after
    ) values (
      v_uid, p_travel_id, p_wallet_id, v_label, v_tracking, v_type,
      case when v_tracking then 0 else p_amount end,
      v_currency, case when v_tracking then null else nullif(trim(coalesce(p_category, '')), '') end,
      case when v_tracking then null else nullif(trim(coalesce(p_subcategory, '')), '') end,
      case when v_tracking then 'monthly' else p_rule_type end,
      case when v_tracking then 1 else p_interval_count end,
      case when v_tracking then null else p_weekday end,
      case when v_tracking then null else p_monthday end,
      null, coalesce(p_start_date, current_date), coalesce(p_start_date, current_date),
      case when v_tracking then null else p_end_date end,
      case when v_tracking then null else p_max_occurrences end,
      not v_tracking, false, case when v_tracking then false else coalesce(p_out_of_budget, false) end,
      v_spread, v_before, v_after
    ) returning id into v_rule_id;

    if v_tracking then
      update public.recurring_rules
      set next_due_at = null, generated_until = null
      where id = v_rule_id;
    else
      perform public.recurring_generate_for_rule(v_rule_id);
    end if;
    return v_rule_id;
  end if;

  select r.id into v_rule_id
  from public.recurring_rules r
  where r.id = p_rule_id and r.user_id = v_uid and r.travel_id = p_travel_id
  for update;
  if v_rule_id is null then raise exception 'subscription not found or not owned' using errcode = '42501'; end if;

  if v_tracking then
    delete from public.transactions t
    where t.recurring_rule_id = v_rule_id
      and t.user_id = v_uid
      and coalesce(t.generated_by_rule, false)
      and not coalesce(t.pay_now, false)
      and coalesce(t.recurring_instance_status, 'generated') = 'generated';

    update public.recurring_rules
    set wallet_id = p_wallet_id,
        label = v_label,
        tracking_only = true,
        budget_spread_mode='payment', budget_spread_before=0, budget_spread_after=0,
        type = v_type,
        amount = 0,
        currency = v_currency,
        category = null,
        subcategory = null,
        is_active = false,
        next_due_at = null,
        generated_until = null,
        updated_at = now()
    where id = v_rule_id and user_id = v_uid;
    return v_rule_id;
  end if;

  if coalesce(p_amount, 0) <= 0 then raise exception 'amount must be positive'; end if;
  update public.recurring_rules
  set tracking_only = false, is_active = true, updated_at = now(),
      budget_spread_mode=v_spread, budget_spread_before=v_before, budget_spread_after=v_after
  where id = v_rule_id and user_id = v_uid;

  perform public.recurring_update_rule_v2(
    v_rule_id, p_wallet_id, v_label, p_amount, v_currency, v_type,
    p_category, p_subcategory, p_rule_type, p_interval_count, p_weekday,
    p_monthday, p_start_date, p_end_date, p_max_occurrences,
    coalesce(p_out_of_budget, false)
  );
  return v_rule_id;
end;
$function$;


revoke all on function public.save_subscription_rule_v4(uuid,uuid,uuid,text,boolean,text,numeric,text,text,text,text,integer,integer,integer,date,date,integer,boolean,text,integer,integer)
from public,anon;
grant execute on function public.save_subscription_rule_v4(uuid,uuid,uuid,text,boolean,text,numeric,text,text,text,text,integer,integer,integer,date,date,integer,boolean,text,integer,integer)
to authenticated,service_role;
