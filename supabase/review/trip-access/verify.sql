\set ON_ERROR_STOP 1
\ir fixture.sql
\ir 001_trip_access.sql

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
insert into trip_groups values('10000000-0000-0000-0000-000000000001',auth.uid(),'Synthetic trip') returning id;
insert into trip_participants(trip_id,auth_user_id,role)
values ('10000000-0000-0000-0000-000000000001',auth.uid(),'owner')
on conflict (trip_id,auth_user_id) do update set trip_id=excluded.trip_id,auth_user_id=excluded.auth_user_id,role=excluded.role;
insert into trip_participants(trip_id,auth_user_id,role)
values ('10000000-0000-0000-0000-000000000001',auth.uid(),'owner')
on conflict (trip_id,auth_user_id) do update set trip_id=excluded.trip_id,auth_user_id=excluded.auth_user_id,role=excluded.role;
insert into trip_members(trip_id,auth_user_id,user_id,name)
values ('10000000-0000-0000-0000-000000000001',auth.uid(),auth.uid(),'Owner');
update trip_groups set name='Renamed synthetic trip';
insert into trip_members(id,trip_id,user_id,name,email)
values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',auth.uid(),'Member',' MEMBER@fixture.test ');
insert into trip_invites(token,trip_id,role,created_by,member_id,expires_at)
values ('fixture-member','10000000-0000-0000-0000-000000000001','member',auth.uid(),'20000000-0000-0000-0000-000000000001',now()+interval '1 day'),
       ('fixture-viewer','10000000-0000-0000-0000-000000000001','viewer',auth.uid(),null,now()+interval '1 day');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$begin
  if (select count(*) from trip_groups) <> 0 then raise exception 'Access before invitation'; end if;
  if (select count(*) from trip_pending_invites_for_current_user()) <> 1 then raise exception 'Missing addressed invitation'; end if;
end$$;
select * from accept_trip_invite('fixture-member');
do $$begin
  if (select count(*) from trip_groups) <> 1 then raise exception 'Member missing trip'; end if;
  if (select role from trip_participants) is distinct from 'member' then raise exception 'Incorrect member role'; end if;
  if (select count(*) from trip_members where auth_user_id=auth.uid()) <> 1 then raise exception 'Member link missing'; end if;
  if (select count(*) from trip_pending_invites_for_current_user()) <> 0 then raise exception 'Invite not consumed'; end if;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$begin
  if (select count(*) from trip_groups) <> 0 then raise exception 'Access before invitation'; end if;
  if (select count(*) from trip_pending_invites_for_current_user()) <> 0 then raise exception 'Unexpected invite'; end if;
end$$;
select trip_accept_invite('fixture-viewer');
do $$begin
  if (select role from trip_participants) is distinct from 'viewer' then raise exception 'Incorrect viewer role'; end if;
end$$;
reset role;
do $$begin
  if has_function_privilege('anon','public.accept_trip_invite(text)','EXECUTE') then
    raise exception 'Anonymous grant retained';
  end if;
  if (select count(*) from pg_policies where tablename='trip_participants' and permissive='RESTRICTIVE') <> 2 then
    raise exception 'Required restrictive policies missing';
  end if;
end$$;
-- Exercise ordinary recovery of a used invitation
-- against the fixed rules only, on fictitious rows and with the legacy entry.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$begin
  begin
    perform public.trip_accept_invite('fixture-member');
    raise exception 'Expected used invitation to be unavailable';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
