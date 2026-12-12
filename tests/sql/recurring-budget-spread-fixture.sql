-- Model only the columns used by the production recurring functions.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create table public.travels(id uuid primary key,user_id uuid not null,end_date date not null);
create table public.wallets(id uuid primary key,user_id uuid not null,travel_id uuid);
create table public.periods(id uuid primary key default gen_random_uuid(),travel_id uuid,start_date date,end_date date);
create table public.recurring_rules(
  id uuid primary key default gen_random_uuid(), user_id uuid, travel_id uuid, wallet_id uuid, label text,
  tracking_only boolean default false, type text, amount numeric, currency text, category text, subcategory text,
  rule_type text, interval_count integer, weekday integer, monthday integer, week_of_month integer,
  start_date date, next_due_at date, end_date date, max_occurrences integer, is_active boolean,
  archived boolean, out_of_budget boolean, generated_until date, updated_at timestamptz
);
create table public.transactions(
  id uuid primary key default gen_random_uuid(), user_id uuid, wallet_id uuid, period_id uuid, travel_id uuid,
  type text, amount numeric, currency text, category text, subcategory text, label text,
  date_start date, date_end date, budget_date_start date, budget_date_end date, pay_now boolean,
  out_of_budget boolean, night_covered boolean, affects_budget boolean, created_at timestamptz, updated_at timestamptz,
  recurring_rule_id uuid, occurrence_date date, generated_by_rule boolean, recurring_instance_status text, is_internal boolean,
  unique(recurring_rule_id,occurrence_date)
);
grant select on public.travels,public.wallets,public.periods to authenticated;
grant select,insert,update,delete on public.recurring_rules,public.transactions to authenticated;
create function public.get_period_for_travel_date(p_travel uuid,p_date date) returns uuid language sql stable as $$
  select id from public.periods where travel_id=p_travel and p_date between start_date and end_date order by start_date desc limit 1
$$;
insert into public.travels values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','2028-03-31');
insert into public.wallets values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
insert into public.periods(travel_id,start_date,end_date) values
 ('20000000-0000-4000-8000-000000000001','2028-01-01','2028-01-31'),
 ('20000000-0000-4000-8000-000000000001','2028-02-01','2028-02-29'),
 ('20000000-0000-4000-8000-000000000001','2028-03-04','2028-03-31');
