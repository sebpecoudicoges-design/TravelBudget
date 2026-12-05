-- Isolated database only: synthetic users and roles, then the support migration.
-- Apply support-tickets-fixture.sql, then the migration, then this file on a fresh database.
-- The statements below are checks; each negative operation must fail safely.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
declare ticket uuid := '20000000-0000-4000-8000-000000000001';
begin
  if public.support_create_ticket(ticket,'Example','TravelBudget 10.5.406 · web_desktop'||chr(10)||'Network: online · Offline mode: off'||chr(10)||'Pending actions: 0 · Pending logs: 2'||chr(10)||'auth.error (error)')<>ticket then raise exception 'receipt'; end if;
  perform public.support_create_ticket(ticket,'Example',null);
  if jsonb_array_length(public.support_read_ticket(ticket,false)->'messages')<>1 then raise exception 'duplicate petition'; end if;
  begin perform public.support_list_tickets(true,null,0); raise exception 'member admin listing'; exception when insufficient_privilege then null; end;
  begin perform public.support_set_status(ticket,'closed'); raise exception 'member status write'; exception when insufficient_privilege then null; end;
  begin perform count(*) from support_private.tickets; raise exception 'direct read'; exception when insufficient_privilege then null; end;
  begin perform public.support_create_ticket(gen_random_uuid(),'A valid explanation','never include raw rows'); raise exception 'raw diagnostic accepted'; exception when invalid_parameter_value then null; end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$
declare ticket uuid := '20000000-0000-4000-8000-000000000001';
begin
  if public.support_read_ticket(ticket,false) is not null then raise exception 'unrelated member read'; end if;
  if public.support_list_tickets(false,null,0)<>'[]'::jsonb then raise exception 'unrelated member listing'; end if;
  begin perform public.support_reply(ticket,gen_random_uuid(),'Bad cross-account',false); raise exception 'unrelated member wrote'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$
declare ticket uuid := '20000000-0000-4000-8000-000000000001';
declare reply uuid := '30000000-0000-4000-8000-000000000003';
begin
  if jsonb_array_length(public.support_list_tickets(true,'open',0))<>1 then raise exception 'admin queue'; end if;
  perform public.support_reply(ticket,reply,'Test answer',true);
  perform public.support_reply(ticket,reply,'Test answer',true);
  if jsonb_array_length(public.support_read_ticket(ticket,true)->'messages')<>2 then raise exception 'duplicate reply'; end if;
  if public.support_read_ticket(ticket,true)->>'status'<>'waiting_user' then raise exception 'reply did not change state'; end if;
  perform public.support_set_status(ticket,'closed');
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$
declare ticket uuid := '20000000-0000-4000-8000-000000000001';
begin
  if public.support_read_ticket(ticket,false)->'messages'->1->>'body'<>'Test answer' then raise exception 'reply not visible'; end if;
  begin perform public.support_reply(ticket,gen_random_uuid(),'Answer when closed',false); raise exception 'closed ticket accepted reply'; exception when invalid_parameter_value then null; end;
end $$;

reset role;
set role anon;
do $$ begin
  begin perform public.support_list_tickets(false,null,0); raise exception 'anonymous access'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from auth.users where id='10000000-0000-4000-8000-000000000001';
do $$ begin
  if exists(select 1 from support_private.tickets) or exists(select 1 from support_private.messages) then raise exception 'ticket data not deleted with auth account'; end if;
end $$;
