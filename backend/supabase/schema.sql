-- ============================================================================
-- EFAIX Consolidated Schema for Supabase (PostgreSQL)
-- ============================================================================
-- This script consolidates all schema definitions for the EFAIX platform.
-- Apply this in the Supabase SQL editor with the postgres role.
--
-- Includes:
-- - Core EFAIX schema (users, classes, tests, assignments, quiz sessions)
-- - Support system schema (tickets, responses, activity)
-- - Memory agent schema (events, concept state, misconceptions, preferences)
-- - Storage policies
-- - Helper functions
-- - Merged migrations (add_courses_migration.sql, migration_add_courses.sql, migrations/*.sql)
-- ============================================================================

-- Enable required extensions
create extension if not exists pgcrypto;

-- ============================================================================
-- LEGACY RENAME: icodex_* -> efaix_* (safe to re-run)
-- ============================================================================
-- If you are migrating an old database that still has icodex_* tables, this
-- will rename them to the efaix_* prefix. If the efaix_* table already exists,
-- the rename is skipped to avoid data loss.

do $$
declare
  r record;
  new_name text;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
      and tablename like 'icodex_%'
  loop
    new_name := 'efaix_' || substr(r.tablename, length('icodex_') + 1);
    if exists (
      select 1
      from pg_tables
      where schemaname = 'public'
        and tablename = new_name
    ) then
      raise notice 'Skipping rename: %.% -> %.% (target exists)', 'public', r.tablename, 'public', new_name;
    else
      execute format('alter table public.%I rename to %I;', r.tablename, new_name);
      raise notice 'Renamed table %.% -> %.%', 'public', r.tablename, 'public', new_name;
    end if;
  end loop;
exception when others then
  raise notice 'Skipping legacy icodex->efaix rename: %', sqlerrm;
end $$;

-- ============================================================================
-- LMS ADVANCED TABLES (school_advanced plan)
-- ============================================================================

-- LMS courses
create table if not exists public.EFAIX_lms_courses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.EFAIX_schools(id),
  created_by uuid references public.EFAIX_users(id),
  title text not null,
  code text,
  description text,
  status text not null default 'draft',
  start_date date,
  end_date date,
  cover_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists EFAIX_lms_courses_school_idx on public.EFAIX_lms_courses(school_id);
create index if not exists EFAIX_lms_courses_created_by_idx on public.EFAIX_lms_courses(created_by);

-- LMS course settings (enrollment, drip, localization)
do $$ begin
  alter table public.EFAIX_lms_courses add column if not exists enrollment_mode text not null default 'manual';
  alter table public.EFAIX_lms_courses add column if not exists self_enroll_code text;
  alter table public.EFAIX_lms_courses add column if not exists drip_enabled boolean not null default false;
  alter table public.EFAIX_lms_courses add column if not exists language text not null default 'en';
  alter table public.EFAIX_lms_courses add column if not exists version integer not null default 1;
exception when others then null; end $$;

-- LMS course modules
create table if not exists public.EFAIX_lms_course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  title text not null,
  description text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_course_modules_course_idx on public.EFAIX_lms_course_modules(course_id);

do $$ begin
  alter table public.EFAIX_lms_course_modules add column if not exists release_at timestamptz;
  alter table public.EFAIX_lms_course_modules add column if not exists drip_offset_days integer;
exception when others then null; end $$;

-- LMS course sections
create table if not exists public.EFAIX_lms_course_sections (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  title text not null,
  description text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_course_sections_course_idx on public.EFAIX_lms_course_sections(course_id);

do $$ begin
  alter table public.EFAIX_lms_course_modules
    add column if not exists section_id uuid references public.EFAIX_lms_course_sections(id) on delete set null;
exception when others then null; end $$;

-- LMS lessons
create table if not exists public.EFAIX_lms_lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.EFAIX_lms_course_modules(id) on delete cascade,
  title text not null,
  content text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_lessons_module_idx on public.EFAIX_lms_lessons(module_id);

do $$ begin
  alter table public.EFAIX_lms_lessons add column if not exists section_id uuid references public.EFAIX_lms_course_sections(id) on delete set null;
  alter table public.EFAIX_lms_lessons add column if not exists content_type text not null default 'text';
  alter table public.EFAIX_lms_lessons add column if not exists content_url text;
  alter table public.EFAIX_lms_lessons add column if not exists content_html text;
  alter table public.EFAIX_lms_lessons add column if not exists duration_minutes integer;
  alter table public.EFAIX_lms_lessons add column if not exists release_at timestamptz;
  alter table public.EFAIX_lms_lessons add column if not exists drip_offset_days integer;
  alter table public.EFAIX_lms_lessons add column if not exists requires_completion boolean not null default true;
  alter table public.EFAIX_lms_lessons add column if not exists version integer not null default 1;
  alter table public.EFAIX_lms_lessons add column if not exists updated_at timestamptz not null default now();
exception when others then null; end $$;

create table if not exists public.EFAIX_lms_lesson_versions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.EFAIX_lms_lessons(id) on delete cascade,
  version integer not null,
  title text not null,
  content text,
  content_type text not null default 'text',
  content_url text,
  content_html text,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_lesson_versions_lesson_idx on public.EFAIX_lms_lesson_versions(lesson_id);

create table if not exists public.EFAIX_lms_lesson_comments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.EFAIX_lms_lessons(id) on delete cascade,
  author_id uuid not null references public.EFAIX_users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_lesson_comments_lesson_idx on public.EFAIX_lms_lesson_comments(lesson_id);

create table if not exists public.EFAIX_lms_lesson_translations (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.EFAIX_lms_lessons(id) on delete cascade,
  locale text not null,
  title text not null,
  content text,
  content_html text,
  created_at timestamptz not null default now(),
  unique (lesson_id, locale)
);
create index if not exists EFAIX_lms_lesson_translations_lesson_idx on public.EFAIX_lms_lesson_translations(lesson_id);

-- LMS course files
create table if not exists public.EFAIX_lms_course_files (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  uploaded_by uuid references public.EFAIX_users(id),
  title text,
  file_url text not null,
  file_type text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_course_files_course_idx on public.EFAIX_lms_course_files(course_id);

-- LMS enrollments
create table if not exists public.EFAIX_lms_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  role text not null default 'student',
  status text not null default 'active',
  enrolled_at timestamptz not null default now(),
  unique (course_id, user_id)
);
create index if not exists EFAIX_lms_enrollments_course_idx on public.EFAIX_lms_enrollments(course_id);
create index if not exists EFAIX_lms_enrollments_user_idx on public.EFAIX_lms_enrollments(user_id);

-- LMS assignments & submissions
create table if not exists public.EFAIX_lms_assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  module_id uuid references public.EFAIX_lms_course_modules(id) on delete set null,
  created_by uuid references public.EFAIX_users(id),
  title text not null,
  instructions text,
  due_at timestamptz,
  max_points numeric(6,2) not null default 100,
  allow_late boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_assignments_course_idx on public.EFAIX_lms_assignments(course_id);

do $$ begin
  alter table public.EFAIX_lms_assignments add column if not exists assignment_type text not null default 'file';
  alter table public.EFAIX_lms_assignments add column if not exists attempts_allowed integer not null default 1;
  alter table public.EFAIX_lms_assignments add column if not exists passing_score numeric(6,2);
exception when others then null; end $$;

create table if not exists public.EFAIX_lms_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.EFAIX_lms_assignments(id) on delete cascade,
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  text_response text,
  file_url text,
  status text not null default 'submitted',
  grade numeric(6,2),
  feedback text,
  graded_by uuid references public.EFAIX_users(id),
  graded_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);
create index if not exists EFAIX_lms_submissions_assignment_idx on public.EFAIX_lms_submissions(assignment_id);
create index if not exists EFAIX_lms_submissions_student_idx on public.EFAIX_lms_submissions(student_id);
do $$ begin
  alter table public.EFAIX_lms_submissions add column if not exists attempt_count integer not null default 1;
exception when others then null; end $$;

-- LMS gradebook entries
create table if not exists public.EFAIX_lms_grades (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  assignment_id uuid references public.EFAIX_lms_assignments(id) on delete set null,
  score numeric(6,2) not null,
  max_score numeric(6,2) not null default 100,
  graded_by uuid references public.EFAIX_users(id),
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (course_id, student_id, assignment_id)
);
create index if not exists EFAIX_lms_grades_course_idx on public.EFAIX_lms_grades(course_id);
create index if not exists EFAIX_lms_grades_student_idx on public.EFAIX_lms_grades(student_id);

do $$ begin
  alter table public.EFAIX_lms_grades drop column if exists quiz_id;
exception when others then null; end $$;
do $$ begin
  alter table public.EFAIX_lms_courses drop column if exists certificate_template_id;
exception when others then null; end $$;

drop table if exists public.EFAIX_lms_quiz_responses;
drop table if exists public.EFAIX_lms_quiz_attempts;
drop table if exists public.EFAIX_lms_quiz_questions;
drop table if exists public.EFAIX_lms_quizzes;
drop table if exists public.EFAIX_lms_discussion_posts;
drop table if exists public.EFAIX_lms_discussions;
drop table if exists public.EFAIX_lms_activity_events;
drop table if exists public.EFAIX_lms_announcements;
drop table if exists public.EFAIX_lms_certificates;
drop table if exists public.EFAIX_lms_certificate_templates;

-- LMS progress tracking
create table if not exists public.EFAIX_lms_lesson_progress (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.EFAIX_lms_lessons(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  status text not null default 'in_progress',
  time_spent_seconds integer not null default 0,
  last_accessed_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (lesson_id, user_id)
);
create index if not exists EFAIX_lms_lesson_progress_user_idx on public.EFAIX_lms_lesson_progress(user_id);

create table if not exists public.EFAIX_lms_course_progress (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  completion_percent numeric(5,2) not null default 0,
  time_spent_seconds integer not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (course_id, user_id)
);
create index if not exists EFAIX_lms_course_progress_course_idx on public.EFAIX_lms_course_progress(course_id);

-- LMS groups
create table if not exists public.EFAIX_lms_groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  name text not null,
  created_by uuid references public.EFAIX_users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.EFAIX_lms_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.EFAIX_lms_groups(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index if not exists EFAIX_lms_group_members_group_idx on public.EFAIX_lms_group_members(group_id);

create table if not exists public.EFAIX_lms_team_assignments (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.EFAIX_lms_assignments(id) on delete cascade,
  group_id uuid not null references public.EFAIX_lms_groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (assignment_id, group_id)
);

create table if not exists public.EFAIX_lms_peer_reviews (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.EFAIX_lms_assignments(id) on delete cascade,
  reviewer_id uuid not null references public.EFAIX_users(id) on delete cascade,
  reviewee_id uuid not null references public.EFAIX_users(id) on delete cascade,
  score numeric(6,2),
  feedback text,
  created_at timestamptz not null default now()
);

-- LMS gamification
create table if not exists public.EFAIX_lms_badges (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  icon_url text,
  points integer not null default 0
);

create table if not exists public.EFAIX_lms_user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  badge_id uuid not null references public.EFAIX_lms_badges(id) on delete cascade,
  awarded_at timestamptz not null default now(),
  unique (user_id, badge_id)
);
create index if not exists EFAIX_lms_user_badges_user_idx on public.EFAIX_lms_user_badges(user_id);

create table if not exists public.EFAIX_lms_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  points integer not null,
  source_type text not null,
  source_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_points_ledger_user_idx on public.EFAIX_lms_points_ledger(user_id);

create table if not exists public.EFAIX_lms_streaks (
  user_id uuid primary key references public.EFAIX_users(id) on delete cascade,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  last_active_at timestamptz
);

create table if not exists public.EFAIX_lms_goals (
  user_id uuid primary key references public.EFAIX_users(id) on delete cascade,
  weekly_minutes integer not null default 0,
  target_lessons integer not null default 0,
  updated_at timestamptz not null default now()
);

-- LMS messages
create table if not exists public.EFAIX_lms_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.EFAIX_users(id) on delete cascade,
  recipient_id uuid not null references public.EFAIX_users(id) on delete cascade,
  subject text,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_messages_sender_idx on public.EFAIX_lms_messages(sender_id);
create index if not exists EFAIX_lms_messages_recipient_idx on public.EFAIX_lms_messages(recipient_id);

-- LMS teacher evaluations
create table if not exists public.EFAIX_lms_teacher_evaluations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.EFAIX_lms_courses(id) on delete cascade,
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  teacher_id uuid not null references public.EFAIX_users(id) on delete cascade,
  rating integer not null,
  feedback text,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_teacher_eval_course_idx on public.EFAIX_lms_teacher_evaluations(course_id);
create index if not exists EFAIX_lms_teacher_eval_student_idx on public.EFAIX_lms_teacher_evaluations(student_id);

-- LMS notifications
create table if not exists public.EFAIX_lms_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  type text not null default 'system',
  course_id uuid references public.EFAIX_lms_courses(id) on delete set null,
  created_by uuid references public.EFAIX_users(id) on delete set null,
  title text not null,
  body text,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_notifications_user_idx on public.EFAIX_lms_notifications(user_id);
do $$ begin
  alter table public.EFAIX_lms_notifications add column if not exists read_at timestamptz;
  alter table public.EFAIX_lms_notifications add column if not exists type text;
  alter table public.EFAIX_lms_notifications add column if not exists course_id uuid;
  alter table public.EFAIX_lms_notifications add column if not exists created_by uuid;
exception when others then null; end $$;

-- LMS calendar events
create table if not exists public.EFAIX_lms_calendar_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.EFAIX_schools(id),
  course_id uuid references public.EFAIX_lms_courses(id),
  title text not null,
  description text,
  event_type text not null default 'course',
  start_at timestamptz not null,
  end_at timestamptz not null,
  location text,
  created_by uuid references public.EFAIX_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists EFAIX_lms_calendar_events_school_idx on public.EFAIX_lms_calendar_events(school_id);
create index if not exists EFAIX_lms_calendar_events_course_idx on public.EFAIX_lms_calendar_events(course_id);

create table if not exists public.EFAIX_lms_calendar_event_classes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.EFAIX_lms_calendar_events(id) on delete cascade,
  class_id uuid not null references public.EFAIX_classes(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, class_id)
);
create index if not exists EFAIX_lms_calendar_event_classes_event_idx on public.EFAIX_lms_calendar_event_classes(event_id);
create index if not exists EFAIX_lms_calendar_event_classes_class_idx on public.EFAIX_lms_calendar_event_classes(class_id);

create table if not exists public.EFAIX_lms_calendar_event_teachers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.EFAIX_lms_calendar_events(id) on delete cascade,
  teacher_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, teacher_id)
);
create index if not exists EFAIX_lms_calendar_event_teachers_event_idx on public.EFAIX_lms_calendar_event_teachers(event_id);
create index if not exists EFAIX_lms_calendar_event_teachers_teacher_idx on public.EFAIX_lms_calendar_event_teachers(teacher_id);

-- School branding and localization (multi-tenant customization)
do $$ begin
  alter table public.EFAIX_schools add column if not exists branding jsonb not null default '{}'::jsonb;
  alter table public.EFAIX_schools add column if not exists locale text not null default 'en';
  alter table public.EFAIX_schools add column if not exists timezone text not null default 'UTC';
exception when others then null; end $$;

-- Drop any remaining legacy icodex_* tables (destructive).
do $$
declare
  r record;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
      and tablename like 'icodex_%'
  loop
    execute format('drop table if exists public.%I cascade;', r.tablename);
    raise notice 'Dropped legacy table %.%', 'public', r.tablename;
  end loop;
exception when others then
  raise notice 'Skipping legacy icodex table drop: %', sqlerrm;
end $$;

-- ============================================================================
-- ENUMS
-- ============================================================================

-- User role enum (includes superadmin for support system)
do $$ begin
  create type public.user_role as enum ('admin','teacher','student','superadmin');
exception when duplicate_object then null; end $$;

-- Ensure superadmin exists if enum was created earlier without it
do $$ begin
  alter type public.user_role add value if not exists 'superadmin';
exception when others then null; end $$;

-- Plan level enum (subscription tier)
do $$ begin
  create type public.plan_level as enum ('free','pro','school','school_advanced');
exception when duplicate_object then null; end $$;

do $$ begin
  alter type public.plan_level add value if not exists 'school_advanced';
exception when others then null; end $$;

-- Test kind enum
do $$ begin
  create type public.test_kind as enum ('practice','class_test','assignment','exam','practice_rerun');
exception when duplicate_object then null; end $$;

-- Test status enum
do $$ begin
  create type public.test_status as enum ('processing','pending_review','ready','approved','failed','cancelled','pending');
exception when duplicate_object then null; end $$;

-- Assignment status enum
do $$ begin
  create type public.assignment_status as enum ('not_started','in_progress','completed','late');
exception when duplicate_object then null; end $$;

-- Quiz session kind enum
do $$ begin
  create type public.quiz_session_kind as enum ('practice','assigned');
exception when duplicate_object then null; end $$;

-- Quiz session status enum
do $$ begin
  create type public.quiz_session_status as enum ('in_progress','completed','expired');
exception when duplicate_object then null; end $$;

-- Job status enum
do $$ begin
  create type public.job_status as enum ('queued','running','done','failed');
exception when duplicate_object then null; end $$;

-- Test request status enum
do $$ begin
  create type public.test_request_status as enum ('open','approved','rejected','closed');
exception when duplicate_object then null; end $$;

-- Support ticket category enum
do $$ begin
  create type public.support_ticket_category as enum (
    'bug',
    'account',
    'quiz_generation',
    'payments',
    'usability',
    'other'
  );
exception when duplicate_object then null; end $$;

-- Support ticket severity enum
do $$ begin
  create type public.support_ticket_severity as enum ('low','medium','high');
exception when duplicate_object then null; end $$;

-- Support ticket status enum
do $$ begin
  create type public.support_ticket_status as enum (
    'open',
    'in_progress',
    'waiting_user',
    'resolved',
    'closed'
  );
exception when duplicate_object then null; end $$;

-- Support ticket period enum (for renewal frequency)
do $$ begin
  create type public.support_ticket_period as enum ('daily', 'weekly', 'monthly');
exception when duplicate_object then null; end $$;

-- Keep enums forwards-compatible (safe to run even if values already exist)
do $$ begin
  alter type public.test_kind add value if not exists 'class_test';
exception when others then null; end $$;
do $$ begin
  alter type public.test_status add value if not exists 'pending_review';
exception when others then null; end $$;

-- ============================================================================
-- CORE EFAIX TABLES
-- ============================================================================

-- Configuration table (singleton)
create table if not exists public.EFAIX_config (
  id integer primary key,
  teacher_can_assign boolean not null default true,
  feature_gamification boolean not null default true,
  feature_reports boolean not null default true,
  admin_can_manage_users boolean not null default true,
  admin_can_manage_classes boolean not null default true,
  admin_can_manage_tests boolean not null default true,
  model_mode text not null default 'pipeline',
  model_updated_at timestamptz not null default now(),
  env_name text not null default 'local',
  env_updated_at timestamptz not null default now(),
  gamification_enabled boolean not null default true,
  xp_base integer not null default 10,
  daily_question_cap integer not null default 60,
  improvement_bonus_multiplier numeric not null default 2,
  diff_mult_easy numeric not null default 0.8,
  diff_mult_medium numeric not null default 1,
  diff_mult_hard numeric not null default 1.3,
  support_ticket_limit integer not null default 10,
  support_ticket_period public.support_ticket_period not null default 'daily',
  ticket_reset_tracking jsonb not null default '{}'::jsonb
);

-- Schools table
create table if not exists public.EFAIX_schools (
  id uuid primary key,
  name text not null,
  status text not null default 'active',
  plan_level public.plan_level not null default 'school',
  admin_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists EFAIX_schools_name_idx on public.EFAIX_schools(name);

-- Ensure admin_id column exists (for existing tables)
do $$ begin
  alter table public.EFAIX_schools add column if not exists admin_id uuid unique;
  alter table public.EFAIX_schools add column if not exists plan_level public.plan_level not null default 'school';
exception when others then null; end $$;

-- LMS school settings (per-school controls)
do $$ begin
  alter table public.EFAIX_schools add column if not exists teacher_can_assign boolean not null default true;
  alter table public.EFAIX_schools add column if not exists feature_flags jsonb not null default '{}'::jsonb;
  alter table public.EFAIX_schools add column if not exists admin_permissions jsonb not null default '{}'::jsonb;
  alter table public.EFAIX_schools add column if not exists gamification jsonb not null default '{}'::jsonb;
exception when others then null; end $$;

-- Users table
create table if not exists public.EFAIX_users (
  id uuid primary key,
  full_name text not null,
  email text not null unique,
  password_hash text not null,
  role public.user_role not null,
  plan_level public.plan_level not null default 'free',
  school text not null default '',
  school_id uuid references public.EFAIX_schools(id) on delete set null,
  country text not null default '',
  created_at timestamptz not null default now(),
  daily_goal_minutes integer,
  preferred_difficulty text,
  photo_url text,
  course_name text,
  practice_daily_count integer not null default 0,
  practice_daily_reset date,
  bot_daily_count integer not null default 0,
  bot_daily_reset date
);

-- Ensure photo_url and course_name columns exist (for existing tables)
do $$ begin
  alter table public.EFAIX_users add column if not exists photo_url text;
  alter table public.EFAIX_users add column if not exists course_name text;
  alter table public.EFAIX_users add column if not exists plan_level public.plan_level not null default 'free';
  alter table public.EFAIX_users add column if not exists school_id uuid references public.EFAIX_schools(id) on delete set null;
  alter table public.EFAIX_users add column if not exists practice_daily_count integer not null default 0;
  alter table public.EFAIX_users add column if not exists practice_daily_reset date;
  alter table public.EFAIX_users add column if not exists bot_daily_count integer not null default 0;
  alter table public.EFAIX_users add column if not exists bot_daily_reset date;
  alter table public.EFAIX_users add column if not exists learning_preferences jsonb;
exception when others then null; end $$;

-- Add index for course name lookups on users (teachers)
create index if not exists EFAIX_users_course_idx on public.EFAIX_users(course_name) where course_name is not null;

-- User focus topics
create table if not exists public.EFAIX_user_focus_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  topic text not null
);
create unique index if not exists EFAIX_user_focus_topics_user_topic_uq on public.EFAIX_user_focus_topics(user_id, topic);
create index if not exists EFAIX_user_focus_topics_user_idx on public.EFAIX_user_focus_topics(user_id);

-- Sessions table
create table if not exists public.EFAIX_sessions (
  token text primary key,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_sessions_user_idx on public.EFAIX_sessions(user_id);

-- Classes table
create table if not exists public.EFAIX_classes (
  id uuid primary key,
  name text not null,
  school_id uuid references public.EFAIX_schools(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  description text
);

do $$ begin
  alter table public.EFAIX_classes add column if not exists school_id uuid references public.EFAIX_schools(id) on delete set null;
  alter table public.EFAIX_classes add column if not exists updated_at timestamptz not null default now();
  alter table public.EFAIX_classes add column if not exists description text;
exception when others then null; end $$;

create index if not exists EFAIX_classes_school_idx on public.EFAIX_classes(school_id);

-- Class teachers relationship
create table if not exists public.EFAIX_class_teachers (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.EFAIX_classes(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  course_name text,
  unique (class_id, user_id)
);

-- Ensure course_name column exists (for existing tables)
do $$ begin
  alter table public.EFAIX_class_teachers add column if not exists course_name text;
exception when others then null; end $$;

create index if not exists EFAIX_class_teachers_class_idx on public.EFAIX_class_teachers(class_id);
create index if not exists EFAIX_class_teachers_user_idx on public.EFAIX_class_teachers(user_id);
create index if not exists EFAIX_class_teachers_course_idx on public.EFAIX_class_teachers(course_name) where course_name is not null;

-- Class students relationship
create table if not exists public.EFAIX_class_students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.EFAIX_classes(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (class_id, user_id)
);
create index if not exists EFAIX_class_students_class_idx on public.EFAIX_class_students(class_id);
create index if not exists EFAIX_class_students_user_idx on public.EFAIX_class_students(user_id);

-- Tests table
create table if not exists public.EFAIX_tests (
  id uuid primary key,
  job_id text not null,
  title text not null,
  kind public.test_kind not null,
  status public.test_status not null,
  question_limit integer not null,
  duration_minutes integer,
  question_type text not null default 'mcq',
  mcq_ratio integer,
  created_at timestamptz not null default now(),
  owner_id uuid not null references public.EFAIX_users(id) on delete cascade,
  comment text not null default '',
  model text not null,
  quiz_language text,
  quality_score integer,
  error text,
  last_log text,
  quiz_json_path text,
  quiz_pdf_path text,
  review_notes text,
  review_attempts integer,
  pipeline_language text,
  course_name text
);

-- Ensure course_name column exists (for existing tables)
do $$ begin
  alter table public.EFAIX_tests add column if not exists course_name text;
  alter table public.EFAIX_tests add column if not exists question_type text;
  alter table public.EFAIX_tests add column if not exists mcq_ratio integer;
exception when others then null; end $$;

create index if not exists EFAIX_tests_owner_idx on public.EFAIX_tests(owner_id);
create index if not exists EFAIX_tests_kind_idx on public.EFAIX_tests(kind);
create index if not exists EFAIX_tests_status_idx on public.EFAIX_tests(status);
create index if not exists EFAIX_tests_status_created_idx on public.EFAIX_tests(status, created_at desc);
create index if not exists EFAIX_tests_course_idx on public.EFAIX_tests(course_name) where course_name is not null;

-- ============================================================================
-- COURSE ORGANIZATION
-- ============================================================================

-- Courses table (for organizing practice quizzes)
create table if not exists public.EFAIX_courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  
  constraint name_not_empty check (length(trim(name)) > 0),
  constraint name_max_length check (length(name) <= 200)
);

-- Create indexes for efficient queries
create index if not exists EFAIX_courses_user_idx on public.EFAIX_courses(user_id, created_at desc);

-- Add course_id column to tests table (nullable for backward compatibility)
do $$ begin
  alter table public.EFAIX_tests add column if not exists course_id uuid references public.EFAIX_courses(id) on delete set null;
exception when others then null; end $$;

-- Create index for filtering tests by course
create index if not exists EFAIX_tests_course_id_idx on public.EFAIX_tests(course_id) where course_id is not null;

-- Assignments table
create table if not exists public.EFAIX_assignments (
  id uuid primary key,
  test_id uuid not null references public.EFAIX_tests(id) on delete cascade,
  class_id uuid not null references public.EFAIX_classes(id) on delete cascade,
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  status public.assignment_status not null,
  due_date date,
  created_at timestamptz not null default now(),
  progress integer not null default 0,
  final_score integer,
  course_name text
);

-- Ensure course_name column exists (for existing tables)
do $$ begin
  alter table public.EFAIX_assignments add column if not exists course_name text;
exception when others then null; end $$;

create index if not exists EFAIX_assignments_student_idx on public.EFAIX_assignments(student_id);
create index if not exists EFAIX_assignments_test_idx on public.EFAIX_assignments(test_id);
create index if not exists EFAIX_assignments_status_idx on public.EFAIX_assignments(status);
create index if not exists EFAIX_assignments_due_date_idx on public.EFAIX_assignments(due_date) where due_date is not null;
create index if not exists EFAIX_assignments_course_idx on public.EFAIX_assignments(course_name) where course_name is not null;

-- Quiz sessions table
create table if not exists public.EFAIX_quiz_sessions (
  id uuid primary key,
  test_id uuid not null references public.EFAIX_tests(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  kind public.quiz_session_kind not null,
  status public.quiz_session_status not null,
  assignment_id uuid references public.EFAIX_assignments(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  question_limit integer not null default 10,
  answered_count integer not null default 0,
  expires_at timestamptz,
  time_limit_seconds integer,
  time_spent integer,
  score integer,
  current_question_index integer,
  current_question_position text,
  asked_question_ids text[] not null default '{}',
  current_question jsonb
);

-- Ensure columns exist (for older schemas created before new fields were added)
do $$ begin
  alter table public.EFAIX_quiz_sessions add column if not exists kind public.quiz_session_kind;
  alter table public.EFAIX_quiz_sessions add column if not exists status public.quiz_session_status;
  alter table public.EFAIX_quiz_sessions add column if not exists assignment_id uuid references public.EFAIX_assignments(id) on delete set null;
  alter table public.EFAIX_quiz_sessions add column if not exists started_at timestamptz not null default now();
  alter table public.EFAIX_quiz_sessions add column if not exists completed_at timestamptz;
  alter table public.EFAIX_quiz_sessions add column if not exists question_limit integer not null default 10;
  alter table public.EFAIX_quiz_sessions add column if not exists answered_count integer not null default 0;
  alter table public.EFAIX_quiz_sessions add column if not exists expires_at timestamptz;
  alter table public.EFAIX_quiz_sessions add column if not exists time_limit_seconds integer;
  alter table public.EFAIX_quiz_sessions add column if not exists time_spent integer;
  alter table public.EFAIX_quiz_sessions add column if not exists score integer;
  alter table public.EFAIX_quiz_sessions add column if not exists current_question_index integer;
  alter table public.EFAIX_quiz_sessions add column if not exists current_question_position text;
  alter table public.EFAIX_quiz_sessions add column if not exists asked_question_ids text[] not null default '{}';
  alter table public.EFAIX_quiz_sessions add column if not exists current_question jsonb;
exception when others then null; end $$;
create index if not exists EFAIX_quiz_sessions_user_idx on public.EFAIX_quiz_sessions(user_id);
create index if not exists EFAIX_quiz_sessions_test_idx on public.EFAIX_quiz_sessions(test_id);
create index if not exists EFAIX_quiz_sessions_status_idx on public.EFAIX_quiz_sessions(status);
create index if not exists EFAIX_quiz_sessions_user_test_idx on public.EFAIX_quiz_sessions(user_id, test_id);

-- Quiz responses table
create table if not exists public.EFAIX_quiz_responses (
  id uuid primary key,
  session_id uuid not null references public.EFAIX_quiz_sessions(id) on delete cascade,
  ts timestamptz not null default now(),
  position text not null default '',
  is_correct boolean,
  mastery numeric,
  evaluation_text text
);

-- Ensure columns exist (for older schemas)
do $$ begin
  alter table public.EFAIX_quiz_responses add column if not exists ts timestamptz not null default now();
  alter table public.EFAIX_quiz_responses add column if not exists position text not null default '';
  alter table public.EFAIX_quiz_responses add column if not exists is_correct boolean;
  alter table public.EFAIX_quiz_responses add column if not exists mastery numeric;
  alter table public.EFAIX_quiz_responses add column if not exists evaluation_text text;
exception when others then null; end $$;
create index if not exists EFAIX_quiz_responses_session_idx on public.EFAIX_quiz_responses(session_id);
create index if not exists EFAIX_quiz_responses_ts_idx on public.EFAIX_quiz_responses(ts desc);

-- Audit table
create table if not exists public.EFAIX_audit (
  id uuid primary key,
  ts timestamptz not null default now(),
  actor_id uuid references public.EFAIX_users(id) on delete set null,
  action text not null,
  details_text text not null default ''
);

-- Ensure primary key constraint exists (for existing tables)
do $$ begin
  if not exists (
    select 1 from pg_constraint 
    where conname = 'EFAIX_audit_pkey' 
    and conrelid = 'public.EFAIX_audit'::regclass
  ) then
    alter table public.EFAIX_audit add constraint EFAIX_audit_pkey primary key (id);
  end if;
exception when others then null; end $$;

create index if not exists EFAIX_audit_ts_idx on public.EFAIX_audit(ts desc);
create index if not exists EFAIX_audit_action_ts_idx on public.EFAIX_audit(action, ts desc);

-- Test requests table
create table if not exists public.EFAIX_test_requests (
  id uuid primary key,
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  message text not null default '',
  status public.test_request_status not null default 'open',
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_test_requests_student_idx on public.EFAIX_test_requests(student_id);
create index if not exists EFAIX_test_requests_status_idx on public.EFAIX_test_requests(status);

-- ============================================================================
-- GENERATION QUEUE TABLES
-- ============================================================================

-- Generation jobs table
create table if not exists public.EFAIX_generation_jobs (
  id uuid primary key,
  test_id uuid not null references public.EFAIX_tests(id) on delete cascade,
  job_id text not null,
  owner_id uuid not null references public.EFAIX_users(id) on delete cascade,
  status public.job_status not null default 'queued',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  claimed_at timestamptz,
  worker_id text,
  error text,

  -- Pipeline parameters
  kind public.test_kind not null default 'practice',
  model text not null default 'qwen-3-32b',
  include_difficulty boolean not null default true,
  quiz_language text,
  question_limit integer not null default 10,
  raw_bank_questions integer not null default 60,
  question_type text not null default 'mcq',
  mcq_ratio integer,
  question_review_max integer,
  duration_minutes integer
);
create index if not exists EFAIX_generation_jobs_status_idx on public.EFAIX_generation_jobs(status, created_at);
create index if not exists EFAIX_generation_jobs_owner_idx on public.EFAIX_generation_jobs(owner_id, created_at desc);
create index if not exists EFAIX_generation_jobs_test_idx on public.EFAIX_generation_jobs(test_id);

-- Generation job files table
create table if not exists public.EFAIX_generation_job_files (
  id uuid primary key default gen_random_uuid(),
  job_queue_id uuid not null references public.EFAIX_generation_jobs(id) on delete cascade,
  bucket text not null,
  object_key text not null,
  filename text not null,
  content_type text,
  size_bytes integer,
  created_at timestamptz not null default now(),
  unique (job_queue_id, bucket, object_key)
);
create index if not exists EFAIX_generation_job_files_job_idx on public.EFAIX_generation_job_files(job_queue_id);

-- ============================================================================
-- SUPPORT SYSTEM TABLES
-- ============================================================================

-- Support tickets table
create table if not exists public.EFAIX_support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  category public.support_ticket_category not null,
  severity public.support_ticket_severity not null,
  status public.support_ticket_status not null default 'open',
  summary text not null,
  steps text,
  expected_behavior text,
  actual_behavior text,
  additional_details text,
  diagnostics jsonb,
  screenshot_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.EFAIX_users(id) on delete set null,
  
  constraint summary_not_empty check (length(trim(summary)) > 0),
  constraint summary_max_length check (length(summary) <= 500)
);
create index if not exists EFAIX_support_tickets_user_idx on public.EFAIX_support_tickets(user_id);
create index if not exists EFAIX_support_tickets_status_idx on public.EFAIX_support_tickets(status);
create index if not exists EFAIX_support_tickets_created_at_idx on public.EFAIX_support_tickets(created_at desc);
create index if not exists EFAIX_support_tickets_severity_idx on public.EFAIX_support_tickets(severity);
create index if not exists EFAIX_support_tickets_category_idx on public.EFAIX_support_tickets(category);

-- Support responses table
create table if not exists public.EFAIX_support_responses (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.EFAIX_support_tickets(id) on delete cascade,
  responder_id uuid not null references public.EFAIX_users(id) on delete cascade,
  message text not null,
  is_internal boolean not null default false,
  created_at timestamptz not null default now(),
  
  constraint message_not_empty check (length(trim(message)) > 0)
);
create index if not exists EFAIX_support_responses_ticket_idx on public.EFAIX_support_responses(ticket_id, created_at);
create index if not exists EFAIX_support_responses_responder_idx on public.EFAIX_support_responses(responder_id);

-- Support activity table
create table if not exists public.EFAIX_support_activity (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.EFAIX_support_tickets(id) on delete cascade,
  actor_id uuid references public.EFAIX_users(id) on delete set null,
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_support_activity_ticket_idx on public.EFAIX_support_activity(ticket_id, created_at);

-- ============================================================================
-- MEMORY AGENT TABLES
-- ============================================================================

-- Memory events (append-only event log)
create table if not exists public.EFAIX_memory_events (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  event_type text not null,
  ts timestamptz not null default now(),
  payload jsonb not null default '{}',
  source text not null default 'backend',
  session_id uuid,
  test_id uuid,
  assignment_id uuid,
  schema_version integer not null default 1
);
create index if not exists EFAIX_memory_events_student_idx on public.EFAIX_memory_events(student_id, ts desc);
create index if not exists EFAIX_memory_events_type_idx on public.EFAIX_memory_events(event_type);
create index if not exists EFAIX_memory_events_session_idx on public.EFAIX_memory_events(session_id);

-- Student concept state
create table if not exists public.EFAIX_student_concept_state (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  concept text not null,
  mastery_estimate numeric not null default 50.0,
  confidence_lower numeric not null default 30.0,
  confidence_upper numeric not null default 70.0,
  attempts integer not null default 0,
  correct_count integer not null default 0,
  incorrect_count integer not null default 0,
  last_seen timestamptz,
  last_correct timestamptz,
  last_incorrect timestamptz,
  decay_factor numeric not null default 1.0,
  error_patterns jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, concept)
);
create index if not exists EFAIX_student_concept_state_student_idx on public.EFAIX_student_concept_state(student_id);
create index if not exists EFAIX_student_concept_state_mastery_idx on public.EFAIX_student_concept_state(student_id, mastery_estimate);

-- Student misconceptions
create table if not exists public.EFAIX_student_misconceptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  concept text not null,
  misconception_type text not null,
  description text,
  evidence_count integer not null default 1,
  evidence_examples jsonb not null default '[]',
  severity text not null default 'medium',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved boolean not null default false,
  resolved_at timestamptz
);
create index if not exists EFAIX_student_misconceptions_student_idx on public.EFAIX_student_misconceptions(student_id);
create index if not exists EFAIX_student_misconceptions_concept_idx on public.EFAIX_student_misconceptions(student_id, concept);

-- Student session summaries
create table if not exists public.EFAIX_student_session_summaries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  session_id uuid not null,
  test_id uuid,
  session_type text not null default 'practice',
  started_at timestamptz not null,
  completed_at timestamptz not null default now(),
  duration_seconds integer not null default 0,
  question_count integer not null default 0,
  correct_count integer not null default 0,
  score_percent numeric,
  pacing_summary text,
  main_weaknesses jsonb not null default '[]',
  main_strengths jsonb not null default '[]',
  recommended_followup jsonb not null default '[]',
  reflection_notes text,
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_session_summaries_student_idx on public.EFAIX_student_session_summaries(student_id, completed_at desc);
create index if not exists EFAIX_session_summaries_session_idx on public.EFAIX_student_session_summaries(session_id);

-- Student preferences
create table if not exists public.EFAIX_student_preferences (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  preferred_language text,
  difficulty_tolerance text not null default 'medium',
  pacing_preference text not null default 'normal',
  explanation_style text not null default 'detailed',
  daily_goal_minutes integer not null default 15,
  notification_frequency text not null default 'daily',
  focus_topics jsonb not null default '[]',
  avoid_topics jsonb not null default '[]',
  custom_preferences jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id)
);
create index if not exists EFAIX_student_preferences_student_idx on public.EFAIX_student_preferences(student_id);

-- Student action plans
create table if not exists public.EFAIX_student_action_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  plan_type text not null default 'daily',
  computed_at timestamptz not null default now(),
  valid_until timestamptz,
  actions jsonb not null default '[]',
  priority_concepts jsonb not null default '[]',
  estimated_duration_minutes integer,
  confidence_score numeric not null default 0.7,
  sources jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists EFAIX_student_action_plans_student_idx on public.EFAIX_student_action_plans(student_id, computed_at desc);

-- Memory reflections (consolidation jobs)
create table if not exists public.EFAIX_memory_reflections (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.EFAIX_users(id) on delete cascade,
  reflection_type text not null default 'session',
  triggered_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'pending',
  input_event_ids jsonb not null default '[]',
  output_summary jsonb,
  error text
);
create index if not exists EFAIX_memory_reflections_student_idx on public.EFAIX_memory_reflections(student_id, triggered_at desc);

-- ============================================================================
-- BOT PROJECTS AND CONVERSATIONS TABLES
-- ============================================================================

-- Bot projects table (containers for conversations and files)
create table if not exists public.EFAIX_bot_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  name text not null,
  description text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  
  constraint project_name_not_empty check (length(trim(name)) > 0),
  constraint project_name_max_length check (length(name) <= 200)
);

-- Create indexes for efficient queries
create index if not exists EFAIX_bot_projects_user_idx on public.EFAIX_bot_projects(user_id, last_accessed_at desc);
create index if not exists EFAIX_bot_projects_name_idx on public.EFAIX_bot_projects(user_id, name);

-- Bot conversations table (persistent chat sessions)
create table if not exists public.EFAIX_bot_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  project_id uuid references public.EFAIX_bot_projects(id) on delete set null,
  title text not null,
  context_type text not null default 'default',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz,
  message_count integer not null default 0,
  
  -- Context data (for report/weakness modes)
  report_data jsonb,
  weakness_data jsonb,
  
  -- Summary for quick display
  summary text,
  
  constraint conversation_title_not_empty check (length(trim(title)) > 0),
  constraint conversation_title_max_length check (length(title) <= 300)
);

-- Create indexes for efficient queries
create index if not exists EFAIX_bot_conversations_user_idx on public.EFAIX_bot_conversations(user_id, last_message_at desc);
create index if not exists EFAIX_bot_conversations_project_idx on public.EFAIX_bot_conversations(project_id) where project_id is not null;
create index if not exists EFAIX_bot_conversations_title_search_idx on public.EFAIX_bot_conversations using gin(to_tsvector('english', title));

-- Bot conversation messages table (message history)
create table if not exists public.EFAIX_bot_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.EFAIX_bot_conversations(id) on delete cascade,
  role text not null, -- 'user' or 'assistant'
  content text not null,
  thinking text, -- For assistant messages, the thinking process
  created_at timestamptz not null default now(),
  
  constraint message_role_valid check (role in ('user', 'assistant')),
  constraint message_content_not_empty check (length(trim(content)) > 0)
);

-- Create indexes for efficient queries
create index if not exists EFAIX_bot_messages_conversation_idx on public.EFAIX_bot_messages(conversation_id, created_at);

-- Bot project files table (files linked to projects)
create table if not exists public.EFAIX_bot_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.EFAIX_bot_projects(id) on delete cascade,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  filename text not null,
  file_type text not null, -- 'pdf', 'docx', 'pptx', etc.
  storage_path text not null, -- Supabase storage path (sb:// URI)
  file_size integer,
  extracted_text text, -- Pre-extracted text for quick access
  created_at timestamptz not null default now(),
  
  constraint file_name_not_empty check (length(trim(filename)) > 0)
);

-- Create indexes for efficient queries
create index if not exists EFAIX_bot_project_files_project_idx on public.EFAIX_bot_project_files(project_id);
create index if not exists EFAIX_bot_project_files_user_idx on public.EFAIX_bot_project_files(user_id);

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Function: Claim next queued generation job
create or replace function public.EFAIX_claim_generation_job(p_worker_id text)
returns setof public.EFAIX_generation_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.EFAIX_generation_jobs%rowtype;
begin
  select *
  into v_job
  from public.EFAIX_generation_jobs
  where status = 'queued'
    and attempts < max_attempts
  order by created_at asc
  for update skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.EFAIX_generation_jobs
  set
    status = 'running',
    worker_id = p_worker_id,
    claimed_at = now(),
    updated_at = now(),
    attempts = attempts + 1
  where id = v_job.id;

  return query
  select *
  from public.EFAIX_generation_jobs
  where id = v_job.id;
end;
$$;

-- Function: Claim next pending reflection job
create or replace function public.EFAIX_claim_reflection_job(p_worker_id text)
returns setof public.EFAIX_memory_reflections
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.EFAIX_memory_reflections%rowtype;
begin
  select *
  into v_job
  from public.EFAIX_memory_reflections
  where status = 'pending'
  order by triggered_at asc
  for update skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.EFAIX_memory_reflections
  set
    status = 'running'
  where id = v_job.id;

  return query
  select *
  from public.EFAIX_memory_reflections
  where id = v_job.id;
end;
$$;

-- Function: Update course timestamp
create or replace function public.update_course_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Function: Update support ticket timestamp
create or replace function public.update_support_ticket_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Function: Log support ticket status changes
create or replace function public.log_support_ticket_status_change()
returns trigger as $$
begin
  if old.status is distinct from new.status then
    insert into public.EFAIX_support_activity (ticket_id, action, details)
    values (
      new.id,
      'status_changed',
      jsonb_build_object(
        'old_status', old.status,
        'new_status', new.status
      )
    );
  end if;
  return new;
end;
$$ language plpgsql;

-- Function: Update bot project timestamp
create or replace function public.update_bot_project_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Function: Update conversation timestamp and message count
create or replace function public.update_bot_conversation_on_message()
returns trigger as $$
begin
  update public.EFAIX_bot_conversations
  set 
    last_message_at = now(),
    updated_at = now(),
    message_count = (
      select count(*) 
      from public.EFAIX_bot_messages 
      where conversation_id = new.conversation_id
    )
  where id = new.conversation_id;
  return new;
end;
$$ language plpgsql;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Trigger: Update course timestamp
drop trigger if exists update_course_timestamp on public.EFAIX_courses;
create trigger update_course_timestamp
  before update on public.EFAIX_courses
  for each row
  execute function public.update_course_timestamp();

-- Trigger: Update support ticket timestamp
drop trigger if exists update_support_ticket_timestamp on public.EFAIX_support_tickets;
create trigger update_support_ticket_timestamp
  before update on public.EFAIX_support_tickets
  for each row
  execute function public.update_support_ticket_timestamp();

-- Trigger: Log support ticket status changes
drop trigger if exists log_support_ticket_status_change on public.EFAIX_support_tickets;
create trigger log_support_ticket_status_change
  after update on public.EFAIX_support_tickets
  for each row
  execute function public.log_support_ticket_status_change();

-- Trigger: Update bot project timestamp
drop trigger if exists update_bot_project_timestamp on public.EFAIX_bot_projects;
create trigger update_bot_project_timestamp
  before update on public.EFAIX_bot_projects
  for each row
  execute function public.update_bot_project_timestamp();

-- Trigger: Update conversation on new message
drop trigger if exists update_bot_conversation_on_message on public.EFAIX_bot_messages;
create trigger update_bot_conversation_on_message
  after insert on public.EFAIX_bot_messages
  for each row
  execute function public.update_bot_conversation_on_message();

-- ============================================================================
-- STORAGE BUCKETS & POLICIES
-- ============================================================================

-- Storage bucket for support screenshots
do $$ begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'support-screenshots',
    'support-screenshots',
    false,
    5242880, -- 5MB limit
    array['image/jpeg', 'image/png', 'image/gif', 'image/webp']
  )
  on conflict (id) do nothing;
exception when others then
  -- Ignore errors if storage schema doesn't exist yet
  null;
end $$;

-- Storage policies (only if storage.objects table exists and we have permission)
-- Note: These policies can only be created by the storage table owner or superuser.
-- If running as postgres role without superuser privileges, this section will be skipped.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    -- Course upload policies
    begin
      create policy "EFAIX_course_upload_insert"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'EFAIX-artifacts'
        and name like ('courses/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        raise notice 'Skipping storage policy creation - insufficient privileges. Run this script as superuser or table owner to create storage policies.';
      when others then
        null;
    end;

    begin
      create policy "EFAIX_course_upload_select"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like ('courses/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "EFAIX_course_upload_delete"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like ('courses/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    -- Profile photo policies
    begin
      create policy "EFAIX_profile_photo_insert"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'EFAIX-artifacts'
        and name like ('profiles/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "EFAIX_profile_photo_select"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like 'profiles/%'
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "EFAIX_profile_photo_delete"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like ('profiles/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    -- Support screenshot policies
    begin
      create policy "support_screenshot_upload"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'support-screenshots'
        and name like (auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "support_screenshot_read_own"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'support-screenshots'
        and name like (auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "support_screenshot_read_superadmin"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'support-screenshots'
          and exists (
            select 1 from public.EFAIX_users
            where id = auth.uid() and role = 'superadmin'
          )
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    begin
      create policy "support_screenshot_delete"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'support-screenshots'
        and name like (auth.uid() || '/%')
      );
    exception
      when duplicate_object then
        null;
      when insufficient_privilege then
        null;
      when others then
        null;
    end;

    -- Bot project files policies
    begin
      create policy "EFAIX_bot_project_files_insert"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'EFAIX-artifacts'
        and name like ('bot-projects/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then null;
      when insufficient_privilege then null;
      when others then null;
    end;

    begin
      create policy "EFAIX_bot_project_files_select"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like ('bot-projects/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then null;
      when insufficient_privilege then null;
      when others then null;
    end;

    begin
      create policy "EFAIX_bot_project_files_delete"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'EFAIX-artifacts'
        and name like ('bot-projects/' || auth.uid() || '/%')
      );
    exception
      when duplicate_object then null;
      when insufficient_privilege then null;
      when others then null;
    end;
  end if;
end $$;

-- ============================================================================
-- INITIAL DATA
-- ============================================================================

-- Ensure config singleton exists
insert into public.EFAIX_config (id) values (1)
on conflict (id) do nothing;

-- ============================================================================
-- OPTIONAL: DATA RETENTION UTILITY
-- ============================================================================
-- This function helps manage database growth on free-tier plans by purging
-- old audit logs and quiz responses. Run manually or schedule via pg_cron.
--
-- Usage:
--   select public.EFAIX_purge_old_data(90, 365, 5000);
--
-- To automate (requires pg_cron extension):
--   select cron.schedule(
--     'EFAIX_purge_old_data_daily',
--     '0 3 * * *', -- 03:00 UTC daily
--     $$select public.EFAIX_purge_old_data(90, 365, 5000);$$
--   );

create or replace function public.EFAIX_purge_old_data(
  p_audit_days integer default 90,
  p_response_days integer default 365,
  p_batch integer default 5000
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff_audit timestamptz;
  v_cutoff_resp timestamptz;
  v_deleted integer;
begin
  v_cutoff_audit := now() - make_interval(days => greatest(0, p_audit_days));
  v_cutoff_resp := now() - make_interval(days => greatest(0, p_response_days));

  -- Purge audit rows in batches.
  loop
    with victims as (
      select id
      from public.EFAIX_audit
      where ts < v_cutoff_audit
      limit greatest(1, p_batch)
    )
    delete from public.EFAIX_audit a
    using victims v
    where a.id = v.id;

    get diagnostics v_deleted = row_count;
    exit when v_deleted = 0;
  end loop;

  -- Purge quiz responses in batches.
  loop
    with victims as (
      select id
      from public.EFAIX_quiz_responses
      where ts < v_cutoff_resp
      limit greatest(1, p_batch)
    )
    delete from public.EFAIX_quiz_responses r
    using victims v
    where r.id = v.id;

    get diagnostics v_deleted = row_count;
    exit when v_deleted = 0;
  end loop;
end $$;
