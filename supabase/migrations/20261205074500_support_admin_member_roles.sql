-- Administrator role changes are serialized and accept only the expected role.
create table support_private.member_role_changes (
  id bigint generated always as identity primary key,
  actor_id uuid not null, target_id uuid not null,
  previous_role text not null, next_role text not null,
  changed_at timestamptz not null default now()
);
alter table support_private.member_role_changes enable row level security;
revoke all on support_private.member_role_changes from public, anon, authenticated;

create function public.admin_read_member_roles(p_targets uuid[])
returns table(user_id uuid, role text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform support_private.actor(true);
  if p_targets is null or cardinality(p_targets)>500 then
    raise exception 'member_role_invalid' using errcode='22023';
  end if;
  return query select p.id,p.role::text from public.profiles p join auth.users u on p.id=u.id
    where p.id=any(p_targets) and not coalesce(u.is_anonymous,false)
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
end;
$$;

create function public.admin_member_role(p_target uuid, p_expected text, p_next text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid;
declare old_role text;
begin
  -- Reject unauthorized traffic before taking the lock, then re-check after waiting.
  perform support_private.actor(true);
  perform pg_advisory_xact_lock(hashtextextended('travelbudget:member-roles',0));
  actor := support_private.actor(true);
  if p_target is null or actor=p_target then
    raise exception 'member_role_self' using errcode='42501';
  end if;
  if p_expected is null or p_next is null or p_expected not in ('user','admin')
    or p_next not in ('user','admin') or p_expected=p_next then
    raise exception 'member_role_invalid' using errcode='22023';
  end if;
  -- A distinct active admin (the actor) remains during every demotion.
  select p.role into old_role from public.profiles p join auth.users u on p.id=u.id
    where p.id=p_target and not coalesce(u.is_anonymous,false) and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
    for update of p;
  if old_role is distinct from p_expected then
    raise exception 'member_role_refresh' using errcode='40001';
  end if;
  update public.profiles p set role=p_next where p.id=p_target;
  insert into support_private.member_role_changes(actor_id,target_id,previous_role,next_role)
    values(actor,p_target,old_role,p_next);
  return p_next;
end;
$$;

revoke all on function public.admin_read_member_roles(uuid[]),public.admin_member_role(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.admin_read_member_roles(uuid[]),public.admin_member_role(uuid,text,text) to authenticated;
