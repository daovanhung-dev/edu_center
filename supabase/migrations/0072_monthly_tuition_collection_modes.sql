begin;

create table public.monthly_finance_tuition_class_settings (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  collection_mode text not null default 'POSTPAID' check (collection_mode in ('POSTPAID', 'PREPAID')),
  schedule_confirmed_at timestamptz,
  schedule_confirmed_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, year, month),
  check (make_date(year::integer, month::integer, 1) >= date '2026-11-01')
);

create index monthly_finance_tuition_class_settings_period_idx
  on public.monthly_finance_tuition_class_settings(year, month, class_id);

create trigger monthly_finance_tuition_class_settings_set_updated_at
  before update on public.monthly_finance_tuition_class_settings
  for each row execute function public.set_updated_at();

alter table public.monthly_finance_tuition_class_settings enable row level security;
revoke all on public.monthly_finance_tuition_class_settings from anon, authenticated;
grant select on public.monthly_finance_tuition_class_settings to authenticated;
grant all on public.monthly_finance_tuition_class_settings to service_role;

create policy monthly_finance_tuition_class_settings_admin_select
  on public.monthly_finance_tuition_class_settings for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));

create or replace function public.invalidate_monthly_prepaid_tuition_for_date(
  p_class_id uuid,
  p_service_date date
)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  update public.monthly_finance_tuition_class_settings setting
  set schedule_confirmed_at = null,
      schedule_confirmed_by = null
  where setting.class_id = p_class_id
    and setting.collection_mode = 'PREPAID'
    and setting.schedule_confirmed_at is not null
    and make_date(setting.year::integer, setting.month::integer, 1) <= p_service_date
    and (make_date(setting.year::integer, setting.month::integer, 1) + interval '2 months')::date > p_service_date;
$$;

create or replace function public.invalidate_monthly_prepaid_tuition_for_membership(
  p_class_id uuid,
  p_start_date date,
  p_end_date date
)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  update public.monthly_finance_tuition_class_settings setting
  set schedule_confirmed_at = null,
      schedule_confirmed_by = null
  where setting.class_id = p_class_id
    and setting.collection_mode = 'PREPAID'
    and setting.schedule_confirmed_at is not null
    and make_date(setting.year::integer, setting.month::integer, 1) <= coalesce(p_end_date, 'infinity'::date)
    and (make_date(setting.year::integer, setting.month::integer, 1) + interval '2 months')::date > p_start_date;
$$;

create or replace function public.invalidate_monthly_prepaid_tuition_session()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op <> 'INSERT' then
    perform public.invalidate_monthly_prepaid_tuition_for_date(
      old.class_id,
      (old.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
    );
  end if;
  if tg_op <> 'DELETE' then
    perform public.invalidate_monthly_prepaid_tuition_for_date(
      new.class_id,
      (new.scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
    );
  end if;
  return null;
end;
$$;

create trigger sessions_invalidate_monthly_prepaid_tuition
  after insert or delete or update of class_id, scheduled_start_at, scheduled_end_at, status on public.sessions
  for each row execute function public.invalidate_monthly_prepaid_tuition_session();

create or replace function public.invalidate_monthly_prepaid_tuition_roster()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_session_id uuid;
  v_class_id uuid;
  v_scheduled_start_at timestamptz;
begin
  if tg_op <> 'INSERT' then
    v_session_id := old.session_id;
    select s.class_id, s.scheduled_start_at into v_class_id, v_scheduled_start_at
    from public.sessions s where s.id = v_session_id;
    if found then
      perform public.invalidate_monthly_prepaid_tuition_for_date(
        v_class_id, (v_scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
      );
    end if;
  end if;
  if tg_op <> 'DELETE' then
    v_session_id := new.session_id;
    select s.class_id, s.scheduled_start_at into v_class_id, v_scheduled_start_at
    from public.sessions s where s.id = v_session_id;
    if found then
      perform public.invalidate_monthly_prepaid_tuition_for_date(
        v_class_id, (v_scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
      );
    end if;
  end if;
  return null;
end;
$$;

create trigger session_students_invalidate_monthly_prepaid_tuition
  after insert or delete or update of session_id, student_id on public.session_students
  for each row execute function public.invalidate_monthly_prepaid_tuition_roster();

create or replace function public.invalidate_monthly_prepaid_tuition_membership()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op <> 'INSERT' then
    perform public.invalidate_monthly_prepaid_tuition_for_membership(old.class_id, old.start_date, old.end_date);
  end if;
  if tg_op <> 'DELETE' then
    perform public.invalidate_monthly_prepaid_tuition_for_membership(new.class_id, new.start_date, new.end_date);
  end if;
  return null;
end;
$$;

create trigger class_memberships_invalidate_monthly_prepaid_tuition
  after insert or delete or update of class_id, student_id, start_date, end_date, status on public.class_memberships
  for each row execute function public.invalidate_monthly_prepaid_tuition_membership();

create or replace function public.invalidate_monthly_prepaid_tuition_student_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_membership record;
begin
  for v_membership in
    select membership.class_id, membership.start_date, membership.end_date
    from public.class_memberships membership
    where membership.student_id = new.id
  loop
    perform public.invalidate_monthly_prepaid_tuition_for_membership(
      v_membership.class_id, v_membership.start_date, v_membership.end_date
    );
  end loop;
  return null;
end;
$$;

create trigger students_invalidate_monthly_prepaid_tuition
  after update of status on public.students
  for each row when (old.status is distinct from new.status)
  execute function public.invalidate_monthly_prepaid_tuition_student_status();

create or replace function public.invalidate_monthly_prepaid_tuition_attendance()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_session_id uuid;
  v_class_id uuid;
  v_scheduled_start_at timestamptz;
begin
  if tg_op <> 'INSERT' then
    v_session_id := old.session_id;
    select s.class_id, s.scheduled_start_at into v_class_id, v_scheduled_start_at
    from public.sessions s where s.id = v_session_id;
    if found then
      perform public.invalidate_monthly_prepaid_tuition_for_date(
        v_class_id, (v_scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
      );
    end if;
  end if;
  if tg_op <> 'DELETE' then
    v_session_id := new.session_id;
    select s.class_id, s.scheduled_start_at into v_class_id, v_scheduled_start_at
    from public.sessions s where s.id = v_session_id;
    if found then
      perform public.invalidate_monthly_prepaid_tuition_for_date(
        v_class_id, (v_scheduled_start_at at time zone 'Asia/Ho_Chi_Minh')::date
      );
    end if;
  end if;
  return null;
end;
$$;

create trigger student_attendances_invalidate_monthly_prepaid_tuition
  after insert or delete or update of session_id, student_id, status on public.student_attendances
  for each row execute function public.invalidate_monthly_prepaid_tuition_attendance();

revoke all on function public.invalidate_monthly_prepaid_tuition_for_date(uuid, date) from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_for_membership(uuid, date, date) from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_session() from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_roster() from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_membership() from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_student_status() from public, anon, authenticated;
revoke all on function public.invalidate_monthly_prepaid_tuition_attendance() from public, anon, authenticated;

comment on table public.monthly_finance_tuition_class_settings is
  'Collection mode and schedule confirmation for per-session tuition from November 2026 onward; writes are handled by admin-monthly-finance.';

commit;
