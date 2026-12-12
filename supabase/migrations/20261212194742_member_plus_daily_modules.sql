-- Plus is a feature entitlement, not an administrative role or a purchase.
-- Keep profiles.role intact so member push audiences, testers and support are unchanged.
create table support_private.member_plus_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table support_private.member_plus_entitlements enable row level security;
revoke all on support_private.member_plus_entitlements from public, anon, authenticated;

create function public.member_plus_status()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from support_private.member_plus_entitlements e where e.user_id = auth.uid()
  );
$$;

create function public.daily_module_access()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until <= now())
      and (p.role in ('admin','test') or (p.role = 'user' and public.member_plus_status()))
  );
$$;

create function public.admin_read_member_plus(p_targets uuid[])
returns table(user_id uuid, member_plus boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  perform support_private.actor(true);
  if p_targets is null or cardinality(p_targets)>500 then
    raise exception 'member_plus_invalid' using errcode='22023';
  end if;
  return query select p.id,e.user_id is not null from public.profiles p
    join auth.users u on p.id=u.id
    left join support_private.member_plus_entitlements e on e.user_id=p.id
    where p.id=any(p_targets) and p.role='user' and not coalesce(u.is_anonymous,false)
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
end;
$$;

create function public.admin_set_member_plus(p_target uuid,p_expected boolean,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor_id uuid;
declare changed_count integer;
begin
  perform support_private.actor(true);
  perform pg_advisory_xact_lock(hashtextextended('travelbudget:member-roles',0));
  actor_id := support_private.actor(true);
  if p_target is null or p_target=actor_id then
    raise exception 'member_plus_invalid_target' using errcode='42501';
  end if;
  if p_expected is null or p_enabled is null or p_expected=p_enabled then
    raise exception 'member_plus_invalid' using errcode='22023';
  end if;
  perform 1 from public.profiles p join auth.users u on p.id=u.id
    where p.id=p_target and p.role='user' and not coalesce(u.is_anonymous,false)
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    for update of p;
  if not found then raise exception 'member_plus_refresh' using errcode='40001'; end if;

  if p_enabled then
    insert into support_private.member_plus_entitlements(user_id) values(p_target) on conflict do nothing;
  else
    delete from support_private.member_plus_entitlements where user_id=p_target;
  end if;
  get diagnostics changed_count = row_count;
  if changed_count <> 1 then raise exception 'member_plus_refresh' using errcode='40001'; end if;
  insert into support_private.member_role_changes(actor_id,target_id,previous_role,next_role)
    values(actor_id,p_target,case when p_expected then 'plus' else 'user' end,
      case when p_enabled then 'plus' else 'user' end);
  return p_enabled;
end;
$$;

revoke all on function public.member_plus_status(),public.daily_module_access(),
  public.admin_read_member_plus(uuid[]),public.admin_set_member_plus(uuid,boolean,boolean)
  from public,anon,authenticated;
grant execute on function public.member_plus_status(),public.daily_module_access(),
  public.admin_read_member_plus(uuid[]),public.admin_set_member_plus(uuid,boolean,boolean)
  to authenticated;
