-- Run on an isolated fixture after the debt book migration.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
declare owner_id uuid := '10000000-0000-4000-8000-000000000001';
declare budget uuid := '20000000-0000-4000-8000-000000000001';
declare other_budget uuid := '20000000-0000-4000-8000-000000000002';
declare data jsonb := '{"debts":[{"id":"a","openingAmount":600,"originTransactionId":"t1","repayments":[{"transactionId":"t2","principal":50}]}],"archivedDebts":[]}';
declare archived jsonb := jsonb_build_object('debts','[]'::jsonb,'archivedDebts',data->'debts');
begin
  if public.accounting_debt_book_get(owner_id,budget)->>'revision'<>'0' then raise exception 'unexpected initial book'; end if;
  if public.accounting_debt_book_save(owner_id,budget,0,data)->>'revision'<>'1' then raise exception 'missing import'; end if;
  if public.accounting_debt_book_save(owner_id,budget,0,archived) is not null then raise exception 'duplicate import'; end if;
  if public.accounting_debt_book_get(owner_id,budget)->'book'<>data then raise exception 'ledger data changed'; end if;
  if public.accounting_debt_book_get(owner_id,other_budget)->>'revision'<>'0' then raise exception 'wrong budget'; end if;
  if public.accounting_debt_book_save(owner_id,budget,1,archived)->>'revision'<>'2' then raise exception 'archive not saved'; end if;
  if public.accounting_debt_book_save(owner_id,budget,1,data) is not null then raise exception 'stale edit overwrote archive'; end if;
  if public.accounting_debt_book_get(owner_id,budget)->'book'<>archived then raise exception 'archive erased'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin
  if public.accounting_debt_book_get(auth.uid(),'20000000-0000-4000-8000-000000000003')->>'revision'<>'0' then
    raise exception 'other account got an existing book';
  end if;
  if has_table_privilege('authenticated','public.accounting_debt_books','SELECT') then
    raise exception 'debt bookkeeping table must not be directly readable';
  end if;
end $$;
reset role;
