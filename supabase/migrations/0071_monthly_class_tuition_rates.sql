begin;

create table public.monthly_finance_tuition_class_rates (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  session_fee bigint not null check (session_fee >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, year, month),
  unique (id, class_id),
  check (make_date(year::integer, month::integer, 1) >= date '2026-11-01')
);

create table public.monthly_finance_tuition_student_discounts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  discount_percent smallint not null check (discount_percent between 0 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id, year, month),
  check (make_date(year::integer, month::integer, 1) >= date '2026-11-01')
);

create index monthly_finance_tuition_class_rates_period_idx
  on public.monthly_finance_tuition_class_rates(year, month, class_id);
create index monthly_finance_tuition_student_discounts_period_idx
  on public.monthly_finance_tuition_student_discounts(year, month, class_id);

create trigger monthly_finance_tuition_class_rates_set_updated_at
  before update on public.monthly_finance_tuition_class_rates
  for each row execute function public.set_updated_at();
create trigger monthly_finance_tuition_student_discounts_set_updated_at
  before update on public.monthly_finance_tuition_student_discounts
  for each row execute function public.set_updated_at();

alter table public.monthly_finance_entries
  add column class_tuition_rate_id uuid;

alter table public.monthly_finance_entries
  add constraint monthly_finance_entries_class_tuition_rate_fk
  foreign key (class_tuition_rate_id, class_id)
  references public.monthly_finance_tuition_class_rates(id, class_id)
  on delete restrict;

do $$
declare
  v_constraint_name text;
begin
  select conname into v_constraint_name
  from pg_constraint
  where conrelid = 'public.monthly_finance_entries'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%student_rate_id IS NOT NULL%'
  limit 1;

  if v_constraint_name is null then
    raise exception 'Could not find the existing monthly finance target constraint';
  end if;

  execute format('alter table public.monthly_finance_entries drop constraint %I', v_constraint_name);
end;
$$;

alter table public.monthly_finance_entries
  add constraint monthly_finance_entries_rate_link_check
  check (
    (entry_type = 'MANUAL'
      and student_rate_id is null
      and class_tuition_rate_id is null
      and staff_rate_id is null)
    or (entry_type = 'TUITION_PAYMENT'
      and direction = 'INCOME'
      and (
        (student_rate_id is not null and class_tuition_rate_id is null)
        or (student_rate_id is null and class_tuition_rate_id is not null and student_id is not null)
      )
      and staff_rate_id is null)
    or (entry_type = 'STAFF_PAYMENT'
      and direction = 'EXPENSE'
      and staff_rate_id is not null
      and student_rate_id is null
      and class_tuition_rate_id is null)
  );

create index monthly_finance_entries_class_tuition_rate_idx
  on public.monthly_finance_entries(class_tuition_rate_id, student_id)
  where archived_at is null and class_tuition_rate_id is not null;

alter table public.monthly_finance_tuition_class_rates enable row level security;
alter table public.monthly_finance_tuition_student_discounts enable row level security;

revoke all on public.monthly_finance_tuition_class_rates,
  public.monthly_finance_tuition_student_discounts from anon, authenticated;
grant select on public.monthly_finance_tuition_class_rates,
  public.monthly_finance_tuition_student_discounts to authenticated;
grant all on public.monthly_finance_tuition_class_rates,
  public.monthly_finance_tuition_student_discounts to service_role;

create policy monthly_finance_tuition_class_rates_admin_select
  on public.monthly_finance_tuition_class_rates for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));
create policy monthly_finance_tuition_student_discounts_admin_select
  on public.monthly_finance_tuition_student_discounts for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));

comment on table public.monthly_finance_tuition_class_rates is
  'Per-session tuition configured once per class and month from November 2026 onward.';
comment on table public.monthly_finance_tuition_student_discounts is
  'Monthly tuition discount percentage for one student in one class from November 2026 onward.';
comment on column public.monthly_finance_entries.class_tuition_rate_id is
  'Class tuition rate for a student payment in the per-session tuition model; legacy student_rate_id entries remain unchanged.';

commit;
