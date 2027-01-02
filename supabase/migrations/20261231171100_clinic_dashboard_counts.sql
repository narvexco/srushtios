-- Calculate dashboard totals in Postgres so mobile clients do not download all appointments.
create or replace function public.clinic_dashboard_counts()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with d as (select (now() at time zone 'Asia/Kolkata')::date as today)
  select jsonb_build_object(
    'noShow30', count(*) filter (where a.request_type = 'appointment' and a.date between (d.today - 30)::text and d.today::text and a.status = 'no_show'),
    'total30', count(*) filter (where a.request_type = 'appointment' and a.date between (d.today - 30)::text and d.today::text and a.status <> 'cancelled'),
    'newAll', count(*) filter (where a.status = 'new'),
    'upcoming', count(*) filter (where a.date >= d.today::text and a.request_type = 'appointment' and a.status in ('new','confirmed'))
  )
  from public.appointments a cross join d
  where (select public.is_clinic_staff())
$$;
revoke all on function public.clinic_dashboard_counts() from public, anon;
grant execute on function public.clinic_dashboard_counts() to authenticated;
