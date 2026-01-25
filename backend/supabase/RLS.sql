-- ============================================================================
-- EFAIX Consolidated Row Level Security (RLS) Policies
-- ============================================================================
-- This script consolidates all RLS policies for the EFAIX platform.
-- Apply this in the Supabase SQL editor with the postgres role.
--
-- Includes:
-- - Core EFAIX table RLS (blocks direct client access)
-- - Support system RLS (user access to own tickets, superadmin access to all)
-- - Memory agent RLS (blocks direct client access)
--
-- The backend uses the service_role key which bypasses RLS.
-- ============================================================================

-- ============================================================================
-- CORE EFAIX TABLES - Enable RLS and revoke public access
-- ============================================================================
-- These tables are managed entirely by the backend service.
-- Direct access via anon/authenticated keys is blocked
do $$
declare
  t text;
begin
  foreach t in array array[
    'EFAIX_config',
    'EFAIX_schools',
    'EFAIX_users',
    'EFAIX_user_focus_topics',
    'EFAIX_sessions',
    'EFAIX_classes',
    'EFAIX_class_teachers',
    'EFAIX_class_students',
    'EFAIX_tests',
    'EFAIX_courses',
    'EFAIX_assignments',
    'EFAIX_quiz_sessions',
    'EFAIX_quiz_responses',
    'EFAIX_audit',
    'EFAIX_test_requests',
    'EFAIX_generation_jobs',
    'EFAIX_generation_job_files',
    'EFAIX_bot_projects',
    'EFAIX_bot_conversations',
    'EFAIX_bot_messages',
    'EFAIX_bot_project_files'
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
alter table public.efaix_support_tickets enable row level security;
alter table public.efaix_support_responses enable row level security;
alter table public.efaix_support_activity enable row level security;

-- ----------------------------------------------------------------------------
-- Support Tickets Policies
-- ----------------------------------------------------------------------------

-- Users can view their own tickets
drop policy if exists "Users can view own tickets" on public.efaix_support_tickets;
create policy "Users can view own tickets"
  on public.efaix_support_tickets
  for select
  to authenticated
  using (user_id = auth.uid());

-- Superadmins can view all tickets
drop policy if exists "Superadmins can view all tickets" on public.efaix_support_tickets;
create policy "Superadmins can view all tickets"
  on public.efaix_support_tickets
  for select
  to authenticated
  using (
    exists (
      select 1 from public.efaix_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- Users can create their own tickets
drop policy if exists "Users can create tickets" on public.efaix_support_tickets;
create policy "Users can create tickets"
  on public.efaix_support_tickets
  for insert
  to authenticated
  with check (user_id = auth.uid());

-- Superadmins can update any ticket
drop policy if exists "Superadmins can update tickets" on public.efaix_support_tickets;
create policy "Superadmins can update tickets"
  on public.efaix_support_tickets
  for update
  to authenticated
  using (
    exists (
      select 1 from public.efaix_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- ----------------------------------------------------------------------------
-- Support Responses Policies
-- ----------------------------------------------------------------------------

-- Users can view responses to their own tickets (non-internal only)
drop policy if exists "Users can view own ticket responses" on public.efaix_support_responses;
create policy "Users can view own ticket responses"
  on public.efaix_support_responses
  for select
  to authenticated
  using (
    ticket_id in (
      select id from public.efaix_support_tickets
      where user_id = auth.uid()
    )
    and is_internal = false
  );

-- Superadmins can view all responses
drop policy if exists "Superadmins can view all responses" on public.efaix_support_responses;
create policy "Superadmins can view all responses"
  on public.efaix_support_responses
  for select
  to authenticated
  using (
    exists (
      select 1 from public.efaix_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- Superadmins can create responses
drop policy if exists "Superadmins can create responses" on public.efaix_support_responses;
create policy "Superadmins can create responses"
  on public.efaix_support_responses
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.efaix_users
      where id = auth.uid() and role = 'superadmin'
    )
    and responder_id = auth.uid()
  );

-- Users can reply to their own tickets (non-internal responses only)
drop policy if exists "Users can reply to own tickets" on public.efaix_support_responses;
create policy "Users can reply to own tickets"
  on public.efaix_support_responses
  for insert
  to authenticated
  with check (
    ticket_id in (
      select id from public.efaix_support_tickets
      where user_id = auth.uid()
    )
    and responder_id = auth.uid()
    and is_internal = false
  );

-- ----------------------------------------------------------------------------
-- Support Activity Policies
-- ----------------------------------------------------------------------------

-- Users can view activity for their own tickets
drop policy if exists "Users can view own ticket activity" on public.efaix_support_activity;
create policy "Users can view own ticket activity"
  on public.efaix_support_activity
  for select
  to authenticated
  using (
    ticket_id in (
      select id from public.efaix_support_tickets
      where user_id = auth.uid()
    )
  );

-- Superadmins can view all activity
drop policy if exists "Superadmins can view all activity" on public.efaix_support_activity;
create policy "Superadmins can view all activity"
  on public.efaix_support_activity
  for select
  to authenticated
  using (
    exists (
      select 1 from public.efaix_users
      where id = auth.uid() and role = 'superadmin'
    )
  );

-- System can insert activity (triggers use SECURITY DEFINER)
drop policy if exists "System can insert activity" on public.efaix_support_activity;
create policy "System can insert activity"
  on public.efaix_support_activity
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
    'EFAIX_memory_events',
    'EFAIX_student_concept_state',
    'EFAIX_student_misconceptions',
    'EFAIX_student_session_summaries',
    'EFAIX_student_preferences',
    'EFAIX_student_action_plans',
    'EFAIX_memory_reflections'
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
        and tablename like 'efaix_%'
        and tablename not in (
          'efaix_config',
          'efaix_users',
          'efaix_user_focus_topics',
          'efaix_sessions',
          'efaix_classes',
          'efaix_class_teachers',
          'efaix_class_students',
          'efaix_tests',
          'efaix_courses',
          'efaix_assignments',
          'efaix_quiz_sessions',
          'efaix_quiz_responses',
          'efaix_audit',
          'efaix_test_requests',
          'efaix_generation_jobs',
          'efaix_generation_job_files',
          'efaix_bot_projects',
          'efaix_bot_conversations',
          'efaix_bot_messages',
          'efaix_bot_project_files',
          'efaix_support_tickets',
          'efaix_support_responses',
          'efaix_support_activity',
          'efaix_memory_events',
          'efaix_student_concept_state',
          'efaix_student_misconceptions',
          'efaix_student_session_summaries',
          'efaix_student_preferences',
          'efaix_student_action_plans',
          'efaix_memory_reflections'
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
        and policyname like 'EFAIX_%'
        and policyname not in (
          'EFAIX_course_upload_insert',
          'EFAIX_course_upload_select',
          'EFAIX_course_upload_delete',
          'EFAIX_profile_photo_insert',
          'EFAIX_profile_photo_select',
          'EFAIX_profile_photo_delete',
          'support_screenshot_upload',
          'support_screenshot_read_own',
          'support_screenshot_read_superadmin',
          'support_screenshot_delete'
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
