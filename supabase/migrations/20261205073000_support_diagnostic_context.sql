-- Accept an optional strictly allowlisted context line; preserve existing privileges and ticket semantics.
create or replace function public.support_create_ticket(p_id uuid,p_body text,p_diagnostic text default null)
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
    p_diagnostic !~ '^TravelBudget ([0-9]{1,3}([.][0-9]{1,6}){1,3}|unknown) · (web|web_mobile|web_desktop|android_app|ios_app|unknown)\nNetwork: (online|offline) · Offline mode: (on|off)\nPending actions: [0-9]{1,9} · Pending logs: [0-9]{1,9}(\n([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} UTC · )?(error|console[.]error|window[.]error|unhandledrejection|render|render_async|auth[.]error|supabase[.]fetch[.]error|fx_snapshot_update|fx_snapshot_exception) [(](error|warn|info)[)]){0,5}(\nContext: (dashboard|transactions|documents|trip|analysis|assets|accounting|subscriptions|settings|help|inbox|notifications|members|support|sport|work|nutrition|unknown)( · (auth|rpc|rest|storage|functions) (GET|HEAD|POST|PUT|PATCH|DELETE) · HTTP (none|[45][0-9]{2}) · [0-9]{1,6} ms)?)?$') then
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
