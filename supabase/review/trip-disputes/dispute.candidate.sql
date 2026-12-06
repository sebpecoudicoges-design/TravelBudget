-- Local review only, after trip-payer/decision.candidate.sql. No ledger writes.
begin;
create schema trip_dispute_private;
revoke all on schema trip_dispute_private from public,anon,authenticated;
create table trip_dispute_private.settings (
  singleton boolean primary key check(singleton),
  accepting_new boolean not null default false
);
insert into trip_dispute_private.settings(singleton) values(true);

create table trip_dispute_private.cases (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  expense_id uuid not null,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  status text not null default 'open' check(status in ('open','correction_needed','corrected','disagreed','withdrawn')),
  reason text not null check(length(reason) between 1 and 500),
  share_amount numeric not null check(share_amount>0),
  currency text not null,
  expense_label text not null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(claimant_id,request_id),
  check(claimant_id<>payer_id)
);
create table trip_dispute_private.case_events (
  case_id uuid not null references trip_dispute_private.cases(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  action text not null check(action in ('agree','complete','disagree','withdraw')),
  result text not null check(result in ('correction_needed','corrected','disagreed','withdrawn')),
  created_at timestamptz not null default now(),
  primary key(case_id,request_id)
);
alter table trip_dispute_private.case_events enable row level security;
create unique index trip_open_dispute_per_claimant on trip_dispute_private.cases(expense_id,claimant_id)
where status in ('open','correction_needed');
alter table trip_dispute_private.cases enable row level security;

create function public.trip_open_share_dispute_v1(p_expense_id uuid,p_request_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid:=auth.uid();
  v_exp public.trip_expenses%rowtype;
  v_case trip_dispute_private.cases%rowtype;
  v_payer uuid;
  v_share numeric;
  v_reason text:=btrim(p_reason);
  v_id uuid;
begin
  if v_uid is null or p_expense_id is null or p_request_id is null
     or v_reason is null or length(v_reason) not between 1 and 500 then
    raise exception using errcode='22023',message='A reason of 1 to 500 characters is required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('trip-dispute:'||v_uid::text||':'||p_request_id::text,0));
  select d.* into v_case from trip_dispute_private.cases d
   where d.claimant_id=v_uid and d.request_id=p_request_id;
  if found then
    if v_case.expense_id<>p_expense_id or v_case.reason<>v_reason
      or not exists(select 1 from public.trip_participants p where p.trip_id=v_case.trip_id
        and p.auth_user_id=v_uid and p.role in ('owner','member')) then
      raise exception using errcode='42501',message='Dispute request unavailable';
    end if;
    return v_case.id;
  end if;
  if not exists(select 1 from trip_dispute_private.settings s where s.singleton and s.accepting_new) then
    raise exception using errcode='42501',message='Disputes are not enabled';
  end if;
  select e.* into v_exp from public.trip_expenses e
    join public.trip_groups g on g.id=e.trip_id and g.closed_at is null
    where e.id=p_expense_id and e.kind='expense' and exists (
      select 1 from public.trip_participants p where p.trip_id=e.trip_id
        and p.auth_user_id=v_uid and p.role in ('owner','member')
    ) for share of e,g;
  if not found or exists(select 1 from trip_payer_review_private.decisions d
    where d.expense_id=p_expense_id and d.status<>'confirmed') then
    raise exception using errcode='42501',message='Only a confirmed expense in an open trip can be disputed';
  end if;
  select m.auth_user_id into v_payer from public.trip_members m
    where m.id=v_exp.paid_by_member_id and m.trip_id=v_exp.trip_id;
  select s.share_amount into v_share from public.trip_expense_shares s
    join public.trip_members m on m.id=s.member_id and m.trip_id=s.trip_id
    where s.expense_id=p_expense_id and s.trip_id=v_exp.trip_id and m.auth_user_id=v_uid;
  if v_payer is null or v_payer=v_uid or coalesce(v_share,0)<=0
    or not trip_payer_review_private.eligible_trip(v_exp.trip_id,v_uid,v_payer) or not exists (
     select 1 from public.trip_participants p where p.trip_id=v_exp.trip_id
       and p.auth_user_id=v_payer and p.role in ('owner','member')
  ) then raise exception using errcode='42501',message='Only someone with a share can dispute it with the payer'; end if;
  insert into trip_dispute_private.cases(trip_id,expense_id,claimant_id,payer_id,request_id,reason,share_amount,currency,expense_label)
    values(v_exp.trip_id,v_exp.id,v_uid,v_payer,p_request_id,v_reason,v_share,v_exp.currency,v_exp.label)
    on conflict (expense_id,claimant_id) where status in ('open','correction_needed') do nothing
    returning id into v_id;
  if v_id is null then
    raise exception using errcode='23514',message='An active dispute already exists';
  end if;
  return v_id;
end;
$$;

create function public.trip_reply_share_dispute_v1(p_case_id uuid,p_response_id uuid,p_action text)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid:=auth.uid();
  v_case trip_dispute_private.cases%rowtype;
  v_next text;
  v_prior trip_dispute_private.case_events%rowtype;
begin
  if v_uid is null or p_response_id is null or p_action is null then
    raise exception using errcode='42501',message='Dispute unavailable';
  end if;
  select d.* into v_case from trip_dispute_private.cases d
    where d.id=p_case_id and v_uid in(d.claimant_id,d.payer_id)
      and exists(select 1 from public.trip_participants p where p.trip_id=d.trip_id
         and p.auth_user_id=v_uid and p.role in ('owner','member'))
    for update;
  if not found then raise exception using errcode='42501',message='Dispute unavailable'; end if;
  select h.* into v_prior from trip_dispute_private.case_events h
    where h.case_id=v_case.id and h.request_id=p_response_id;
  if found then
    if v_prior.actor_id=v_uid and v_prior.action=p_action then return v_prior.result; end if;
    raise exception using errcode='42501',message='Response request unavailable';
  end if;
  v_next:=case
    when v_uid=v_case.claimant_id and p_action='withdraw' and v_case.status='open' then 'withdrawn'
    when v_uid=v_case.payer_id and p_action='agree' and v_case.status='open' then 'correction_needed'
    when v_uid=v_case.payer_id and p_action='complete' and v_case.status='correction_needed' then 'corrected'
    when v_uid=v_case.payer_id and p_action='disagree'
      and v_case.status in ('open','correction_needed') then 'disagreed'
    else null end;
  if v_next is null then raise exception using errcode='23514',message='Action not permitted in this dispute state'; end if;
  insert into trip_dispute_private.case_events(case_id,request_id,actor_id,action,result)
  values(v_case.id,p_response_id,v_uid,p_action,v_next);
  update trip_dispute_private.cases d set status=v_next,responded_at=now()
   where d.id=v_case.id;
  return v_next;
end;
$$;

create function public.trip_share_disputes_v1(p_trip_id uuid,p_expense_id uuid default null)
returns table(id uuid,expense_id uuid,status text,reason text,share_amount numeric,
  currency text,expense_label text,side text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select d.id,d.expense_id,d.status,d.reason,d.share_amount,d.currency,d.expense_label,
    case when d.claimant_id=auth.uid() then 'claimant' else 'payer' end,d.created_at
  from trip_dispute_private.cases d where d.trip_id=p_trip_id
    and (p_expense_id is null or d.expense_id=p_expense_id)
    and auth.uid() in (d.claimant_id,d.payer_id)
    and exists(select 1 from public.trip_participants p
      where p.trip_id=d.trip_id and p.auth_user_id=auth.uid())
  order by d.created_at desc,d.id desc limit 200;
$$;
revoke all on function public.trip_open_share_dispute_v1(uuid,uuid,text),
  public.trip_reply_share_dispute_v1(uuid,uuid,text),public.trip_share_disputes_v1(uuid,uuid) from public,anon;
grant execute on function public.trip_open_share_dispute_v1(uuid,uuid,text),
  public.trip_reply_share_dispute_v1(uuid,uuid,text),public.trip_share_disputes_v1(uuid,uuid) to authenticated;
commit;
