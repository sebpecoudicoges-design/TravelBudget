-- Review candidate only. Not in the automatic migrations directory.
begin;
create schema if not exists trip_access_private;
revoke all on schema trip_access_private from public, anon, authenticated;
grant usage on schema trip_access_private to authenticated;

create or replace function trip_access_private.owns_trip(p_trip_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_groups g
     where g.id = p_trip_id and g.user_id = auth.uid());
$$;
revoke all on function trip_access_private.owns_trip(uuid) from public, anon, authenticated;
grant execute on function trip_access_private.owns_trip(uuid) to authenticated;

-- Keep existing SELECT/leave behavior separate from direct admission.
drop policy if exists trip_participants_write_own on public.trip_participants;
drop policy if exists trip_participants_insert_self on public.trip_participants;
create policy trip_participants_bootstrap_owner_insert on public.trip_participants
for insert to authenticated with check (
  auth_user_id = (select auth.uid()) and role = 'owner'
  and trip_access_private.owns_trip(trip_id)
);
-- Restrictive checks still apply if another permissive browser policy is added.
create policy trip_participants_bootstrap_owner_insert_guard on public.trip_participants
as restrictive for insert to authenticated with check (
  auth_user_id = (select auth.uid()) and role = 'owner'
  and trip_access_private.owns_trip(trip_id)
);
-- Installed clients still upsert the canonical owner during creation.
create policy trip_participants_bootstrap_owner_retry on public.trip_participants
for update to authenticated
using (auth_user_id = (select auth.uid()) and role = 'owner' and trip_access_private.owns_trip(trip_id))
with check (auth_user_id = (select auth.uid()) and role = 'owner' and trip_access_private.owns_trip(trip_id));
create policy trip_participants_bootstrap_owner_retry_guard on public.trip_participants
as restrictive for update to authenticated
using (auth_user_id = (select auth.uid()) and role = 'owner' and trip_access_private.owns_trip(trip_id))
with check (auth_user_id = (select auth.uid()) and role = 'owner' and trip_access_private.owns_trip(trip_id));

create function trip_access_private.keep_trip_authority_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_table_name = 'trip_participants' and new is distinct from old then
      raise exception using errcode = '42501', message = 'Trip participant authority is immutable';
    end if;
    if tg_table_name = 'trip_groups' then
      if new.id is distinct from old.id or new.user_id is distinct from old.user_id then
        raise exception using errcode = '42501', message = 'Trip ownership is immutable';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function trip_access_private.keep_trip_authority_immutable() from public, anon, authenticated;
create trigger trip_participants_authority_guard before update on public.trip_participants
for each row execute function trip_access_private.keep_trip_authority_immutable();
create trigger trip_groups_authority_guard before update on public.trip_groups
for each row execute function trip_access_private.keep_trip_authority_immutable();

-- A display member is not an access credential. Only the canonical owner can
-- create their own linked display row through the installed client.
create policy trip_members_browser_insert_guard on public.trip_members
as restrictive for insert to authenticated with check (
  public.trip_role(trip_id) in ('owner','member')
  and (auth_user_id is null or (
    auth_user_id = (select auth.uid()) and user_id = (select auth.uid())
    and trip_access_private.owns_trip(trip_id)
  ))
);
create policy trip_members_browser_update_guard on public.trip_members
as restrictive for update to authenticated
using (public.trip_role(trip_id) in ('owner','member'))
with check (public.trip_role(trip_id) in ('owner','member'));
create policy trip_members_browser_delete_guard on public.trip_members
as restrictive for delete to authenticated
using (public.trip_role(trip_id) in ('owner','member'));

create function trip_access_private.guard_member_link()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and (
    new.id is distinct from old.id or new.trip_id is distinct from old.trip_id
    or new.user_id is distinct from old.user_id or new.auth_user_id is distinct from old.auth_user_id
  ) then
    raise exception using errcode='42501', message='Trip member identity is immutable';
  end if;
  return new;
end;
$$;
revoke all on function trip_access_private.guard_member_link() from public, anon, authenticated;
create trigger trip_members_link_guard before update on public.trip_members
for each row execute function trip_access_private.guard_member_link();

create policy trip_invites_canonical_owner_insert_guard on public.trip_invites
as restrictive for insert to authenticated with check (
  created_by=(select auth.uid()) and trip_access_private.owns_trip(trip_id)
);

-- Pin the email at issuance rather than relying on an editable display row.
-- Snapshot only still-pending invitations; do not rewrite joined members.
alter table public.trip_invites add column recipient_email text;
update public.trip_invites i set recipient_email=nullif(lower(btrim(m.email)), '')
  from public.trip_members m
  where i.member_id=m.id and i.trip_id=m.trip_id and i.used_at is null and i.expires_at>now();

create function trip_access_private.pin_invite_recipient()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if current_user in ('anon','authenticated') and new is distinct from old then
      raise exception using errcode='42501', message='Revoke and reissue the invitation to edit it';
    end if;
    return new;
  end if;
  if new.role not in ('member','viewer') or new.used_at is not null then
    raise exception using errcode='42501', message='Invalid invitation scope';
  end if;
  new.recipient_email := null;
  if new.member_id is not null then
    select nullif(lower(btrim(m.email)), '') into new.recipient_email
      from public.trip_members m where m.trip_id=new.trip_id and m.id=new.member_id
      and m.auth_user_id is null;
    if not found then raise exception using errcode='42501', message='Invalid invite member'; end if;
  end if;
  return new;
end;
$$;
revoke all on function trip_access_private.pin_invite_recipient() from public, anon, authenticated;
create trigger trip_invites_recipient_guard before insert or update on public.trip_invites
for each row execute function trip_access_private.pin_invite_recipient();

-- Keep both client RPC signatures. The legacy RPC already forwards to this one.
create or replace function public.accept_trip_invite(p_token text)
returns table (trip_id uuid, member_id uuid, role text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.trip_invites%rowtype;
  v_slot public.trip_members%rowtype;
  v_member_id uuid;
  v_role text;
  v_email text;
begin
  if v_uid is null then raise exception using errcode='42501', message='Authentication required'; end if;
  select i.* into v_inv from public.trip_invites i where i.token=p_token for update;
  if not found or v_inv.used_at is not null or v_inv.expires_at <= now()
      or v_inv.role not in ('member','viewer') then
    raise exception using errcode='42501', message='Invitation unavailable';
  end if;
  if not exists (select 1 from public.trip_groups g where g.id=v_inv.trip_id and g.user_id=v_inv.created_by) then
    raise exception using errcode='42501', message='Invitation unavailable';
  end if;

  select nullif(lower(btrim(u.email)), '') into v_email
    from auth.users u where u.id=v_uid and u.email_confirmed_at is not null;
  if v_inv.recipient_email is not null and v_inv.recipient_email is distinct from v_email then
    raise exception using errcode='42501', message='Invitation unavailable';
  end if;
  if v_inv.member_id is not null then
    select m.* into v_slot from public.trip_members m
      where m.id=v_inv.member_id and m.trip_id=v_inv.trip_id for update;
    if not found
      or (v_slot.auth_user_id is not null and v_slot.auth_user_id is distinct from v_uid) then
      raise exception using errcode='42501', message='Invitation unavailable';
    end if;
  end if;

  insert into public.trip_participants as p (trip_id,auth_user_id,role)
  values (v_inv.trip_id,v_uid,v_inv.role)
  on conflict on constraint trip_participants_pkey do update
     set role=case when p.role='owner' then 'owner'
                   when p.role='member' or excluded.role='member' then 'member'
                   else 'viewer' end
  returning p.role into v_role;

  if v_inv.member_id is not null then
    update public.trip_members m set auth_user_id=v_uid,user_id=v_uid,
      email=coalesce(v_email,m.email),is_me=false where m.id=v_slot.id
    returning m.id into v_member_id;
  else
    insert into public.trip_members as m (trip_id,auth_user_id,user_id,name,email,is_me)
    values (v_inv.trip_id,v_uid,v_uid,coalesce(v_email,'Participant'),v_email,false)
    on conflict on constraint trip_members_trip_auth_user_key
    do update set email=coalesce(excluded.email,m.email)
    returning m.id into v_member_id;
  end if;
  update public.trip_invites i set used_at=now() where i.token=v_inv.token;
  return query select v_inv.trip_id,v_member_id,v_role;
end;
$$;
revoke execute on function public.accept_trip_invite(text), public.trip_accept_invite(text) from public, anon;
grant execute on function public.accept_trip_invite(text), public.trip_accept_invite(text) to authenticated, service_role;
-- The inbox and acceptance must use the same verified address.
create or replace function public.trip_pending_invites_for_current_user()
returns table(token text, trip_id uuid, trip_name text, member_id uuid, member_name text,
  role text, inviter_email text, inviter_name text, expires_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with candidates as (
    select i.token, i.trip_id, g.name as trip_name, m.id as member_id,
      m.name as member_name, i.role, coalesce(u.email, '')::text as inviter_email,
      i.expires_at, i.created_at,
      row_number() over (partition by i.trip_id,i.member_id order by i.created_at desc,i.token) as rn
    from auth.users me
    join public.trip_invites i on i.recipient_email = lower(btrim(me.email))
    join public.trip_members m on m.id=i.member_id and m.trip_id=i.trip_id
    join public.trip_groups g on g.id=i.trip_id
    left join auth.users u on u.id=i.created_by
    where me.id=auth.uid() and me.email_confirmed_at is not null
      and i.used_at is null and i.expires_at>now() and i.role in ('member','viewer')
      and (m.auth_user_id is null or m.auth_user_id=me.id)
      and g.user_id=i.created_by
      and not exists (select 1 from public.trip_participants p
        where p.trip_id=i.trip_id and p.auth_user_id=me.id)
  )
  select c.token,c.trip_id,c.trip_name,c.member_id,c.member_name,c.role,
    c.inviter_email,coalesce(nullif(c.inviter_email,''),'What''s Left'),c.expires_at,c.created_at
  from candidates c where c.rn=1 order by c.created_at desc;
$$;
revoke execute on function public.trip_pending_invites_for_current_user() from public, anon;
grant execute on function public.trip_pending_invites_for_current_user() to authenticated, service_role;
commit;
