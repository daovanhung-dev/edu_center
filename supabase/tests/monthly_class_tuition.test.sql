begin;

select plan(10);

select ok(to_regclass('public.monthly_finance_tuition_class_rates') is not null,
  'class per-session tuition table exists');
select ok(to_regclass('public.monthly_finance_tuition_student_discounts') is not null,
  'student discount table exists');
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.monthly_finance_tuition_class_rates')), false)
  and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.monthly_finance_tuition_student_discounts')), false),
  'both new configuration tables have row-level security enabled');
select ok(has_table_privilege('authenticated', 'public.monthly_finance_tuition_class_rates', 'SELECT')
  and has_table_privilege('authenticated', 'public.monthly_finance_tuition_student_discounts', 'SELECT'),
  'authenticated users may read configuration subject to RLS');
select ok(not has_table_privilege('authenticated', 'public.monthly_finance_tuition_class_rates', 'INSERT')
  and not has_table_privilege('authenticated', 'public.monthly_finance_tuition_student_discounts', 'INSERT'),
  'authenticated users cannot write configuration through the Data API');
select ok((select count(*) = 2 from pg_policies
  where schemaname = 'public'
    and tablename in ('monthly_finance_tuition_class_rates', 'monthly_finance_tuition_student_discounts')
    and cmd = 'SELECT'
    and qual like '%actor_has_permission%ACADEMIC_VIEW%'),
  'both new configuration tables restrict reads to academic viewers');
select ok(exists (select 1 from pg_constraint
  where conrelid = 'public.monthly_finance_tuition_class_rates'::regclass
    and contype = 'c' and pg_get_constraintdef(oid) like '%2026-11-01%'),
  'class rates cannot be created before the November 2026 cutover');
select ok(exists (select 1 from pg_constraint
  where conrelid = 'public.monthly_finance_tuition_student_discounts'::regclass
    and contype = 'c' and pg_get_constraintdef(oid) like '%discount_percent%100%'),
  'student discounts have a database range constraint');
select ok(exists (select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'monthly_finance_entries'
    and column_name = 'class_tuition_rate_id'),
  'finance entries can link new tuition payments to the class rate');
select ok(exists (select 1 from pg_constraint
  where conrelid = 'public.monthly_finance_entries'::regclass
    and conname = 'monthly_finance_entries_rate_link_check'),
  'finance entries retain the legacy link and support the new exclusive tuition link');

select * from finish();
rollback;
