-- An estimate of when the open balance will be settled. No movement is booked.
alter table public.trip_groups add column if not exists expected_settlement_date date;
comment on column public.trip_groups.expected_settlement_date is
  'Optional expected cash settlement date, managed by the Partage creator. NULL means no forecast date.';

create or replace function public.trip_enforce_expected_settlement_owner()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  canonical_owner uuid;
begin
  if tg_op = 'UPDATE' then
    if new.expected_settlement_date is not distinct from old.expected_settlement_date then return new; end if;
    canonical_owner := old.user_id;
    if new.user_id is distinct from canonical_owner then
      raise exception using errcode = '42501', message = 'Cannot change the settlement date while changing ownership';
    end if;
  else
    if new.expected_settlement_date is null then return new; end if;
    canonical_owner := new.user_id;
  end if;

  if current_user in ('anon', 'authenticated') and canonical_owner is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Only the Partage creator can change its expected settlement date';
  end if;
  return new;
end;
$$;
revoke all on function public.trip_enforce_expected_settlement_owner() from public, anon, authenticated;
drop trigger if exists trip_expected_settlement_owner on public.trip_groups;
create trigger trip_expected_settlement_owner
before insert or update on public.trip_groups
for each row execute function public.trip_enforce_expected_settlement_owner();
