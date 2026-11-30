begin;

create or replace function public.prevent_admin_finalized_roster_assignment_changes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id uuid;
  v_assignment_correction_session_id uuid;
  v_delete_session_id uuid;
begin
  v_assignment_correction_session_id := nullif(
    current_setting('hvc.admin_session_teacher_correction_session_id', true),
    ''
  )::uuid;

  if tg_op = 'UPDATE' then
    if tg_table_name = 'session_staff'
       and old.session_id = new.session_id
       and old.session_id = v_assignment_correction_session_id
       and auth.uid() is not null
       and public.actor_has_permission(auth.uid(), 'CLASS_MANAGE')
       and public.actor_has_permission(auth.uid(), 'TIMESHEET_APPROVE') then
      return new;
    end if;

    if exists (
      select 1 from public.session_staff ss
      where ss.session_id in (old.session_id, new.session_id)
        and ss.timesheet_eligible is not null
    ) then
      raise exception 'ADMIN_ATTENDANCE_ASSIGNMENTS_LOCKED';
    end if;
  elsif tg_op = 'DELETE' then
    v_session_id := old.session_id;
    v_delete_session_id := nullif(current_setting('hvc.admin_delete_session_id', true), '')::uuid;

    if tg_table_name = 'session_staff'
       and v_assignment_correction_session_id = v_session_id
       and auth.uid() is not null
       and public.actor_has_permission(auth.uid(), 'CLASS_MANAGE')
       and public.actor_has_permission(auth.uid(), 'TIMESHEET_APPROVE') then
      return old;
    end if;

    if v_delete_session_id = v_session_id
       and auth.uid() is not null
       and public.actor_has_permission(auth.uid(), 'CLASS_MANAGE') then
      return old;
    end if;
  else
    v_session_id := new.session_id;

    if tg_table_name = 'session_staff'
       and v_assignment_correction_session_id = v_session_id
       and auth.uid() is not null
       and public.actor_has_permission(auth.uid(), 'CLASS_MANAGE')
       and public.actor_has_permission(auth.uid(), 'TIMESHEET_APPROVE') then
      return new;
    end if;
  end if;

  if tg_op <> 'UPDATE' and exists (
    select 1 from public.session_staff ss
    where ss.session_id = v_session_id and ss.timesheet_eligible is not null
  ) then
    raise exception 'ADMIN_ATTENDANCE_ASSIGNMENTS_LOCKED';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

comment on function public.prevent_admin_finalized_roster_assignment_changes() is
  'Locks finalized session roster and teacher assignments; the audited Admin teacher-correction Edge Function may update only session_staff for its transaction-scoped session.';

commit;
