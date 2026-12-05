create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key,is_anonymous boolean,banned_until timestamptz);
create table public.profiles(id uuid primary key, role text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
insert into auth.users values
  ('10000000-0000-4000-8000-000000000001',false,null),
  ('10000000-0000-4000-8000-000000000002',false,null),
  ('10000000-0000-4000-8000-000000000003',false,null);
insert into public.profiles values ('10000000-0000-4000-8000-000000000003','admin');
