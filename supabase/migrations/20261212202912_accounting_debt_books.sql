-- Only the debt book is synchronized; other accounting settings, wallet
-- balances, transactions, and budget entries are not written by these RPCs.
create table public.accounting_debt_books (
  user_id uuid not null references auth.users(id) on delete cascade,
  travel_id uuid not null references public.travels(id) on delete cascade,
  revision integer not null check (revision > 0),
  book jsonb not null check (jsonb_typeof(book) = 'object' and octet_length(book::text) <= 500000),
  updated_at timestamptz not null default now(),
  primary key (user_id, travel_id)
);
create index accounting_debt_books_travel_idx on public.accounting_debt_books (travel_id);
alter table public.accounting_debt_books enable row level security;
revoke all on public.accounting_debt_books from public, anon, authenticated;

create function public.accounting_debt_book_get(p_owner uuid,p_travel uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner
    or not exists(select 1 from public.travels t where t.id=p_travel and t.user_id=p_owner)
  then raise exception 'accounting_debt_scope' using errcode='42501'; end if;
  select jsonb_build_object('revision',d.revision,'book',d.book) into result
  from public.accounting_debt_books d where d.user_id=p_owner and d.travel_id=p_travel;
  return coalesce(result,'{"revision":0,"book":{"debts":[],"archivedDebts":[]}}'::jsonb);
end $$;

create function public.accounting_debt_book_save(p_owner uuid,p_travel uuid,p_expected integer,p_book jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare next_revision integer;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner
    then raise exception 'accounting_debt_scope' using errcode='42501'; end if;
  perform 1 from public.travels t where t.id=p_travel and t.user_id=p_owner for share;
  if not found then raise exception 'accounting_debt_scope' using errcode='42501'; end if;

  if p_expected is null or p_expected<0
    or jsonb_typeof(p_book) is distinct from 'object'
    or octet_length(p_book::text)>500000
    or p_book - 'debts' - 'archivedDebts' <> '{}'::jsonb
    or jsonb_typeof(p_book->'debts') is distinct from 'array'
    or jsonb_typeof(p_book->'archivedDebts') is distinct from 'array'
  then raise exception 'accounting_debt_invalid' using errcode='22023'; end if;
  if jsonb_array_length(p_book->'debts')+jsonb_array_length(p_book->'archivedDebts')>1000
  then raise exception 'accounting_debt_invalid' using errcode='22023'; end if;

  if exists(select 1 from jsonb_array_elements((p_book->'debts')||(p_book->'archivedDebts')) d
    where jsonb_typeof(d) is distinct from 'object'
      or jsonb_typeof(d->'id') is distinct from 'string' or length(d->>'id') not between 1 and 128
      or exists(select 1 from unnest(array['repayments','adjustments','detachedRepayments']) k
        where d?k and (jsonb_typeof(d->k) is distinct from 'array'
          or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(d->k)='array' then d->k else '[]'::jsonb end) e
            where jsonb_typeof(e) is distinct from 'object')))
  ) or exists(select 1 from jsonb_array_elements((p_book->'debts')||(p_book->'archivedDebts')) d group by d->>'id' having count(*)>1)
  then raise exception 'accounting_debt_invalid' using errcode='22023'; end if;

  -- A transaction can be used only once in the active ledger. Detached and
  -- archived history may continue to refer to missing/moved source records.
  if exists(
    select tx from (
      select d->>'originTransactionId' as tx from jsonb_array_elements(p_book->'debts') d
      union all
      select a->>'transactionId' from jsonb_array_elements(p_book->'debts') d
        cross join lateral jsonb_array_elements(coalesce(d->'repayments','[]'::jsonb)) a
    ) linked where nullif(tx,'') is not null group by tx having count(*)>1
  ) then raise exception 'accounting_debt_duplicate_source' using errcode='22023'; end if;

  if p_expected=0 then
    insert into public.accounting_debt_books(user_id,travel_id,revision,book)
      values(p_owner,p_travel,1,p_book) on conflict(user_id,travel_id) do nothing
      returning revision into next_revision;
  else
    update public.accounting_debt_books d set revision=d.revision+1,book=p_book,updated_at=clock_timestamp()
      where d.user_id=p_owner and d.travel_id=p_travel and d.revision=p_expected
      returning revision into next_revision;
  end if;
  if next_revision is null then return null; end if;
  return jsonb_build_object('revision',next_revision,'book',p_book);
end $$;

revoke all on function public.accounting_debt_book_get(uuid,uuid),public.accounting_debt_book_save(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.accounting_debt_book_get(uuid,uuid),public.accounting_debt_book_save(uuid,uuid,integer,jsonb) to authenticated;
