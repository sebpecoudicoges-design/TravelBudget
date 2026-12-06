begin;
-- Calling users can change only their own bound display name in an open
-- Partage they have actually joined. Never update profile or invite metadata.
create function public.trip_rename_own_member_v1(p_trip_id uuid,p_member_id uuid,p_name text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); label text:=btrim(p_name);
begin
  if uid is null or label is null or length(label) not between 1 and 120 then
    return false;
  end if;
  update public.trip_members m set name=label
  where m.id=p_member_id and m.trip_id=p_trip_id and m.auth_user_id=uid
    and exists(select 1 from public.trip_groups g where g.id=m.trip_id and g.closed_at is null
      and (g.user_id=uid or exists(select 1 from public.trip_participants p
        where p.trip_id=g.id and p.auth_user_id=uid and p.role in ('owner','member','viewer'))));
  return found;
end;
$$;
revoke all on function public.trip_rename_own_member_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.trip_rename_own_member_v1(uuid,uuid,text) to authenticated;
commit;
