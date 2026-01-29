-- ============================================================================
-- Eval Consolidated Row Level Security (RLS) Policies
-- ============================================================================
-- This script consolidates all RLS policies for the Eval platform.
-- Apply this in the Supabase SQL editor with the postgres role.
--
-- Includes:
-- - Core Eval table RLS (blocks direct client access)
-- - Support system RLS (user access to own tickets, superadmin access to all)
-- - Memory agent RLS (blocks direct client access)
--
-- The backend uses the service_role key which bypasses RLS.
-- ============================================================================

-- ============================================================================
-- CORE Eval TABLES - Enable RLS and revoke public access
-- ============================================================================
-- These tables are managed entirely by the backend service.
-- Direct access via anon/authenticated keys is blocked
do $$
declare
  t text;
begin
  foreach t in array array[
    'Eval_config',
    'Eval_schools',
    'Eval_users',
    'Eval_user_focus_topics',
    'Eval_sessions',
    'Eval_classes',
    'Eval_class_teachers',
    'Eval_class_students',
    'Eval_tests',
    'Eval_courses',
    'Eval_assignments',
    'Eval_quiz_sessions',
    'Eval_quiz_responses',
    'Eval_audit',
    'Eval_test_requests',
    'Eval_generation_jobs',
    'Eval_generation_job_files',
    'Eval_bot_projects',
    'Eval_bot_conversations',
    'Eval_bot_messages',
    'Eval_bot_project_files'
  ]
  loop
    execute format('alter table public.%I enable row level security;', lower(t));
    execute format('revoke all on table public.%I from anon;', lower(t));
    execute format('revoke all on table public.%I from authenticated;', lower(t));
  end loop;
end $$;

-- ============================================================================
-- SUPPORT SYSTEM RLS POLICIES
-- ============================================================================

-- Enable RLS on support tables
alter table public.eval_support_tickets enable row level security;
alter table public.eval_support_responses enable row level security;
alter table public.eval_support_activity enable row level security;

-- ----------------------------------------------------------------------------
-- Support Tickets Policies
-- ----------------------------------------------------------------------------

-- Users can view their own tickets
drop policy if exists "Users can view own tickets" on public.eval_support_tickets;
create policy "Users can view own tickets"
  on public.eval_support_tickets
  for select
  to authenticated
  using (user_id = auth.uid());

-- Superadmins can view all tickets
drop policy if exists "Superadmins can view all tickets" on public.eval_support_tickets;
create policy "Superadmins can view all tickets"
  on public.eval_support_tickets
  for select
  to authenticated
  using (
    exists (
      select 1 from public.eval_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- Users can create their own tickets
drop policy if exists "Users can create tickets" on public.eval_support_tickets;
create policy "Users can create tickets"
  on public.eval_support_tickets
  for insert
  to authenticated
  with check (user_id = auth.uid());

-- Superadmins can update any ticket
drop policy if exists "Superadmins can update tickets" on public.eval_support_tickets;
create policy "Superadmins can update tickets"
  on public.eval_support_tickets
  for update
  to authenticated
  using (
    exists (
      select 1 from public.eval_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- ----------------------------------------------------------------------------
-- Support Responses Policies
-- ----------------------------------------------------------------------------

-- Users can view responses to their own tickets (non-internal only)
drop policy if exists "Users can view own ticket responses" on public.eval_support_responses;
create policy "Users can view own ticket responses"
  on public.eval_support_responses
  for select
  to authenticated
  using (
    ticket_id in (
      select id from public.eval_support_tickets
      where user_id = auth.uid()
    )
    and is_internal = false
  );

-- Superadmins can view all responses
drop policy if exists "Superadmins can view all responses" on public.eval_support_responses;
create policy "Superadmins can view all responses"
  on public.eval_support_responses
  for select
  to authenticated
  using (
    exists (
      select 1 from public.eval_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- Superadmins can create responses
drop policy if exists "Superadmins can create responses" on public.eval_support_responses;
create policy "Superadmins can create responses"
  on public.eval_support_responses
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.eval_users
      where id = auth.uid() and role = 'superadmin'
    )
    and responder_id = auth.uid()
  );

-- Users can reply to their own tickets (non-internal responses only)
drop policy if exists "Users can reply to own tickets" on public.eval_support_responses;
create policy "Users can reply to own tickets"
  on public.eval_support_responses
  for insert
  to authenticated
  with check (
    ticket_id in (
      select id from public.eval_support_tickets
      where user_id = auth.uid()
    )
    and responder_id = auth.uid()
    and is_internal = false
  );

-- ----------------------------------------------------------------------------
-- Support Activity Policies
-- ----------------------------------------------------------------------------

-- Users can view activity for their own tickets
drop policy if exists "Users can view own ticket activity" on public.eval_support_activity;
create policy "Users can view own ticket activity"
  on public.eval_support_activity
  for select
  to authenticated
  using (
    ticket_id in (
      select id from public.eval_support_tickets
      where user_id = auth.uid()
    )
  );

-- Superadmins can view all activity
drop policy if exists "Superadmins can view all activity" on public.eval_support_activity;
create policy "Superadmins can view all activity"
  on public.eval_support_activity
  for select
  to authenticated
  using (
    exists (
      select 1 from public.eval_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- System can insert activity (triggers use SECURITY DEFINER)
drop policy if exists "System can insert activity" on public.eval_support_activity;
create policy "System can insert activity"
  on public.eval_support_activity
  for insert
  to authenticated
  with check (true);

-- ============================================================================
-- MEMORY AGENT RLS - Enable RLS and revoke public access
-- ============================================================================
-- Memory agent tables are managed entirely by the backend service.
-- Direct access via anon/authenticated keys is blocked.

do $$
declare
  t text;
begin
  foreach t in array array[
    'Eval_memory_events',
    'Eval_student_concept_state',
    'Eval_student_misconceptions',
    'Eval_student_session_summaries',
    'Eval_student_preferences',
    'Eval_student_action_plans',
    'Eval_memory_reflections'
  ]
  loop
    execute format('alter table public.%I enable row level security;', lower(t));
    execute format('revoke all on table public.%I from anon;', lower(t));
    execute format('revoke all on table public.%I from authenticated;', lower(t));
  end loop;
end $$;

-- ============================================================================
-- CLEANUP: Drop obsolete RLS policies
-- ============================================================================
-- This section drops policies that may exist on tables that are no longer
-- part of the schema or have been replaced.

do $$
declare
  pol record;
begin
  -- Drop policies on tables that no longer exist in our schema
  if exists (select 1 from pg_views where schemaname = 'pg_catalog' and viewname = 'policies') then
    for pol in 
      select schemaname, tablename, policyname
      from pg_policies
      where schemaname = 'public'
        and tablename like 'eval_%'
        and tablename not in (
          'eval_config',
          'eval_users',
          'eval_user_focus_topics',
          'eval_sessions',
          'eval_classes',
          'eval_class_teachers',
          'eval_class_students',
          'eval_tests',
          'eval_courses',
          'eval_assignments',
          'eval_quiz_sessions',
          'eval_quiz_responses',
          'eval_audit',
          'eval_test_requests',
          'eval_generation_jobs',
          'eval_generation_job_files',
          'eval_bot_projects',
          'eval_bot_conversations',
          'eval_bot_messages',
          'eval_bot_project_files',
          'eval_support_tickets',
          'eval_support_responses',
          'eval_support_activity',
          'eval_memory_events',
          'eval_student_concept_state',
          'eval_student_misconceptions',
          'eval_student_session_summaries',
          'eval_student_preferences',
          'eval_student_action_plans',
          'eval_memory_reflections'
        )
    loop
      begin
        execute format('drop policy if exists %I on public.%I;', pol.policyname, pol.tablename);
        raise notice 'Dropped obsolete policy: % on %', pol.policyname, pol.tablename;
      exception when others then
        raise notice 'Could not drop policy % on %: %', pol.policyname, pol.tablename, sqlerrm;
      end;
    end loop;
  end if;
exception when others then
  raise notice 'Skipping policy cleanup: %', sqlerrm;
end $$;

-- Drop policies on storage.objects for buckets that no longer exist
-- Note: This requires ownership or superuser privileges on storage.objects
do $$
declare
  pol record;
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects')
     and exists (select 1 from pg_views where schemaname = 'pg_catalog' and viewname = 'policies') then
    for pol in
      select policyname
      from pg_policies
      where schemaname = 'storage'
        and tablename = 'objects'
        and policyname like 'Eval_%'
        and policyname not in (
          'Eval_course_upload_insert',
          'Eval_course_upload_select',
          'Eval_course_upload_delete',
          'Eval_profile_photo_insert',
          'Eval_profile_photo_select',
          'Eval_profile_photo_delete',
          'Eval_support_screenshot_upload',
          'Eval_support_screenshot_read_own',
          'Eval_support_screenshot_read_superadmin',
          'Eval_support_screenshot_delete'
        )
    loop
      begin
        execute format('drop policy if exists %I on storage.objects;', pol.policyname);
        raise notice 'Dropped obsolete storage policy: %', pol.policyname;
      exception
        when insufficient_privilege then
          raise notice 'Skipping drop of storage policy % - insufficient privileges', pol.policyname;
        when others then
          raise notice 'Could not drop storage policy %: %', pol.policyname, sqlerrm;
      end;
    end loop;
  end if;
exception when others then
  raise notice 'Skipping storage policy cleanup: %', sqlerrm;
end $$;
