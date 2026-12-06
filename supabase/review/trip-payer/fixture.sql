-- Entirely fictitious; for a disposable PostgreSQL instance.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('fixture.user',true),'')::uuid
$$;
create table auth.users(id uuid primary key);
create table trip_groups(id uuid primary key);
create table trip_participants(trip_id uuid references trip_groups,auth_user_id uuid references auth.users,role text);
create table trip_members(id uuid primary key,trip_id uuid references trip_groups,auth_user_id uuid references auth.users);
create table transactions(
 id uuid primary key, user_id uuid not null, pay_now bool not null, is_internal bool not null,
 detached_trip_payment bool not null default false, offline_dedupe_key text,
 trip_expense_id uuid, trip_share_link_id uuid, amount numeric not null
);
create table trip_expenses(
 id uuid primary key, trip_id uuid references trip_groups, user_id uuid not null,
 paid_by_member_id uuid references trip_members, transaction_id uuid references transactions,
 kind text not null default 'expense', amount numeric not null
);
alter table transactions add foreign key(trip_expense_id) references trip_expenses(id) deferrable initially deferred;
create table trip_expense_budget_links(
 id uuid primary key, expense_id uuid references trip_expenses on delete cascade, trip_id uuid references trip_groups,
 user_id uuid not null, member_id uuid references trip_members, transaction_id uuid references transactions on delete cascade
);
alter table transactions add foreign key(trip_share_link_id) references trip_expense_budget_links(id) on delete set null;
create table trip_expense_shares(expense_id uuid references trip_expenses on delete cascade, member_id uuid references trip_members, amount numeric);
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
insert into trip_groups values('10000000-0000-0000-0000-000000000001');
insert into trip_participants values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','owner'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','member'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','member');
insert into trip_members values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');
