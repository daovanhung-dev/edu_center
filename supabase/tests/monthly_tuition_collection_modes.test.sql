begin;

select plan(14);

select ok(to_regclass('public.monthly_finance_tuition_class_settings') is not null,
  'per-class monthly tuition settings table exists');
select ok(coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.monthly_finance_tuition_class_settings')), false),
  'tuition settings have row-level security enabled');
select ok(has_table_privilege('authenticated', 'public.monthly_finance_tuition_class_settings', 'SELECT'),
  'authenticated users have read access subject to RLS');
select ok(not has_table_privilege('authenticated', 'public.monthly_finance_tuition_class_settings', 'INSERT'),
  'authenticated users cannot write settings through the Data API');
select ok(exists (select 1 from pg_policies where schemaname = 'public'
  and tablename = 'monthly_finance_tuition_class_settings' and cmd = 'SELECT'
  and qual like '%actor_has_permission%ACADEMIC_VIEW%'),
  'settings reads require the existing academic view permission');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.monthly_finance_tuition_class_settings'::regclass
  and contype = 'c' and pg_get_constraintdef(oid) like '%POSTPAID%' and pg_get_constraintdef(oid) like '%PREPAID%'),
  'collection mode is constrained to postpaid or prepaid');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.monthly_finance_tuition_class_settings'::regclass
  and contype = 'c' and pg_get_constraintdef(oid) like '%2026-11-01%'),
  'new tuition settings start at the November 2026 cutover');
select ok((select count(*) >= 5 from pg_trigger where not tgisinternal and tgname like '%invalidate_monthly_prepaid_tuition%'),
  'session, roster, membership, attendance, and student status changes invalidate confirmations');

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data
) values
  ('f0720000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'qa-tuition-admin@example.invalid', '', now(), now(), now(), '{}'::jsonb, '{}'::jsonb),
  ('f0720000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'qa-tuition-student@example.invalid', '', now(), now(), now(), '{}'::jsonb, '{}'::jsonb);

insert into public.students (id, user_id, student_code, full_name, status)
values ('f0720000-0000-0000-0000-000000000201', 'f0720000-0000-0000-0000-000000000002', 'QA-TUITION-S1', 'QA Tuition Student', 'ACTIVE');
insert into public.subjects (id, code, name, status)
values ('f0720000-0000-0000-0000-000000000301', 'QA-TUITION-SUBJECT', 'QA Tuition Subject', 'ACTIVE');
insert into public.grades (id, code, name, status)
values ('f0720000-0000-0000-0000-000000000302', 'QA-TUITION-GRADE', 'QA Tuition Grade', 'ACTIVE');
insert into public.classes (id, code, name, subject_id, grade_id, status)
values ('f0720000-0000-0000-0000-000000000401', 'QA-TUITION-CLASS', 'QA Tuition Class', 'f0720000-0000-0000-0000-000000000301', 'f0720000-0000-0000-0000-000000000302', 'ACTIVE');
insert into public.class_memberships (class_id, student_id, start_date, end_date, status)
values ('f0720000-0000-0000-0000-000000000401', 'f0720000-0000-0000-0000-000000000201', '2026-11-01', '2026-12-31', 'ACTIVE');
insert into public.sessions (id, class_id, scheduled_start_at, scheduled_end_at, status)
values
  ('f0720000-0000-0000-0000-000000000501', 'f0720000-0000-0000-0000-000000000401', '2026-11-05 17:00:00+07', '2026-11-05 19:00:00+07', 'COMPLETED'),
  ('f0720000-0000-0000-0000-000000000502', 'f0720000-0000-0000-0000-000000000401', '2026-12-05 17:00:00+07', '2026-12-05 19:00:00+07', 'SCHEDULED');
insert into public.session_students (session_id, student_id) values
  ('f0720000-0000-0000-0000-000000000501', 'f0720000-0000-0000-0000-000000000201');
insert into public.student_attendances (session_id, student_id, status, updated_by)
values ('f0720000-0000-0000-0000-000000000501', 'f0720000-0000-0000-0000-000000000201', 'PRESENT', 'f0720000-0000-0000-0000-000000000001');
insert into public.monthly_finance_tuition_class_settings (
  class_id, year, month, collection_mode, schedule_confirmed_at, schedule_confirmed_by, created_by
) values (
  'f0720000-0000-0000-0000-000000000401', 2026, 11, 'PREPAID', now(), 'f0720000-0000-0000-0000-000000000001', 'f0720000-0000-0000-0000-000000000001'
);

select is((select count(*)::integer from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401' and schedule_confirmed_at is not null), 1,
  'a prepaid schedule can be stored as confirmed');

update public.student_attendances set status = 'EXCUSED'
where session_id = 'f0720000-0000-0000-0000-000000000501' and student_id = 'f0720000-0000-0000-0000-000000000201';
select is((select schedule_confirmed_at from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401'), null,
  'changing source-month attendance clears the schedule confirmation');

update public.monthly_finance_tuition_class_settings set schedule_confirmed_at = now(), schedule_confirmed_by = 'f0720000-0000-0000-0000-000000000001'
where class_id = 'f0720000-0000-0000-0000-000000000401';
update public.sessions set scheduled_start_at = '2026-12-06 17:00:00+07', scheduled_end_at = '2026-12-06 19:00:00+07'
where id = 'f0720000-0000-0000-0000-000000000502';
select is((select schedule_confirmed_at from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401'), null,
  'moving a next-month session clears the schedule confirmation');

update public.monthly_finance_tuition_class_settings set schedule_confirmed_at = now(), schedule_confirmed_by = 'f0720000-0000-0000-0000-000000000001'
where class_id = 'f0720000-0000-0000-0000-000000000401';
insert into public.session_students (session_id, student_id)
values ('f0720000-0000-0000-0000-000000000502', 'f0720000-0000-0000-0000-000000000201');
select is((select schedule_confirmed_at from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401'), null,
  'changing the next-month roster clears the schedule confirmation');

update public.monthly_finance_tuition_class_settings set schedule_confirmed_at = now(), schedule_confirmed_by = 'f0720000-0000-0000-0000-000000000001'
where class_id = 'f0720000-0000-0000-0000-000000000401';
update public.class_memberships set start_date = '2026-11-02'
where class_id = 'f0720000-0000-0000-0000-000000000401' and student_id = 'f0720000-0000-0000-0000-000000000201';
select is((select schedule_confirmed_at from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401'), null,
  'changing membership dates clears the schedule confirmation');

update public.monthly_finance_tuition_class_settings set schedule_confirmed_at = now(), schedule_confirmed_by = 'f0720000-0000-0000-0000-000000000001'
where class_id = 'f0720000-0000-0000-0000-000000000401';
update public.students set status = 'INACTIVE' where id = 'f0720000-0000-0000-0000-000000000201';
select is((select schedule_confirmed_at from public.monthly_finance_tuition_class_settings
  where class_id = 'f0720000-0000-0000-0000-000000000401'), null,
  'changing student status clears the schedule confirmation');

select * from finish();
rollback;
