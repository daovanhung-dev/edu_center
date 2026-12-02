begin;

-- Roster editing and synchronization now run through admin-session-roster,
-- which validates the future SCHEDULED window and performs the write atomically.
revoke all on function public.admin_update_session_student_roster(uuid, uuid[])
  from public, anon, authenticated, service_role;
revoke all on function public.admin_sync_session_student_roster(uuid)
  from public, anon, authenticated, service_role;

comment on function public.admin_update_session_student_roster(uuid, uuid[]) is
  'Legacy API disabled. Admin roster edits are handled by the admin-session-roster Edge Function.';
comment on function public.admin_sync_session_student_roster(uuid) is
  'Legacy API disabled. Admin roster synchronization is handled by the admin-session-roster Edge Function.';

commit;
