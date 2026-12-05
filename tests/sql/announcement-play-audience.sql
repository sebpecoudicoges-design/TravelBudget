-- Isolated only: use setup before "-- migrate here" in admin-announcements-android.sql,
-- then apply mobile campaigns, admin announcements, and announcement Play-audience migrations.
update public.profiles set role='test' where id='00000000-0000-0000-0000-000000000002';
update public.settings set notification_prefs='{"announcementAndroid":true}' where user_id='00000000-0000-0000-0000-000000000002';
update public.mobile_push_tokens set installation_source='google_play' where id in (1,3);
update public.mobile_push_tokens set installation_source='other' where id=2;
insert into public.mobile_push_tokens(user_id,platform,installation_source,revoked_at)
values ('00000000-0000-0000-0000-000000000003','android','other',null);
update announcement_private.push_gate set mode='self';

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
 if public.admin_preview_announcement('test') <> '{"in_app":1,"android":1,"android_available":true}'::jsonb then raise exception 'test eligibility'; end if;
 if public.admin_preview_announcement('members')->>'android_available' <> 'false' then raise exception 'self gate bypassed'; end if;
end $$;
reset role;

update announcement_private.push_gate set mode='all';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
 if public.admin_preview_announcement('members') <> '{"in_app":1,"android":0,"android_available":true}'::jsonb
   then raise exception 'sideload should not be eligible'; end if;
 if public.admin_preview_announcement('testers') <> '{"in_app":1,"android":1,"android_available":true}'::jsonb
   then raise exception 'tester eligibility'; end if;
 if public.admin_preview_announcement('all')->>'android' <> '2' then raise exception 'device overcount'; end if;
 perform public.admin_publish_announcement('11111111-0000-0000-0000-000000000010','testers','Title','Body','','','',true,1,1);
end $$;
reset role;

set role service_role;
do $$ begin
 if (select count(*) from public.claim_announcement_push_batch()) <> 1 then raise exception 'tester not queued exactly once'; end if;
end $$;
reset role;
update public.settings set notification_prefs='{"announcementAndroid":false}' where user_id='00000000-0000-0000-0000-000000000002';
set role service_role;
do $$ begin
 if public.begin_announcement_push('11111111-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002') then
   raise exception 'opt-out after enqueue must suppress delivery';
 end if;
end $$;
reset role;
