begin;

create table public.monthly_finance_tuition_student_adjustments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  adjustment_amount bigint not null check (adjustment_amount <> 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id, year, month)
);

create index monthly_finance_tuition_student_adjustments_period_idx
  on public.monthly_finance_tuition_student_adjustments(year, month, class_id);

create trigger monthly_finance_tuition_student_adjustments_set_updated_at
  before update on public.monthly_finance_tuition_student_adjustments
  for each row execute function public.set_updated_at();

alter table public.monthly_finance_tuition_student_adjustments enable row level security;
revoke all on public.monthly_finance_tuition_student_adjustments from anon, authenticated;
grant select on public.monthly_finance_tuition_student_adjustments to authenticated;
grant all on public.monthly_finance_tuition_student_adjustments to service_role;

create policy monthly_finance_tuition_student_adjustments_admin_select
  on public.monthly_finance_tuition_student_adjustments for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));

comment on table public.monthly_finance_tuition_student_adjustments is
  'Signed VND tuition adjustment and reason for one student, class, and billing month; writes use admin-monthly-finance.';

commit;
