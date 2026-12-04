-- Announces in the recipient's feed; optional Android delivery through the existing FCM scheduler.
create schema announcement_private;
revoke all on schema announcement_private from public, anon, authenticated;
grant usage on schema announcement_private to authenticated;
create table announcement_private.recipients (
  campaign_id uuid not null references public.mobile_notification_campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  push_state text not null default 'none' check (push_state in ('none','pending','claimed','sending','sent','skipped','failed','uncertain')),
  claimed_at timestamptz,
  finished_at timestamptz,
  primary key (campaign_id,user_id)
);
create index announcement_recipients_user on announcement_private.recipients(user_id,campaign_id);
create index announcement_push_pending on announcement_private.recipients(campaign_id,user_id) where push_state='pending';
alter table announcement_private.recipients enable row level security;
revoke all on announcement_private.recipients from public, anon, authenticated;
create table announcement_private.push_gate (
  singleton boolean primary key default true check (singleton),
  mode text not null check (mode in ('off','self','all'))
);
insert into announcement_private.push_gate(mode) values ('off');
alter table announcement_private.push_gate enable row level security;
revoke all on announcement_private.push_gate from public, anon, authenticated;

create function announcement_private.android_available(target text) returns boolean
language sql stable set search_path='' as $$
 select exists (select 1 from announcement_private.push_gate g where g.mode='all' or (g.mode='self' and target='test'));
$$;


create function announcement_private.lock_published() returns trigger language plpgsql set search_path='' as $$
begin
  if old.payload->>'channel' = 'announcement' then
    if (to_jsonb(old)-'status'-'updated_at') is distinct from (to_jsonb(new)-'status'-'updated_at') or new.status <> 'archived' then
      raise exception 'announcement_immutable' using errcode='42501';
    end if;
  elsif new.payload->>'channel' = 'announcement' then
    raise exception 'announcement_requires_publication' using errcode='42501';
  end if;
  return new;
end; $$;
create trigger protect_admin_announcement before update on public.mobile_notification_campaigns
for each row execute function announcement_private.lock_published();

create function announcement_private.admin_actor() returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists (select 1 from public.profiles p join auth.users u on p.id=u.id
      where p.id=actor and lower(p.role)='admin' and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=now())) then
    raise exception 'announcement_admin_required' using errcode='42501';
  end if;
  return actor;
end; $$;

create function announcement_private.audience(target text, actor uuid)
returns table (user_id uuid, android boolean) language sql stable set search_path='' as $$
  select p.id, (coalesce(s.notification_prefs->'announcementAndroid'='true'::jsonb,false)
    and s.notification_prefs->'serverPush' is distinct from 'false'::jsonb
    and exists(select 1 from public.mobile_push_tokens t where t.user_id=p.id and t.platform='android' and t.revoked_at is null))
  from public.profiles p join auth.users u on u.id=p.id
  left join public.settings s on s.user_id=p.id
  where not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())
    and (target='all' or (target='admins' and lower(p.role)='admin') or (target='test' and p.id=actor));
$$;

create function announcement_private.preview(p_target text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=announcement_private.admin_actor();
begin
  if p_target is null or p_target not in ('all','admins','test') then raise exception 'invalid_announcement_target' using errcode='22023'; end if;
  return (select jsonb_build_object('in_app',count(*)::integer,
      'android_available',announcement_private.android_available(p_target),
      'android',(count(*) filter (where a.android and announcement_private.android_available(p_target)))::integer)
    from announcement_private.audience(p_target,actor) a);
end; $$;

create function announcement_private.publish(p_id uuid,p_target text,p_title text,p_body text,p_emoji text,
  p_url text,p_link_label text,p_android boolean,p_expected_in_app integer,p_expected_android integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=announcement_private.admin_actor();
  id_added uuid;
  existing public.mobile_notification_campaigns%rowtype;
  in_app integer;
  android integer;
  title text:=btrim(coalesce(p_title,''));
  body text:=btrim(coalesce(p_body,''));
  emoji text:=btrim(coalesce(p_emoji,''));
  link_url text:=btrim(coalesce(p_url,''));
  link_label text:=btrim(coalesce(p_link_label,''));
  metadata jsonb;
begin
  if p_id is null or p_target is null or p_target not in ('all','admins','test') or p_android is null
      or p_expected_in_app is null or p_expected_in_app<1 or p_expected_android is null
      or p_expected_android not between 0 and p_expected_in_app or (not p_android and p_expected_android<>0)
      or char_length(title) not between 1 and 120 or char_length(body) not between 1 and 500
      or char_length(emoji)>12 or char_length(link_label)>60 or char_length(link_url)>2048
      or ((link_url='') <> (link_label=''))
      or (link_url<>'' and (link_url !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$' or position(chr(92) in link_url)>0)) then
    raise exception 'invalid_announcement_content' using errcode='22023';
  end if;
  if p_android and not announcement_private.android_available(p_target) then
    raise exception 'announcement_android_disabled' using errcode='42501';
  end if;
  metadata:=jsonb_build_object('channel','announcement','emoji',emoji,'link_url',link_url,'link_label',link_label,
    'android_enabled',p_android,'in_app',p_expected_in_app,'android_queued',p_expected_android);
  insert into public.mobile_notification_campaigns(id,created_by,title,body,target,status,payload,sent_at)
    values(p_id,actor,title,body,p_target,'sent',metadata,now()) on conflict do nothing returning id into id_added;
  if id_added is null then
    select c.* into existing from public.mobile_notification_campaigns c where c.id=p_id;
    if existing.created_by is distinct from actor or existing.target is distinct from p_target
        or existing.title is distinct from title or existing.body is distinct from body or existing.payload is distinct from metadata then
      raise exception 'announcement_id_conflict' using errcode='22023';
    end if;
    return jsonb_build_object('id',p_id,'target',p_target,'in_app',p_expected_in_app,'android_queued',p_expected_android,'status',existing.status);
  end if;
  with assigned as (
    insert into announcement_private.recipients(campaign_id,user_id,push_state)
    select p_id,a.user_id,case when p_android and a.android then 'pending' else 'none' end
    from announcement_private.audience(p_target,actor) a returning push_state
  )
  select count(*)::integer,(count(*) filter(where push_state='pending'))::integer into in_app,android from assigned;
  if in_app<>p_expected_in_app or android<>p_expected_android then
    raise exception 'announcement_audience_changed' using errcode='22023';
  end if;
  return jsonb_build_object('id',p_id,'target',p_target,'in_app',in_app,'android_queued',android,'status','sent');
end; $$;

create function announcement_private.list_own()
returns table(id uuid,title text,body text,emoji text,link_url text,link_label text,published_at timestamptz)
language sql stable security definer set search_path='' as $$
 select c.id,c.title,c.body,c.payload->>'emoji',c.payload->>'link_url',c.payload->>'link_label',c.sent_at
 from announcement_private.recipients r join public.mobile_notification_campaigns c on c.id=r.campaign_id
 join public.profiles p on p.id=r.user_id join auth.users u on u.id=p.id
 where r.user_id=(select auth.uid()) and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())
   and c.status='sent' and c.payload->>'channel'='announcement'
   and (c.target='all' or (c.target in ('admins','test') and lower(p.role)='admin'))
 order by c.sent_at desc,c.id desc limit 40;
$$;

revoke all on all functions in schema announcement_private from public, anon, authenticated;
grant execute on function announcement_private.preview(text),announcement_private.publish(uuid,text,text,text,text,text,text,boolean,integer,integer),announcement_private.list_own() to authenticated;

create function public.admin_preview_announcement(p_target text) returns jsonb language sql stable security invoker set search_path='' as
$$ select announcement_private.preview(p_target); $$;
create function public.admin_publish_announcement(p_id uuid,p_target text,p_title text,p_body text,p_emoji text,
 p_url text,p_link_label text,p_android boolean,p_expected_in_app integer,p_expected_android integer)
returns jsonb language sql security invoker set search_path='' as $$
 select announcement_private.publish(p_id,p_target,p_title,p_body,p_emoji,p_url,p_link_label,p_android,p_expected_in_app,p_expected_android);
$$;
create function public.list_my_announcements()
returns table(id uuid,title text,body text,emoji text,link_url text,link_label text,published_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from announcement_private.list_own(); $$;
revoke all on function public.admin_preview_announcement(text),
 public.admin_publish_announcement(uuid,text,text,text,text,text,text,boolean,integer,integer),public.list_my_announcements() from public, anon, authenticated;
grant execute on function public.admin_preview_announcement(text),
 public.admin_publish_announcement(uuid,text,text,text,text,text,text,boolean,integer,integer),public.list_my_announcements() to authenticated;

-- Admission and completion are private to the trusted scheduled Edge Function. A claim is
-- never retried automatically: a timeout can mean the device already received the message.
create function public.claim_announcement_push_batch()
returns table (campaign_id uuid,user_id uuid)
language sql security definer set search_path='' as $$
 with selected as (
   select r.campaign_id,r.user_id from announcement_private.recipients r
   join public.mobile_notification_campaigns c on c.id=r.campaign_id
   join public.profiles p on p.id=r.user_id join auth.users u on u.id=r.user_id
   where r.push_state='pending' and c.status='sent' and c.payload->>'channel'='announcement'
     and announcement_private.android_available(c.target)
     and c.sent_at > now()-interval '7 days' and (u.banned_until is null or u.banned_until<=now())
     and not coalesce(u.is_anonymous,false) and (c.target='all' or lower(p.role)='admin')
   order by c.sent_at,r.campaign_id,r.user_id limit 12 for update of r skip locked
 ), claimed as (
   update announcement_private.recipients r set push_state='claimed',claimed_at=now()
   from selected s where r.campaign_id=s.campaign_id and r.user_id=s.user_id returning r.campaign_id,r.user_id
 )
 select r.campaign_id,r.user_id from claimed r;
$$;

-- Consume a valid claim immediately before FCM delivery. A repeated sender request cannot
-- spend it again, even if the worker received no response to its first call.
create function public.begin_announcement_push(p_campaign_id uuid,p_user_id uuid)
returns boolean language sql security definer set search_path='' as $$
 with admitted as (
   update announcement_private.recipients r set push_state='sending'
   from public.mobile_notification_campaigns c, public.profiles p, auth.users u
   where r.campaign_id=p_campaign_id and r.user_id=p_user_id and r.push_state='claimed'
     and r.claimed_at > now()-interval '15 minutes' and c.id=r.campaign_id
     and c.status='sent' and c.payload->>'channel'='announcement' and announcement_private.android_available(c.target)
     and p.id=r.user_id and u.id=r.user_id and (c.target='all' or lower(p.role)='admin')
     and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())
   returning 1
 ) select exists(select 1 from admitted);
$$;
create function public.finish_announcement_push(p_campaign_id uuid,p_user_id uuid,p_outcome text)
returns boolean language sql security definer set search_path='' as $$
 with finished as (
   update announcement_private.recipients r set push_state=p_outcome,finished_at=now()
   where r.campaign_id=p_campaign_id and r.user_id=p_user_id and r.push_state in ('claimed','sending')
     and p_outcome in ('sent','skipped','failed','uncertain') returning 1
 ) select exists(select 1 from finished);
$$;
revoke all on function public.claim_announcement_push_batch(),public.begin_announcement_push(uuid,uuid),public.finish_announcement_push(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.claim_announcement_push_batch(),public.begin_announcement_push(uuid,uuid),public.finish_announcement_push(uuid,uuid,text) to service_role;
