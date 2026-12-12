-- After support and member fixtures, the support/admin role and Plus migrations,
-- and the staged daily-entitlement-native-cutover.sql policy script.
insert into public.profiles(id,role) values
 ('10000000-0000-4000-8000-000000000001','user'),
 ('10000000-0000-4000-8000-000000000002','test');
insert into public.work_days(id,user_id) values
 (1,'10000000-0000-4000-8000-000000000001'),
 (2,'10000000-0000-4000-8000-000000000002');
insert into public.wallets(id,user_id) values
 (1,'10000000-0000-4000-8000-000000000001');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
  if public.daily_module_access() or public.member_plus_status() or exists(select 1 from public.work_days) then
    raise exception 'standard member saw Daily';
  end if;
  if not exists(select 1 from public.wallets) then raise exception 'finance access changed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
  if not public.daily_module_access() or (select count(*) from public.work_days)<>1 then
    raise exception 'tester lost access';
  end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ declare member uuid := '10000000-0000-4000-8000-000000000001'; begin
  if not public.daily_module_access() then raise exception 'admin lost access'; end if;
  if not public.admin_set_member_plus(member,false,true) then raise exception 'enable failed'; end if;
  if not exists(select 1 from public.admin_read_member_plus(array[member]) a where a.member_plus) then raise exception 'read failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
  if not public.daily_module_access() or not public.member_plus_status() then raise exception 'Plus lost access'; end if;
  if (select count(*) from public.work_days)<>1 then raise exception 'Daily ownership changed'; end if;
  insert into public.work_days values (3,auth.uid());
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ declare member uuid := '10000000-0000-4000-8000-000000000001'; begin
  if public.admin_set_member_plus(member,true,false) then raise exception 'revoke failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
  if public.daily_module_access() or exists(select 1 from public.work_days) then raise exception 'revoked access persisted'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.work_days)<>3
    or (select count(*) from support_private.member_role_changes)<>2
    or (select role from public.profiles where id='10000000-0000-4000-8000-000000000001')<>'user'
    then raise exception 'data, roles or audit invalid'; end if;
end $$;
