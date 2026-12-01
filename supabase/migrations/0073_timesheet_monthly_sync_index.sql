create index if not exists sessions_completed_scheduled_start_idx
  on public.sessions (scheduled_start_at)
  where status = 'COMPLETED';

comment on index public.sessions_completed_scheduled_start_idx is
  'Supports month-bounded timesheet approval summaries and synchronization for completed sessions.';
