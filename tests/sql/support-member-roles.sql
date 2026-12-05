-- Isolated test: apply tickets fixture and both migrations. Before the role migration,
-- add deleted_at (timestamptz) to the synthetic auth.users table.
insert into public.profiles(id,role) values
 ('10000000-0000-4000-8000-000000000001','user'),
 ('10000000-0000-4000-8000-000000000002','test');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
  begin
    perform public.admin_member_role('10000000-0000-4000-8000-000000000003','admin','user');
    raise exception 'member demoted admin';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$
declare person uuid := '10000000-0000-4000-8000-000000000001';
declare tester uuid := '10000000-0000-4000-8000-000000000002';
begin
  begin
    perform public.admin_member_role(auth.uid(),'admin','user');
    raise exception 'self demotion accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_member_role(tester,'test','admin');
    raise exception 'tester promotion accepted';
  exception when invalid_parameter_value then null; end;
  if public.admin_member_role(person,'user','admin') <> 'admin' then raise exception 'promotion failed'; end if;
  if not exists(select 1 from public.admin_read_member_roles(array[person]) r where r.role='admin')
    then raise exception 'verification failed'; end if;
  begin
    perform public.admin_member_role(person,'user','admin');
    raise exception 'stale change accepted';
  exception when serialization_failure then null; end;
  if public.admin_member_role(person,'admin','user') <> 'user' then raise exception 'demotion failed'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from support_private.member_role_changes) <> 2 then raise exception 'invalid audit trail'; end if;
end $$;
