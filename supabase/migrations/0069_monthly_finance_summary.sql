begin;

create table public.monthly_finance_student_rates (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  monthly_fee bigint not null check (monthly_fee >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id, year, month)
);

create table public.monthly_finance_staff_rates (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  staff_id uuid not null references public.staff(id) on delete restrict,
  year smallint not null check (year between 2000 and 2200),
  month smallint not null check (month between 1 and 12),
  session_fee bigint not null check (session_fee >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, staff_id, year, month)
);

create table public.monthly_finance_entries (
  id uuid primary key default gen_random_uuid(),
  direction public.transaction_direction not null,
  entry_type text not null check (entry_type in ('MANUAL', 'TUITION_PAYMENT', 'STAFF_PAYMENT')),
  category text not null check (length(btrim(category)) between 1 and 80),
  amount bigint not null check (amount > 0),
  transaction_date date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  payment_method public.payment_method,
  description text,
  class_id uuid references public.classes(id) on delete restrict,
  student_id uuid references public.students(id) on delete restrict,
  staff_id uuid references public.staff(id) on delete restrict,
  student_rate_id uuid references public.monthly_finance_student_rates(id) on delete restrict,
  staff_rate_id uuid references public.monthly_finance_staff_rates(id) on delete restrict,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  archived_at timestamptz,
  archived_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (entry_type = 'MANUAL' and student_rate_id is null and staff_rate_id is null)
    or (entry_type = 'TUITION_PAYMENT' and direction = 'INCOME' and student_rate_id is not null and staff_rate_id is null)
    or (entry_type = 'STAFF_PAYMENT' and direction = 'EXPENSE' and staff_rate_id is not null and student_rate_id is null)
  ),
  check ((entry_type = 'MANUAL') or payment_method is not null)
);

create index monthly_finance_student_rates_period_idx
  on public.monthly_finance_student_rates(year, month, class_id);
create index monthly_finance_staff_rates_period_idx
  on public.monthly_finance_staff_rates(year, month, class_id);
create index monthly_finance_entries_date_idx
  on public.monthly_finance_entries(transaction_date, direction)
  where archived_at is null;
create index monthly_finance_entries_student_rate_idx
  on public.monthly_finance_entries(student_rate_id)
  where archived_at is null and student_rate_id is not null;
create index monthly_finance_entries_staff_rate_idx
  on public.monthly_finance_entries(staff_rate_id)
  where archived_at is null and staff_rate_id is not null;

create trigger monthly_finance_student_rates_set_updated_at
  before update on public.monthly_finance_student_rates
  for each row execute function public.set_updated_at();
create trigger monthly_finance_staff_rates_set_updated_at
  before update on public.monthly_finance_staff_rates
  for each row execute function public.set_updated_at();
create trigger monthly_finance_entries_set_updated_at
  before update on public.monthly_finance_entries
  for each row execute function public.set_updated_at();

alter table public.monthly_finance_student_rates enable row level security;
alter table public.monthly_finance_staff_rates enable row level security;
alter table public.monthly_finance_entries enable row level security;

revoke all on public.monthly_finance_student_rates, public.monthly_finance_staff_rates,
  public.monthly_finance_entries from anon, authenticated;
grant select on public.monthly_finance_student_rates, public.monthly_finance_staff_rates,
  public.monthly_finance_entries to authenticated;
grant all on public.monthly_finance_student_rates, public.monthly_finance_staff_rates,
  public.monthly_finance_entries to service_role;

create policy monthly_finance_student_rates_admin_select
  on public.monthly_finance_student_rates for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));
create policy monthly_finance_staff_rates_admin_select
  on public.monthly_finance_staff_rates for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));
create policy monthly_finance_entries_admin_select
  on public.monthly_finance_entries for select to authenticated
  using (public.actor_has_permission(auth.uid(), 'ACADEMIC_VIEW'));

comment on table public.monthly_finance_student_rates is
  'Monthly tuition input for the active continuous-learning class model; independent of legacy ClassMonth records.';
comment on table public.monthly_finance_staff_rates is
  'Monthly per-session pay input by class and assigned staff.';
comment on table public.monthly_finance_entries is
  'Admin-only cash ledger for manual entries and partial tuition/payroll payments.';

commit;
