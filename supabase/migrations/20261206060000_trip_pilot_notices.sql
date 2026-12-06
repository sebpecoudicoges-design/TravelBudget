begin;
-- A private event is created only by a committed, authorized pilot operation.
-- No client can specify the recipient or the contents of a mobile push.
create schema trip_notice_private;
revoke all on schema trip_notice_private from public,anon,authenticated;
create table trip_notice_private.events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  expense_id uuid,
  invite_token text,
  recipient uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('payment_pending','payment_confirmed','payment_declined','dispute_open','dispute_agree','dispute_complete','dispute_disagree','dispute_withdraw','link_issue','invitation','joined')),
  event_key text not null unique,
  created_at timestamptz not null default now(),
  push_state text not null default 'pending' check (push_state in ('pending','claimed','sent','skipped','failed')),
  claimed_at timestamptz
);
alter table trip_notice_private.events enable row level security;
create index trip_notice_recipient on trip_notice_private.events(recipient,created_at desc);
create index trip_notice_queue on trip_notice_private.events(created_at) where push_state='pending';

create function trip_notice_private.capture()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_trip uuid;
  v_expense uuid;
  v_recipient uuid;
  v_kind text;
  v_key text;
  d trip_dispute_private.cases%rowtype;
begin
  if tg_table_schema='trip_payer_review_private' then
    if tg_op='UPDATE' then
      if new.status=old.status then return new; end if;
    end if;
    v_trip:=new.trip_id; v_expense:=new.expense_id;
    v_recipient:=case when new.status='pending' then new.payer_id else new.author_id end;
    v_kind:='payment_'||new.status; v_key:=v_kind||':'||new.expense_id::text;
  elsif tg_table_name='cases' then
    v_trip:=new.trip_id; v_expense:=new.expense_id; v_recipient:=new.payer_id;
    v_kind:='dispute_open'; v_key:=v_kind||':'||new.id::text;
  else
    select * into strict d from trip_dispute_private.cases where id=new.case_id;
    v_trip:=d.trip_id; v_expense:=d.expense_id;
    v_recipient:=case when new.actor_id=d.payer_id then d.claimant_id else d.payer_id end;
    v_kind:='dispute_'||new.action; v_key:=v_kind||':'||new.case_id::text||':'||new.request_id::text;
  end if;
  insert into trip_notice_private.events(trip_id,expense_id,recipient,kind,event_key)
  values(v_trip,v_expense,v_recipient,v_kind,v_key) on conflict(event_key) do nothing;
  return new;
end;
$$;
create trigger trip_payment_notice after insert or update of status on trip_payer_review_private.decisions
for each row execute function trip_notice_private.capture();
create trigger trip_dispute_open_notice after insert on trip_dispute_private.cases
for each row execute function trip_notice_private.capture();
create trigger trip_dispute_reply_notice after insert on trip_dispute_private.case_events
for each row execute function trip_notice_private.capture();

-- Invitations and joins already have an in-app UI. Queue their matching
-- Android alerts only for the two pilot accounts, never by an unverified email.
create function trip_notice_private.capture_invitation()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner_uid uuid; join_uid uuid; target uuid;
begin
  select g.user_id into owner_uid from public.trip_groups g
  where g.id=new.trip_id and lower(btrim(g.name))='pilote partage' and g.closed_at is null
    and exists(select 1 from trip_payer_review_private.pilot_accounts p where p.user_id=g.user_id);
  if owner_uid is null or new.member_id is null then return new; end if;
  if tg_op='INSERT' then
    if new.used_at is not null or new.expires_at<=now() or new.created_by<>owner_uid then return new; end if;
    select u.id into target from public.trip_members m
      join auth.users u on lower(btrim(u.email))=lower(btrim(m.email))
      join trip_payer_review_private.pilot_accounts a on a.user_id=u.id
      where m.id=new.member_id and m.trip_id=new.trip_id and m.auth_user_id is null
        and u.id<>owner_uid and u.email_confirmed_at is not null limit 1;
    if target is not null then
      insert into trip_notice_private.events(trip_id,invite_token,recipient,kind,event_key)
      values(new.trip_id,new.token,target,'invitation','invitation:'||new.trip_id::text||':'||target::text||':'||(now() at time zone 'UTC')::date::text)
      on conflict(event_key) do nothing;
    end if;
  elsif old.used_at is null and new.used_at is not null then
    select m.auth_user_id into join_uid from public.trip_members m
    join trip_payer_review_private.pilot_accounts a on a.user_id=m.auth_user_id
    where m.id=new.member_id and m.trip_id=new.trip_id;
    if join_uid is not null and join_uid<>owner_uid then
      insert into trip_notice_private.events(trip_id,recipient,kind,event_key)
      values(new.trip_id,owner_uid,'joined','joined:'||new.trip_id::text||':'||join_uid::text)
      on conflict(event_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function trip_notice_private.capture_invitation() from public,anon,authenticated;
create trigger trip_invitation_notice after insert on public.trip_invites
for each row execute function trip_notice_private.capture_invitation();
create constraint trigger trip_join_notice after update on public.trip_invites
deferrable initially deferred for each row when (old.used_at is null and new.used_at is not null)
execute function trip_notice_private.capture_invitation();

create function public.trip_pilot_notices_v1()
returns table(id uuid,trip_id uuid,expense_id uuid,kind text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select e.id,e.trip_id,e.expense_id,e.kind,e.created_at from trip_notice_private.events e
  where e.recipient=auth.uid() and e.created_at>now()-interval '30 days'
    and e.kind not in ('payment_pending','invitation','joined') -- these already have an in-app source
    and exists(select 1 from public.trip_participants p where p.trip_id=e.trip_id and p.auth_user_id=e.recipient)
  order by e.created_at desc,e.id desc limit 50
$$;
-- Recheck from the database before creating an alert. A browser's
-- incomplete snapshot is not evidence, and the only recipient is the caller.
create function public.trip_report_own_link_issue_v1(p_trip_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); issue uuid;
begin
  if uid is null or not coalesce(public.trip_web_pilot_available_v2(p_trip_id),false) then return; end if;
  select e.id into issue from public.trip_expenses e where e.trip_id=p_trip_id and (
    (e.transaction_id is not null and exists(
      select 1 from public.trip_members m where m.id=e.paid_by_member_id and m.trip_id=e.trip_id and m.auth_user_id=uid
    ) and not exists(
      select 1 from public.transactions x where x.id=e.transaction_id and x.user_id=uid and x.trip_expense_id=e.id
    )) or exists(
      select 1 from public.trip_expense_budget_links l where l.trip_id=e.trip_id and l.expense_id=e.id
        and l.user_id=uid and l.transaction_id is not null and not exists(
          select 1 from public.transactions x where x.id=l.transaction_id and x.user_id=uid
        )
    ) or exists(
      select 1 from public.transactions x where x.user_id=uid and x.trip_expense_id=e.id
        and x.id is distinct from e.transaction_id and not exists(
          select 1 from public.trip_expense_budget_links l where l.expense_id=e.id and l.transaction_id=x.id and l.user_id=uid
        )
    )
  ) order by e.id limit 1;
  if issue is not null then
    insert into trip_notice_private.events(trip_id,expense_id,recipient,kind,event_key)
    values(p_trip_id,issue,uid,'link_issue','link_issue:'||p_trip_id::text||':'||uid::text||':'||(now() at time zone 'UTC')::date::text)
    on conflict(event_key) do nothing;
  end if;
end;
$$;
revoke all on function public.trip_report_own_link_issue_v1(uuid) from public,anon,authenticated;
grant execute on function public.trip_report_own_link_issue_v1(uuid) to authenticated;

create function public.claim_trip_pilot_push_v1()
returns table(id uuid,user_id uuid,kind text)
language sql security definer set search_path='' as $$
  with eligible as (
    select e.id from trip_notice_private.events e join auth.users u on u.id=e.recipient
    where e.push_state='pending' and e.created_at>now()-interval '24 hours'
      and (u.banned_until is null or u.banned_until<=now())
      and (
        (e.kind<>'invitation' and exists(select 1 from public.trip_participants p where p.trip_id=e.trip_id and p.auth_user_id=e.recipient))
        or (e.kind='invitation' and u.email_confirmed_at is not null and exists(
          select 1 from public.trip_invites i join public.trip_members m on m.id=i.member_id and m.trip_id=i.trip_id
          where i.token=e.invite_token and i.trip_id=e.trip_id and i.used_at is null and i.expires_at>now()
            and m.auth_user_id is null and lower(btrim(m.email))=lower(btrim(u.email))
        ))
      )
      and (e.kind<>'payment_pending' or exists(select 1 from trip_payer_review_private.decisions d
        where d.expense_id=e.expense_id and d.status='pending'))
    order by e.created_at,e.id limit 5 for update of e skip locked
  )
  update trip_notice_private.events e set push_state='claimed',claimed_at=now()
  from eligible where eligible.id=e.id returning e.id,e.recipient,e.kind
$$;
create function public.finish_trip_pilot_push_v1(p_id uuid,p_outcome text)
returns void language sql security definer set search_path='' as $$
  update trip_notice_private.events set push_state=p_outcome
  where id=p_id and push_state='claimed' and p_outcome in ('sent','skipped','failed')
$$;
revoke all on function trip_notice_private.capture(),public.trip_pilot_notices_v1(),
  public.claim_trip_pilot_push_v1(),public.finish_trip_pilot_push_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.trip_pilot_notices_v1() to authenticated;
grant execute on function public.claim_trip_pilot_push_v1(),public.finish_trip_pilot_push_v1(uuid,text) to service_role;
commit;
