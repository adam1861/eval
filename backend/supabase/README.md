# Eval Supabase SQL Scripts

This directory contains the complete SQL setup for the Eval database in Supabase (PostgreSQL).

## Files

There are only **2 SQL files** you need:

### 1. `schema.sql` - Complete Database Schema
**Run this first** when setting up a new Supabase project.

This comprehensive script includes:
- **Core Eval tables**: Users, classes, tests, assignments, quiz sessions, responses
- **Support system tables**: Tickets, responses, activity tracking
- **Memory agent tables**: Events, concept state, misconceptions, session summaries, preferences
- **Enums**: Namespaced type definitions (eval_user_role, eval_plan_level, eval_test_kind, eval_test_status, etc.)
- **Functions**: Job claiming, reflection processing, support triggers, data retention utilities
- **Storage policies**: Course uploads, profile photos, support screenshots (with graceful permission handling)
- **Cleanup logic**: Automatically removes obsolete tables and legacy login_attempts table

**Apply in**: Supabase SQL Editor with postgres role

**What it creates**:
- 25 tables with proper foreign keys and constraints
- 48 indexes for optimal query performance
- 11 enum types for type-safe categorical data
- 5 helper functions (queue management, triggers, data retention)
- Storage bucket and policies for authenticated users
- Initial configuration data

**Runnable as postgres role**: Yes - includes exception handling for permission issues

**Usage**:
```sql
-- Copy and paste the entire contents of schema.sql into Supabase SQL Editor
-- Role: postgres
-- Click "Run" to execute
```

### 2. `RLS.sql` - Row Level Security Policies
**Run this after `schema.sql`** to enable security policies.

This consolidated script includes:
- **Core Eval RLS**: Blocks direct client access (backend uses service_role which bypasses RLS)
- **Support system RLS**: Users can access own tickets; superadmins can access all
- **Memory agent RLS**: Blocks direct client access (backend-only tables)
- **Cleanup logic**: Automatically removes obsolete RLS policies (with graceful permission handling)

**Apply in**: Supabase SQL Editor with postgres role

**What it does**:
- Enables Row Level Security on all Eval tables only
- Revokes direct access from `anon` and `authenticated` roles
- Creates policies for support system (user + superadmin access)
- Removes policies on obsolete tables/buckets

**Runnable as postgres role**: Yes - includes exception handling for permission issues

**Usage**:
```sql
-- Copy and paste the entire contents of RLS.sql into Supabase SQL Editor
-- Role: postgres
-- Click "Run" to execute
```

**Note**: The backend server uses `SUPABASE_SERVICE_ROLE_KEY` which bypasses RLS. These policies protect against unauthorized direct database access via the publishable key.

## Quick Start

For a **new Supabase project**:

1. Open Supabase SQL Editor
2. Ensure you're using the **postgres** role
3. Copy and paste the entire contents of `schema.sql`
4. Click **Run**
5. Copy and paste the entire contents of `RLS.sql`
6. Click **Run**
7. Done!

For an **existing deployment** adding the Courses feature:

1. Open Supabase SQL Editor
2. Copy and paste the entire contents of `schema.sql`
3. Click **Run**
4. Copy and paste the entire contents of `RLS.sql`
5. Click **Run**
6. Restart your backend service
7. Done!

All scripts are:
- ✅ Idempotent (safe to re-run)
- ✅ Runnable as postgres role
- ✅ Include exception handling for permission issues
- ✅ Include cleanup of obsolete tables/policies
- ✅ Safe to run in a shared Supabase project (types/functions are namespaced)

## Course Organization Feature

The `schema.sql` script adds the ability for students to organize practice quizzes into courses:

- Creates `Eval_courses` table for course management
- Adds `course_id` column to `Eval_tests` table
- Creates indexes for efficient course/quiz queries

**IMPORTANT**: After running `schema.sql`, you **must** run `RLS.sql` to enable Row Level Security on the courses table. Without RLS, API calls to `/api/courses` will fail with "Failed to fetch" errors.

### Troubleshooting Courses Feature

**"Failed to fetch" error on `/api/courses` endpoints:**
- **Cause**: RLS not configured on `Eval_courses` table
- **Solution**: Run `RLS.sql` in Supabase SQL Editor, then restart backend service
- **Verification**: Check backend logs for specific error messages

**Backend logs show "403 Forbidden" or "401 Unauthorized":**
- **Cause**: Either RLS not configured, or wrong Supabase credentials
- **Solution**: 
  1. Verify `SUPABASE_SERVICE_ROLE_KEY` is set correctly (not the publishable key!)
  2. Run `RLS.sql` script
  3. Restart backend service

See `COURSE_FEATURE_DEPLOYMENT_GUIDE.md` in the repository root for detailed troubleshooting.

## Optional Features

### Data Retention (Free Tier Storage Management)

The `schema.sql` file includes an optional data retention function `Eval_purge_old_data()` that helps manage database growth:

- Purges audit logs older than 90 days (configurable)
- Purges quiz responses older than 365 days (configurable)
- Batch-processes deletes to avoid locks

**Manual execution**:
```sql
-- Purge data older than defaults (90 days for audit, 365 days for responses)
select public.Eval_purge_old_data();

-- Custom retention periods
select public.Eval_purge_old_data(30, 180, 5000); -- 30 days audit, 180 days responses
```

**Automated execution** (requires pg_cron extension):
```sql
select cron.schedule(
  'Eval_purge_old_data_daily',
  '0 3 * * *', -- 03:00 UTC daily
  $$select public.Eval_purge_old_data(90, 365, 5000);$$
);
```

## Storage Bucket Configuration

After running `schema.sql`, you may need to manually create the main storage bucket:

1. Go to Supabase Dashboard → Storage
2. Create a new bucket named **`Eval-artifacts`**
3. Set to **Private** (not public)
4. Configure allowed MIME types:
   - `application/pdf`
   - `application/vnd.openxmlformats-officedocument.*`
   - `image/*`
5. Set file size limit: **50MB**

The `support-screenshots` bucket is automatically created by the schema.sql script.

## Permission Handling

Both SQL files are designed to work with the **postgres** role in Supabase SQL Editor. They include graceful handling for permission issues:

- **Storage policies**: If postgres role lacks permission to create policies on `storage.objects`, a notice is raised and the script continues
- **Policy cleanup**: If postgres role lacks permission to drop obsolete storage policies, a notice is raised and the script continues
- **All other operations**: Run successfully with postgres role

This means:
- ✅ Schema creation always succeeds
- ✅ RLS policy creation always succeeds
- ⚠️ Storage policies may be skipped if insufficient privileges (doesn't affect core functionality)

## Verification

After running `schema.sql`, verify the setup:

```sql
-- Check tables were created
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name LIKE 'Eval_%'
ORDER BY table_name;

-- Check enums were created
SELECT typname 
FROM pg_type 
WHERE typname LIKE 'eval_%'
ORDER BY typname;

-- Check functions were created
SELECT routine_name 
FROM information_schema.routines 
WHERE routine_schema = 'public' 
  AND routine_name LIKE 'eval_%'
ORDER BY routine_name;
```

After running `RLS.sql`, verify RLS is enabled:

```sql
-- Check RLS is enabled on tables
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename LIKE 'eval_%'
ORDER BY tablename;

-- Check policies were created
SELECT schemaname, tablename, policyname 
FROM pg_policies 
WHERE schemaname = 'public' 
  AND tablename LIKE 'eval_%'
ORDER BY tablename, policyname;
```

## Troubleshooting

### "relation already exists" error
- This is normal if re-running scripts
- All `CREATE` statements use `IF NOT EXISTS` for idempotency
- Safe to re-run scripts multiple times

### "permission denied" or "insufficient privilege" errors
- These are usually related to storage.objects policies
- The scripts include exception handling to gracefully skip these
- Core schema and RLS creation will succeed
- Storage policies may need to be created by Supabase support or using the dashboard

### Tables created but app shows errors
- Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`
- Check backend logs for specific error messages
- Ensure RLS policies are applied if using authenticated access

### "function does not exist" error
- Re-run `schema.sql` to create missing functions
- Check function names match those in `backend/server/supabase_store.py`

## Related Documentation

- Main README: `../../README.md`
- Storage setup: `../../docs/SUPABASE_STORAGE_SETUP.md` (if it exists)
- Database optimization: `../../docs/DATABASE_OPTIMIZATION.md` (if it exists)
- Queue worker architecture: `../../docs/QUEUE_WORKER_SUPABASE.md` (if it exists)
- Memory agent: `../../docs/MEMORY_AGENT_SUMMARY.md` (if it exists)

## Notes

- ✅ Both files are **idempotent** and safe to re-run
- ✅ Both files are **runnable as postgres role**
- ✅ Both files include **graceful permission handling**
- ✅ The `schema.sql` file is the **source of truth** for the database structure
- ✅ The `RLS.sql` file is the **source of truth** for security policies
- ✅ Both scripts include **automatic cleanup** of obsolete tables/policies
- ✅ Data retention utilities are **included in schema.sql** (optional to use)
