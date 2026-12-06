-- LOCAL CANDIDATE: this is intentionally not in migrations and is not exposed
-- to the browser. Registration must be wired inside the v2 creation transaction.
begin;
create schema trip_payer_review_private;
revoke all on schema trip_payer_review_private from public, anon, authenticated;

create table trip_payer_review_private.decisions (
  expense_id uuid primary key,
  trip_id uuid not null references public.trip_groups(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','confirmed','declined')),
  decision_id uuid,
  budget_receipt jsonb not null,
  changed_at timestamptz not null default now(),
  check (payer_id <> author_id),
  check ((status='pending') = (decision_id is null))
);
alter table trip_payer_review_private.decisions enable row level security;

create function trip_payer_review_private.register_pending(p_expense_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_expense public.trip_expenses%rowtype;
  v_payer uuid;
  v_receipt jsonb;
begin
  select e.* into strict v_expense from public.trip_expenses e
    where e.id=p_expense_id and e.kind='expense' and e.user_id=auth.uid()
    for update;
  if v_expense.transaction_id is not null then
    raise exception 'Pending expense already links a cash transaction';
  end if;
  select m.auth_user_id into strict v_payer from public.trip_members m
    where m.id=v_expense.paid_by_member_id and m.trip_id=v_expense.trip_id;
  if v_payer is null or v_payer=v_expense.user_id then
    raise exception 'Expense does not need the external payer’s approval';
  end if;
  if not exists (select 1 from public.trip_participants p where p.trip_id=v_expense.trip_id
                  and p.auth_user_id=v_payer and p.role in ('owner','member'))
     or not exists (select 1 from public.trip_participants p where p.trip_id=v_expense.trip_id
                  and p.auth_user_id=v_expense.user_id and p.role in ('owner','member')) then
    raise exception using errcode='42501', message='Trip membership required';
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(l.id,l.transaction_id,l.member_id,l.user_id,l.trip_id,to_jsonb(t)) order by l.id),'[]'::jsonb)
  into v_receipt from public.trip_expense_budget_links l
    join public.transactions t on t.id=l.transaction_id where l.expense_id=p_expense_id;
  insert into trip_payer_review_private.decisions(expense_id,trip_id,payer_id,author_id,budget_receipt)
  values (p_expense_id,v_expense.trip_id,v_payer,v_expense.user_id,v_receipt);
end;
$$;

create function trip_payer_review_private.decide(p_expense_id uuid, p_request_id uuid, p_accept boolean)
returns text language plpgsql set search_path='' as $$
declare
  v_decision trip_payer_review_private.decisions%rowtype;
  v_expense public.trip_expenses%rowtype;
  v_receipt jsonb;
  v_next text := case when p_accept then 'confirmed' else 'declined' end;
begin
  if auth.uid() is null or p_request_id is null or p_accept is null then
    raise exception using errcode='42501', message='Payer decision unavailable';
  end if;
  select d.* into v_decision from trip_payer_review_private.decisions d
    where d.expense_id=p_expense_id and d.payer_id=auth.uid() for update;
  if not found or not exists (
    select 1 from public.trip_participants p where p.trip_id=v_decision.trip_id
      and p.auth_user_id=auth.uid() and p.role in ('owner','member')
  ) then raise exception using errcode='42501', message='Payer decision unavailable'; end if;
  if v_decision.status <> 'pending' then
    if v_decision.decision_id=p_request_id and v_decision.status=v_next then return v_next; end if;
    raise exception using errcode='23514', message='Payer decision already final';
  end if;
  select e.* into strict v_expense from public.trip_expenses e where e.id=p_expense_id
    and e.trip_id=v_decision.trip_id and e.user_id=v_decision.author_id for update;
  if not exists (select 1 from public.trip_members m where m.id=v_expense.paid_by_member_id
    and m.trip_id=v_expense.trip_id and m.auth_user_id=v_decision.payer_id) then
    raise exception 'Payer no longer matches decision';
  end if;

  -- Serialize against retargeting already-linked accounting rows. The expense
  -- lock above also conflicts with the foreign-key lock of a new link.
  perform l.id from public.trip_expense_budget_links l where l.expense_id=p_expense_id order by l.id for update;
  perform t.id from public.transactions t
    join public.trip_expense_budget_links l on l.transaction_id=t.id
    where l.expense_id=p_expense_id order by t.id for update of t;
  select coalesce(jsonb_agg(jsonb_build_array(l.id,l.transaction_id,l.member_id,l.user_id,l.trip_id,to_jsonb(t)) order by l.id),'[]'::jsonb)
  into v_receipt from public.trip_expense_budget_links l
    join public.transactions t on t.id=l.transaction_id where l.expense_id=p_expense_id;
  if v_receipt is distinct from v_decision.budget_receipt then
    raise exception 'Expense budget allocations changed: renew the request';
  end if;

  if not p_accept then
    -- A provisional budget line is not a cash payment. Refuse to mutate
    -- an unfamiliar link rather than detach or delete a real bank movement.
    if v_expense.transaction_id is not null or exists (
      select 1 from public.trip_expense_budget_links l
      left join public.transactions t on t.id=l.transaction_id
      left join public.trip_members m on m.id=l.member_id and m.trip_id=l.trip_id
      where l.expense_id=p_expense_id and
        (l.trip_id is distinct from v_decision.trip_id or t.id is null or t.user_id is distinct from l.user_id
        or m.auth_user_id is distinct from l.user_id
        or t.pay_now is distinct from false or t.is_internal is distinct from true
        or t.detached_trip_payment is distinct from false or
        t.offline_dedupe_key is distinct from ('trip-budget-share:'||p_expense_id::text||':'||l.member_id::text)
        or (t.trip_expense_id is not null and t.trip_expense_id<>p_expense_id)
        or (t.trip_share_link_id is not null and t.trip_share_link_id<>l.id))
    ) or exists (
      select 1 from public.transactions t where t.trip_expense_id=p_expense_id
        and not exists(select 1 from public.trip_expense_budget_links l
          where l.expense_id=p_expense_id and l.transaction_id=t.id)
    ) then raise exception 'Unrecognized financial link: no effect was changed'; end if;

    -- Mark in the same transaction so the versioned lifecycle guards can
    -- distinguish this exact reversal from ordinary edits. Any later error
    -- rolls back this status together with the financial writes.
    update trip_payer_review_private.decisions d set status=v_next,decision_id=p_request_id,
      changed_at=now() where d.expense_id=p_expense_id;
    delete from public.transactions t using public.trip_expense_budget_links l
      where l.expense_id=p_expense_id and l.trip_id=v_decision.trip_id
        and t.id=l.transaction_id and t.user_id=l.user_id;
    -- FK cascades remove shares/budget links. The separate decision is the
    -- tombstone and remains readable only through a future scoped endpoint.
    delete from public.trip_expenses e where e.id=p_expense_id and e.trip_id=v_decision.trip_id;
  end if;
  update trip_payer_review_private.decisions d set status=v_next, decision_id=p_request_id,
    changed_at=now() where d.expense_id=p_expense_id;
  return v_next;
end;
$$;
revoke all on all functions in schema trip_payer_review_private from public, anon, authenticated;
commit;
