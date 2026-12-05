-- Return a single announcement for a notification tap, even if older than the recent feed.
create function public.get_my_announcement(p_id uuid)
returns table(id uuid,title text,body text,emoji text,link_url text,link_label text,published_at timestamptz)
language sql stable security definer set search_path='' as $$
  select c.id,c.title,c.body,c.payload->>'emoji',c.payload->>'link_url',c.payload->>'link_label',c.sent_at
  from announcement_private.recipients r
  join public.mobile_notification_campaigns c on c.id=r.campaign_id
  join public.profiles p on p.id=r.user_id
  join auth.users u on u.id=r.user_id
  where c.id=p_id and r.user_id=(select auth.uid()) and c.status='sent'
    and c.payload->>'channel'='announcement' and not coalesce(u.is_anonymous,false)
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    and (c.target<>'test' or lower(p.role)='admin')
    and exists(select 1 from announcement_private.audience(c.target,c.created_by) a where a.user_id=r.user_id);
$$;
revoke all on function public.get_my_announcement(uuid) from public, anon, authenticated;
grant execute on function public.get_my_announcement(uuid) to authenticated;
