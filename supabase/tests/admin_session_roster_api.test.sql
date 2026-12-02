begin;
select plan(2);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.admin_update_session_student_roster(uuid,uuid[])',
    'execute'
  ),
  'authenticated users cannot bypass the scheduled-session guard through the legacy update RPC'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.admin_sync_session_student_roster(uuid)',
    'execute'
  ),
  'authenticated users cannot bypass the scheduled-session guard through the legacy sync RPC'
);

select * from finish();
rollback;
