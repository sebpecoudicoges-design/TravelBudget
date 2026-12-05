-- Isolated only. Use the setup portion of admin-announcements-android.sql and add
-- auth.users.deleted_at timestamptz. Apply the campaign, Android, Play audience
-- and recipient detail migrations, then run announcement-play-audience.sql first.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
  if not exists (select 1 from public.get_my_announcement('11111111-0000-0000-0000-000000000010') where title='Title')
    then raise exception 'recipient cannot open exact announcement'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
  if exists (select 1 from public.get_my_announcement('11111111-0000-0000-0000-000000000010'))
    then raise exception 'nonrecipient could read announcement'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform public.get_my_announcement('11111111-0000-0000-0000-000000000010');
    raise exception 'anonymous could read announcement';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.mobile_notification_campaigns set status='archived' where id='11111111-0000-0000-0000-000000000010';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
  if exists (select 1 from public.get_my_announcement('11111111-0000-0000-0000-000000000010'))
    then raise exception 'archived announcement still available'; end if;
end $$;
reset role;
