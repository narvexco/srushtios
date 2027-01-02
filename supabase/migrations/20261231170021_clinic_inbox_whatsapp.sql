-- Clinic inbox events and authenticated WhatsApp webhook ingestion.
create schema if not exists clinic_internal;
revoke all on schema clinic_internal from public, anon, authenticated;
alter table public.messages add column if not exists source_key text;
create unique index if not exists messages_source_key_unique on public.messages(source_key);

create or replace function clinic_internal.phone_number(raw text)
returns text language sql immutable set search_path = '' as $$
  select case
    when length(d) = 10 and left(d, 1) in ('6','7','8','9') then '91' || d
    when length(d) = 11 and left(d, 1) = '0' then '91' || substr(d, 2)
    when length(d) between 11 and 15 then d
    else null end
  from (select regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g') as d) x
$$;

-- Only called by database triggers and the service-role webhook RPC.
create or replace function clinic_internal.add_event(
  phone_raw text, patient_name text, channel_name text, event_key text,
  event_role text, event_body text, appt_id bigint, event_time text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  phone text := clinic_internal.phone_number(phone_raw);
  sid text;
  stamp text := coalesce(nullif(event_time, ''), now()::text);
begin
  if phone is null or event_key is null then return; end if;
  sid := 'phone:' || phone;
  insert into public.chat_sessions(id, state, created_at, updated_at)
    values (sid, jsonb_build_object('channel', channel_name, 'name', coalesce(nullif(patient_name,''), phone), 'phone', phone)::text, stamp, stamp)
    on conflict (id) do update set
      state = (public.chat_sessions.state::jsonb ||
        jsonb_build_object(
          'channel', case when channel_name = 'whatsapp' then 'whatsapp' else coalesce(public.chat_sessions.state::jsonb->>'channel', channel_name) end,
          'name', coalesce(nullif(patient_name,''), public.chat_sessions.state::jsonb->>'name', phone),
          'phone', phone))::text,
      updated_at = greatest(public.chat_sessions.updated_at, excluded.updated_at);
  insert into public.messages(session_id, appointment_id, role, body, created_at, staff_reply, source_key)
    values (sid, appt_id, event_role, left(coalesce(event_body, ''), 4096), stamp, false, event_key)
    on conflict (source_key) do nothing;
end $$;

create or replace function clinic_internal.appointment_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  event_key text;
  stamp text;
begin
  if tg_op = 'UPDATE' then
    if (new.status, new.date, new.time, new.request_type, new.availability)
       is not distinct from (old.status, old.date, old.time, old.request_type, old.availability) then return new; end if;
    event_key := 'appointment:' || new.id || ':' || md5(concat_ws('|', new.status, new.date, new.time, new.request_type, new.availability, new.updated_at));
    stamp := new.updated_at;
  else
    event_key := 'appointment:' || new.id || ':created';
    stamp := new.created_at;
  end if;
  perform clinic_internal.add_event(new.phone, new.name, 'clinic', event_key, 'system',
    'Appointment ' || coalesce(new.ref, '') || ' · ' || coalesce(new.status, '') ||
    case when new.request_type = 'availability' then ' · ' || coalesce(new.availability, '') else ' · ' || coalesce(new.date, '') || ' ' || coalesce(new.time, '') end,
    new.id, stamp);
  return new;
end $$;
drop trigger if exists clinic_appointment_inbox on public.appointments;
create trigger clinic_appointment_inbox after insert or update on public.appointments
  for each row execute function clinic_internal.appointment_event();

create or replace function clinic_internal.notification_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare patient_name text;
begin
  if clinic_internal.phone_number(new.recipient) is null then return new; end if;
  select a.name into patient_name from public.appointments a where a.id = new.appointment_id;
  perform clinic_internal.add_event(new.recipient, patient_name, 'clinic',
    'notification:' || new.id, 'system',
    'WhatsApp [' || coalesce(new.status, 'queued') || '] ' || coalesce(new.body, ''),
    new.appointment_id, coalesce(new.sent_at, new.created_at));
  update public.messages set body = 'WhatsApp [' || coalesce(new.status, 'queued') || '] ' || coalesce(new.body, '')
    where source_key = 'notification:' || new.id;
  return new;
end $$;
drop trigger if exists clinic_notification_inbox on public.notifications;
create trigger clinic_notification_inbox after insert or update of status, body on public.notifications
  for each row execute function clinic_internal.notification_event();

create or replace function public.clinic_record_whatsapp(
  message_id text, phone text, patient_name text, message_body text, message_time text, direction text default 'inbound'
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if message_id is null or length(message_id) > 256 or length(message_id) < 3
     or direction not in ('inbound','outbound') then raise exception 'Invalid message'; end if;
  perform clinic_internal.add_event(phone, patient_name, 'whatsapp', 'whatsapp:' || message_id,
    case when direction = 'inbound' then 'user' else 'assistant' end,
    message_body, null, message_time);
end $$;
revoke all on function public.clinic_record_whatsapp(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.clinic_record_whatsapp(text,text,text,text,text,text) to service_role;
revoke all on all functions in schema clinic_internal from public, anon, authenticated;

-- Bring existing real records into the inbox. Source keys make reruns safe.
insert into public.chat_sessions(id, state, created_at, updated_at)
select 'phone:' || clinic_internal.phone_number(a.phone),
  jsonb_build_object('channel','clinic','name',a.name,'phone',clinic_internal.phone_number(a.phone))::text,
  min(a.created_at), max(a.updated_at)
from public.appointments a where clinic_internal.phone_number(a.phone) is not null
group by clinic_internal.phone_number(a.phone), a.name
on conflict (id) do nothing;
insert into public.messages(session_id, appointment_id, role, body, created_at, staff_reply, source_key)
select 'phone:' || clinic_internal.phone_number(a.phone), a.id, 'system',
  'Appointment ' || a.ref || ' · ' || a.status || ' · ' || a.date || ' ' || a.time,
  a.created_at, false, 'appointment:' || a.id || ':created'
from public.appointments a where clinic_internal.phone_number(a.phone) is not null
on conflict (source_key) do nothing;
insert into public.chat_sessions(id, state, created_at, updated_at)
select 'phone:' || clinic_internal.phone_number(n.recipient),
  jsonb_build_object('channel','clinic','name',coalesce(a.name, clinic_internal.phone_number(n.recipient)),
    'phone',clinic_internal.phone_number(n.recipient))::text,
  min(n.created_at), max(coalesce(n.sent_at,n.created_at))
from public.notifications n left join public.appointments a on a.id = n.appointment_id
where clinic_internal.phone_number(n.recipient) is not null
group by clinic_internal.phone_number(n.recipient), a.name
on conflict (id) do nothing;
insert into public.messages(session_id, appointment_id, role, body, created_at, staff_reply, source_key)
select 'phone:' || clinic_internal.phone_number(n.recipient), n.appointment_id, 'system',
  'WhatsApp [' || n.status || '] ' || n.body, coalesce(n.sent_at,n.created_at), false, 'notification:' || n.id
from public.notifications n where clinic_internal.phone_number(n.recipient) is not null
on conflict (source_key) do nothing;
