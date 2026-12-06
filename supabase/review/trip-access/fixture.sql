-- Synthetic PostgreSQL contract, not a copy of production rows.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
grant usage on schema auth to authenticated,anon;
create function auth.uid() returns uuid language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
   nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
create table trip_groups(id uuid primary key, user_id uuid not null, name text not null);
create table trip_participants(trip_id uuid references trip_groups, auth_user_id uuid not null,
 role text not null check(role in ('owner','member','viewer')), created_at timestamptz default now(),
 primary key(trip_id,auth_user_id));
create table trip_members(id uuid primary key default gen_random_uuid(), trip_id uuid references trip_groups,
 auth_user_id uuid, user_id uuid not null, name text not null, email text, is_me bool default false,
 constraint trip_members_trip_auth_user_key unique(trip_id,auth_user_id));
create table trip_invites(token text primary key,trip_id uuid references trip_groups,role text not null,
 created_by uuid not null,member_id uuid,expires_at timestamptz not null,used_at timestamptz,created_at timestamptz default now());
grant select,insert,update,delete on trip_groups,trip_participants,trip_members,trip_invites to authenticated;
alter table trip_groups enable row level security;
alter table trip_participants enable row level security;
alter table trip_members enable row level security;
alter table trip_invites enable row level security;
create policy groups_user on trip_groups using(user_id=auth.uid());
create policy groups_read_member on trip_groups for select using(exists(
 select 1 from trip_participants p where p.trip_id=trip_groups.id and p.auth_user_id=auth.uid()));
create policy parts_select on trip_participants for select using(auth_user_id=auth.uid());
create policy trip_participants_insert_self on trip_participants for insert with check(false);
create policy trip_participants_write_own on trip_participants using(false);
create function trip_role(uuid) returns text language sql stable as $$
 select p.role from public.trip_participants p where p.trip_id=$1 and p.auth_user_id=auth.uid()
$$;
create policy members_staff on trip_members using(trip_role(trip_id) in ('owner','member'));
create policy members_read on trip_members for select using(trip_role(trip_id) is not null);
create policy invites_staff on trip_invites using(trip_role(trip_id)='owner');
create function trip_accept_invite(p_token text) returns void language plpgsql security definer set search_path='' as $$
begin perform * from public.accept_trip_invite(p_token); end;
$$;
insert into auth.users values
 ('00000000-0000-0000-0000-000000000001','owner@fixture.test',now()),
 ('00000000-0000-0000-0000-000000000002','member@fixture.test',now()),
 ('00000000-0000-0000-0000-000000000003','viewer@fixture.test',now());
-- Mirrors the hosted automatic owner bootstrap; distinct from the client upsert.
create function bootstrap_fixture_owner() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  insert into public.trip_participants(trip_id,auth_user_id,role)
  values (new.id,new.user_id,'owner')
  on conflict on constraint trip_participants_pkey do nothing;
  return new;
end;
$$;
create trigger fixture_trip_owner after insert on trip_groups for each row
execute function bootstrap_fixture_owner();
