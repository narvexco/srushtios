-- Apply after the CRM schema and Supabase Auth migrations.
alter table public.messages add column if not exists staff_reply boolean not null default false;

create or replace function public.submit_clinic_request(
  p_name text, p_phone text, p_concern text, p_availability text,
  p_consent boolean, p_session text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_patient bigint; v_ref text; v_now text := now()::text;
  v_phone text := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
begin
  if length(v_phone) = 12 and left(v_phone,2) = '91' then v_phone := substr(v_phone,3); end if;
  if p_consent is distinct from true or length(trim(coalesce(p_name,''))) not between 2 and 100
    or v_phone !~ '^[6-9][0-9]{9}$' or coalesce(p_concern,'') not in ('hair','prp','other')
    or length(trim(coalesce(p_availability,''))) not between 8 and 500 then
    raise exception 'Invalid consultation request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(8257101);
  if (select count(*) from public.appointments where source = 'web'
      and created_at::timestamptz > now() - interval '1 minute') >= 30 then
    raise exception 'Please try again later' using errcode = 'P0001';
  end if;
  insert into public.patients(name,phone,opt_in,created_at,updated_at)
    values(trim(p_name),v_phone,0,v_now,v_now)
    on conflict(phone) do update set updated_at = excluded.updated_at
    returning id into v_patient;
  v_ref := 'SC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.appointments(ref,patient_id,name,phone,concern,date,time,request_type,availability,status,source,created_at,updated_at)
    values(v_ref,v_patient,trim(p_name),v_phone,p_concern,'','','availability',trim(p_availability),'new','web',v_now,v_now);
  if coalesce(p_session,'') ~ '^cs-[a-f0-9]{32}$' then
    update public.chat_sessions set state = jsonb_build_object('channel','web','name',trim(p_name),'phone',v_phone)::text,
      updated_at = v_now where id = p_session;
  end if;
  insert into public.consents(patient_id,appointment_id,version,text,created_at)
    select v_patient,id,'web-request-v1','Consent to contact about this consultation request',v_now
    from public.appointments where ref = v_ref;
  return jsonb_build_object('ok',true,'ref',v_ref,'status','new');
end $$;

create or replace function public.submit_clinic_chat(p_session text, p_message text, p_lang text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_now text := now()::text; v_reply text;
begin
  if coalesce(p_session,'') !~ '^cs-[a-f0-9]{32}$'
    or length(trim(coalesce(p_message,''))) not between 1 and 2000 then
    raise exception 'Invalid chat message' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(8257102);
  if (select count(*) from public.messages where role = 'user'
      and created_at::timestamptz > now() - interval '1 minute') >= 120
    or (select count(*) from public.messages where session_id = p_session and role = 'user'
      and created_at::timestamptz > now() - interval '1 minute') >= 12 then
    raise exception 'Please try again later' using errcode = 'P0001';
  end if;
  v_reply := case p_lang
    when 'hi' then 'आपका संदेश क्लिनिक टीम के लिए दर्ज कर लिया गया है। परामर्श के लिए बुकिंग फ़ॉर्म का उपयोग करें। गंभीर लक्षण होने पर तुरंत आपातकालीन चिकित्सा लें।'
    when 'mr' then 'तुमचा संदेश क्लिनिक टीमसाठी नोंदवला आहे. सल्ल्यासाठी बुकिंग फॉर्म वापरा. गंभीर लक्षणे असल्यास त्वरित आपत्कालीन वैद्यकीय मदत घ्या.'
    else 'Your message has been recorded for the clinic team. Use the booking form to request a consultation. For severe symptoms, seek emergency medical care immediately.' end;
  insert into public.chat_sessions(id,state,created_at,updated_at)
    values(p_session,'{"channel":"web"}',v_now,v_now)
    on conflict(id) do update set updated_at = excluded.updated_at;
  insert into public.messages(session_id,role,body,created_at) values
    (p_session,'user',trim(p_message),v_now),(p_session,'assistant',v_reply,v_now);
  return jsonb_build_object('ok',true,'sessionId',p_session,'replies',
    jsonb_build_array(jsonb_build_object('text',v_reply,'actions',jsonb_build_array('book','whatsapp'))));
end $$;

create or replace view public.staff_chat_summary with (security_invoker = true) as
select s.id, s.state, s.created_at, s.updated_at,
  (select count(*) from public.messages m where m.session_id = s.id) as msg_count,
  (select m.body from public.messages m where m.session_id = s.id order by m.id desc limit 1) as last_body,
  (select m.role from public.messages m where m.session_id = s.id order by m.id desc limit 1) as last_role
from public.chat_sessions s;
revoke all on public.staff_chat_summary from public, anon;
grant select on public.staff_chat_summary to authenticated, service_role;

-- The random 128-bit session ID grants access to staff replies for that session only.
create or replace function public.read_clinic_replies(p_session text, p_after bigint)
returns jsonb language sql security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body) order by x.id), '[]'::jsonb)
  from (select id, body from public.messages
    where p_session ~ '^cs-[a-f0-9]{32}$' and session_id = p_session
      and staff_reply = true and id > greatest(coalesce(p_after,0),0)
    order by id limit 50) x
$$;
revoke all on function public.submit_clinic_request(text,text,text,text,boolean,text) from public;
revoke all on function public.submit_clinic_chat(text,text,text) from public;
revoke all on function public.read_clinic_replies(text,bigint) from public;
grant execute on function public.submit_clinic_request(text,text,text,text,boolean,text) to anon, authenticated;
grant execute on function public.submit_clinic_chat(text,text,text) to anon, authenticated;
grant execute on function public.read_clinic_replies(text,bigint) to anon, authenticated;
