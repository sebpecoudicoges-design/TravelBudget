-- One atomic, RLS-checked operation: no notification if adding the invitation fails.
begin;
create function public.trip_add_member_with_invite_v1(p_trip_id uuid,p_name text,p_email text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  uid uuid:=auth.uid();
  mid uuid;
  mail text:=lower(btrim(p_email));
  label text:=btrim(p_name);
begin
  if uid is null or p_trip_id is null or label is null or length(label) not between 1 and 120
     or mail is null or length(mail)>254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using errcode='22023', message='Nom ou adresse e-mail invalide';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_trip_id::text||':'||mail,0));
  if not exists(select 1 from public.trip_groups g where g.id=p_trip_id and g.user_id=uid and g.closed_at is null) then
    raise exception using errcode='42501', message='Seul le propriétaire du partage peut inviter par e-mail';
  end if;
  select m.id into mid from public.trip_members m
  where m.trip_id=p_trip_id and lower(btrim(m.email))=mail
  order by m.created_at,m.id limit 1;
  if mid is not null and exists(select 1 from public.trip_members m
    where m.id=mid and m.auth_user_id is not null) then
    raise exception using errcode='23505', message='Ce participant a déjà rejoint le partage';
  end if;
  if mid is null then
    insert into public.trip_members(trip_id,user_id,name,email,is_me,auth_user_id)
    values(p_trip_id,uid,label,mail,false,null)
    returning id into mid;
  end if;
  if not exists(select 1 from public.trip_invites i where i.trip_id=p_trip_id and i.member_id=mid
     and i.used_at is null and i.expires_at>now()) then
    insert into public.trip_invites(token,trip_id,member_id,role,created_by,expires_at)
    values(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),
      p_trip_id,mid,'member',uid,now()+interval '14 days');
  end if;
  return mid;
end;
$$;
revoke all on function public.trip_add_member_with_invite_v1(uuid,text,text) from public,anon,authenticated;
grant execute on function public.trip_add_member_with_invite_v1(uuid,text,text) to authenticated;

-- Return only successful in-app joins from Trips the caller still shares.
-- No token, email, or other private account information leaves this function.
create function public.trip_joined_notices_v1()
returns table(member_id uuid,trip_id uuid,member_name text,trip_name text,joined_at timestamptz)
language sql stable security definer set search_path='' as $$
  select m.id,m.trip_id,m.name,g.name,max(i.used_at) as joined_at
  from public.trip_invites i
  join public.trip_members m on m.id=i.member_id and m.trip_id=i.trip_id
  join public.trip_groups g on g.id=m.trip_id
  where auth.uid() is not null and m.auth_user_id<>auth.uid()
    and i.used_at>=now()-interval '30 days' and (g.user_id=auth.uid() or exists(
      select 1 from public.trip_participants p where p.trip_id=m.trip_id and p.auth_user_id=auth.uid()
    )) and exists(select 1 from public.trip_participants p where p.trip_id=m.trip_id and p.auth_user_id=m.auth_user_id)
  group by m.id,m.trip_id,m.name,g.name
  order by max(i.used_at) desc,m.id
  limit 40
$$;
revoke all on function public.trip_joined_notices_v1() from public,anon,authenticated;
grant execute on function public.trip_joined_notices_v1() to authenticated;
commit;
