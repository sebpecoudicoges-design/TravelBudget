-- Authenticated support threads. No direct API access to rows, even for admins.
create schema support_private;
revoke all on schema support_private from public, anon, authenticated;

create table support_private.tickets (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'open' check (status in ('open','waiting_user','closed')),
  diagnostic text check (char_length(diagnostic) <= 640),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_owner_recent on support_private.tickets(owner_id, updated_at desc, id);
create index support_tickets_recent on support_private.tickets(updated_at desc, id);
create table support_private.messages (
  id uuid primary key,
  ticket_id uuid not null references support_private.tickets(id) on delete cascade,
  side text not null check (side in ('user','support')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index support_messages_thread on support_private.messages(ticket_id, created_at, id);
alter table support_private.tickets enable row level security;
alter table support_private.messages enable row level security;
revoke all on all tables in schema support_private from public, anon, authenticated;

create function support_private.actor(p_admin boolean default false) returns uuid
language plpgsql stable set search_path='' as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null or not exists (
    select 1 from auth.users u where u.id=actor_id and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=now())
  ) or (p_admin and not exists (
    select 1 from public.profiles p where p.id=actor_id and lower(p.role)='admin'
  )) then
    raise exception 'support_access_denied' using errcode='42501';
  end if;
  return actor_id;
end;
$$;

create function public.support_list_tickets(p_admin boolean default false,p_status text default null,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor_id uuid := support_private.actor(coalesce(p_admin,false));
begin
  p_admin := coalesce(p_admin,false);
  if p_offset is null or p_offset not between 0 and 100000 or (p_status is not null and p_status not in ('open','waiting_user','closed')) then
    raise exception 'support_bad_filter' using errcode='22023';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.updated_at desc,t.id) from (
    select q.id,q.status,q.created_at,q.updated_at,
      (select left(m.body,150) from support_private.messages m where m.ticket_id=q.id order by m.created_at,m.id limit 1) as summary
    from support_private.tickets q
    where (p_admin or q.owner_id=actor_id) and (p_status is null or q.status=p_status)
    order by q.updated_at desc,q.id offset p_offset limit 21
  ) t),'[]'::jsonb);
end;
$$;

create function public.support_create_ticket(p_id uuid,p_body text,p_diagnostic text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := support_private.actor();
  normalized text := btrim(coalesce(p_body,''));
  inserted uuid;
  existing_owner uuid;
begin
  if p_id is null or char_length(normalized) not between 1 and 2000 then
    raise exception 'support_invalid_message' using errcode='22023';
  end if;
  -- Accept the deliberately narrow diagnostics format, never arbitrary logs.
  if p_diagnostic is not null and (char_length(p_diagnostic)>640 or
    p_diagnostic !~ '^TravelBudget ([0-9]{1,3}([.][0-9]{1,6}){1,3}|unknown) · (web|web_mobile|web_desktop|android_app|ios_app|unknown)\nNetwork: (online|offline) · Offline mode: (on|off)\nPending actions: [0-9]{1,9} · Pending logs: [0-9]{1,9}(\n([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} UTC · )?(error|console[.]error|window[.]error|unhandledrejection|render|render_async|auth[.]error|supabase[.]fetch[.]error|fx_snapshot_update|fx_snapshot_exception) [(](error|warn|info)[)]){0,5}$') then
    raise exception 'support_invalid_diagnostic' using errcode='22023';
  end if;
  -- Serialize per author for throttling, and accept a safe retry of the same ticket.
  perform pg_advisory_xact_lock(hashtextextended('support:'||actor_id::text,0));
  select q.owner_id into existing_owner from support_private.tickets q where q.id=p_id;
  if found then
    if existing_owner=actor_id and exists (
      select 1 from support_private.messages m where m.ticket_id=p_id and m.id=p_id and m.body=normalized
    ) then return p_id; end if;
    raise exception 'support_request_conflict' using errcode='22023';
  end if;
  if (select count(*) from support_private.tickets q where q.owner_id=actor_id and q.created_at>now()-interval '24 hours') >= 10 then
    raise exception 'support_daily_limit' using errcode='P0001';
  end if;
  insert into support_private.tickets(id,owner_id,diagnostic) values (p_id,actor_id,p_diagnostic)
    on conflict (id) do nothing returning id into inserted;
  if inserted is null then raise exception 'support_request_conflict' using errcode='22023'; end if;
  insert into support_private.messages(id,ticket_id,side,body) values (p_id,p_id,'user',normalized);
  return p_id;
end;
$$;

create function public.support_read_ticket(p_id uuid,p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor_id uuid := support_private.actor(coalesce(p_admin,false));
begin
  return (select jsonb_build_object('id',q.id,'status',q.status,'created_at',q.created_at,'diagnostic',q.diagnostic,
    'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at,m.id) from (
      select r.side,r.body,r.created_at,r.id from support_private.messages r where r.ticket_id=q.id
        order by r.created_at desc,r.id desc limit 100
    ) m),'[]'::jsonb))
    from support_private.tickets q where q.id=p_id and (coalesce(p_admin,false) or q.owner_id=actor_id));
end;
$$;

create function public.support_reply(p_id uuid,p_message uuid,p_body text,p_admin boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := support_private.actor(coalesce(p_admin,false));
  state text;
  normalized text := btrim(coalesce(p_body,''));
  actor_side text := case when coalesce(p_admin,false) then 'support' else 'user' end;
begin
  if p_message is null or char_length(normalized) not between 1 and 2000 then
    raise exception 'support_invalid_message' using errcode='22023';
  end if;
  select q.status into state from support_private.tickets q where q.id=p_id
    and (coalesce(p_admin,false) or q.owner_id=actor_id) for update;
  if not found then raise exception 'support_access_denied' using errcode='42501'; end if;
  if exists (select 1 from support_private.messages m where m.id=p_message and m.ticket_id=p_id
      and m.side=actor_side and m.body=normalized) then return; end if;
  if state='closed' then raise exception 'support_ticket_closed' using errcode='22023'; end if;
  if (select count(*) from support_private.messages m where m.ticket_id=p_id and m.side=actor_side
      and m.created_at>now()-interval '1 hour') >= 25 then
    raise exception 'support_reply_limit' using errcode='P0001';
  end if;
  insert into support_private.messages(id,ticket_id,side,body) values (p_message,p_id,actor_side,normalized);
  update support_private.tickets set status=case when actor_side='support' then 'waiting_user' else 'open' end,
    updated_at=now() where id=p_id;
end;
$$;

create function public.support_set_status(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform support_private.actor(true);
  if p_status is null or p_status not in ('open','waiting_user','closed') then
    raise exception 'support_invalid_status' using errcode='22023';
  end if;
  update support_private.tickets set status=p_status,updated_at=now() where id=p_id;
  if not found then raise exception 'support_ticket_not_found' using errcode='22023'; end if;
end;
$$;

revoke all on all functions in schema support_private from public, anon, authenticated;
revoke all on function public.support_list_tickets(boolean,text,integer),public.support_create_ticket(uuid,text,text),
  public.support_read_ticket(uuid,boolean),public.support_reply(uuid,uuid,text,boolean),
  public.support_set_status(uuid,text) from public, anon, authenticated;
grant execute on function public.support_list_tickets(boolean,text,integer),public.support_create_ticket(uuid,text,text),
  public.support_read_ticket(uuid,boolean),public.support_reply(uuid,uuid,text,boolean),
  public.support_set_status(uuid,text) to authenticated;
