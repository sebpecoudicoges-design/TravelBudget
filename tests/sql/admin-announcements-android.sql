-- Only in a disposable database. Set up here, then apply campaigns and announcement migrations at the marker.
create schema auth;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table auth.users (id uuid primary key,is_anonymous boolean default false,banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table public.profiles (id uuid primary key references auth.users(id),role text);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
create policy profile_own on public.profiles for select to authenticated using (id=auth.uid());
create table public.settings (user_id uuid primary key references auth.users(id),notification_prefs jsonb);
create table public.mobile_push_tokens (id bigint generated always as identity,user_id uuid references auth.users(id),platform text,revoked_at timestamptz);
insert into auth.users values
 ('00000000-0000-0000-0000-000000000001',false,null),
 ('00000000-0000-0000-0000-000000000002',false,null),
 ('00000000-0000-0000-0000-000000000003',false,null),
 ('00000000-0000-0000-0000-000000000004',true,null),
 ('00000000-0000-0000-0000-000000000005',false,'2100-01-01');
insert into public.profiles select id,case when id::text like '%1' or id::text like '%2' then 'admin' else 'member' end from auth.users;
insert into public.settings values
 ('00000000-0000-0000-0000-000000000001','{"announcementAndroid":true}'),
 ('00000000-0000-0000-0000-000000000002','{"announcementAndroid":true,"serverPush":false}'),
 ('00000000-0000-0000-0000-000000000003','{"announcementAndroid":true}');
insert into public.mobile_push_tokens(user_id,platform,revoked_at) values
 ('00000000-0000-0000-0000-000000000001','android',null),
 ('00000000-0000-0000-0000-000000000001','android',null),
 ('00000000-0000-0000-0000-000000000002','android',null),
 ('00000000-0000-0000-0000-000000000003','android',now()),
 ('00000000-0000-0000-0000-000000000003','ios',null);

-- migrate here
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$
begin
 if public.admin_preview_announcement('all') <> '{"in_app":3,"android":0,"android_available":false}'::jsonb then raise exception 'closed gate'; end if;
 begin
  perform public.admin_publish_announcement('11111111-0000-0000-0000-000000000001','all','Title','Body','','','',true,3,0);
  raise exception 'push gate bypassed';
 exception when insufficient_privilege then null; end;
 begin
  perform * from public.claim_announcement_push_batch();
  raise exception 'admin can use internal queue consumer';
 exception when insufficient_privilege then null; end;
end; $$;

reset role;
update announcement_private.push_gate set mode='self';
set role authenticated;
do $$
declare id uuid:='11111111-0000-0000-0000-000000000001';
declare result jsonb;
begin
 if public.admin_preview_announcement('all') <> '{"in_app":3,"android":0,"android_available":false}'::jsonb
 or public.admin_preview_announcement('test') <> '{"in_app":1,"android":1,"android_available":true}'::jsonb then
  raise exception 'self gate or per-account count incorrect';
 end if;
 begin
  perform public.admin_publish_announcement(id,'test','Title','Body','','https://admin@example.test/','Open',true,1,1);
  raise exception 'userinfo link accepted';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.admin_publish_announcement(id,'test','Title','Body','','','',true,1,0);
  raise exception 'stale eligibility accepted';
 exception when invalid_parameter_value then if sqlerrm<>'announcement_audience_changed' then raise; end if; end;
 result:=public.admin_publish_announcement(id,'test','Title','Body','📣','https://example.test/','Open',true,1,1);
 if result->>'android_queued'<>'1' or result<>public.admin_publish_announcement(id,'test','Title','Body','📣','https://example.test/','Open',true,1,1) then
  raise exception 'idempotent retry incorrect';
 end if;
 begin
  update public.mobile_notification_campaigns set title='changed' where mobile_notification_campaigns.id='11111111-0000-0000-0000-000000000001';
  raise exception 'unreviewed edit allowed';
 exception when insufficient_privilege then null; end;
 if (select count(*) from public.list_my_announcements())<>1 then raise exception 'test audience missing'; end if;
end; $$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
 if exists(select 1 from public.list_my_announcements()) then raise exception 'test visible to another admin'; end if;
end; $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
 if exists(select 1 from public.list_my_announcements()) then raise exception 'test visible to member'; end if;
 begin
  perform public.admin_preview_announcement('all');
  raise exception 'member can preview';
 exception when insufficient_privilege then null; end;
end; $$;

reset role;
set role service_role;
do $$
declare item record;
begin
 select * into item from public.claim_announcement_push_batch();
 if item.user_id::text is distinct from '00000000-0000-0000-0000-000000000001' then raise exception 'wrong push recipient'; end if;
 if exists(select 1 from public.claim_announcement_push_batch()) then raise exception 'claim replay duplicated'; end if;
 if public.begin_announcement_push(item.campaign_id,'00000000-0000-0000-0000-000000000002') then raise exception 'sender can use another recipient'; end if;
 if not public.begin_announcement_push(item.campaign_id,item.user_id) then raise exception 'sender could not consume matching claim'; end if;
 if public.begin_announcement_push(item.campaign_id,item.user_id) then raise exception 'claim can be consumed twice'; end if;
 if not public.finish_announcement_push(item.campaign_id,item.user_id,'uncertain') then raise exception 'finish not recorded'; end if;
 if public.finish_announcement_push(item.campaign_id,item.user_id,'sent') then raise exception 'terminal outcome rewritten'; end if;
 if exists(select 1 from public.claim_announcement_push_batch()) then raise exception 'uncertain result retried'; end if;
end; $$;
reset role;

update announcement_private.push_gate set mode='all';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
 if public.admin_preview_announcement('all') <> '{"in_app":3,"android":1,"android_available":true}'::jsonb then raise exception 'active token/privacy filters failed'; end if;
 perform public.admin_publish_announcement('11111111-0000-0000-0000-000000000002','all','Everywhere','Queued body','','','',true,3,1);
 update public.mobile_notification_campaigns set status='archived' where id='11111111-0000-0000-0000-000000000002';
end; $$;
reset role;
set role service_role;
do $$ begin
 if exists(select 1 from public.claim_announcement_push_batch()) then raise exception 'archived campaign dispatched'; end if;
end; $$;
