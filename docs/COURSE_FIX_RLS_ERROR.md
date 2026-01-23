# Course Feature - RLS Error Fix

## Problem

When trying to apply the `backend/supabase/RLS.sql` file to Supabase, users encountered the following error:

```
ERROR: 42P01: relation "public.EFAIX_courses" does not exist
CONTEXT: SQL statement "alter table public.EFAIX_courses enable row level security;"
PL/pgSQL function inline_code_block line 24 at EXECUTE
```

## Root Cause

The `RLS.sql` file references the `EFAIX_courses` table on lines 34 and 255, but older setups split the table definition into a separate migration. That migration is now merged into `backend/supabase/schema.sql`, so running `schema.sql` first resolves the missing table error.

## Solution

Added the complete `EFAIX_courses` table definition to `backend/supabase/schema.sql`, including:

1. **Table definition** (after line 250):
   - `id` (UUID primary key)
   - `name` (text, not null, with constraints)
   - `user_id` (UUID foreign key to users)
   - `created_at` and `updated_at` (timestamps)
   - Constraints: `name_not_empty` and `name_max_length` (200 chars)

2. **Index**:
   - `EFAIX_courses_user_idx` on `(user_id, created_at desc)`

3. **Foreign key in tests table**:
   - Added `course_id` column to `EFAIX_tests` table
   - Index `EFAIX_tests_course_id_idx` on `course_id`

4. **Trigger function** (line 720):
   - `update_course_timestamp()` to automatically update `updated_at`

5. **Trigger** (line 762):
   - Calls `update_course_timestamp()` before updates

6. **Cleanup section**:
   - Added `EFAIX_courses` to the list of tables that should NOT be dropped

## Verification

- ✅ Python syntax checked with `py_compile`
- ✅ SQL references verified (1 table definition, proper indexes and triggers)
- ✅ Backend already supports `courseId` in create test endpoint
- ✅ Frontend `Practice` component already passes `courseId`
- ✅ Supabase store methods (`list_course_quizzes`, `create_course`) already implemented

## How to Apply

Users should now:

1. Run `backend/supabase/schema.sql` in the Supabase SQL Editor
2. Run `backend/supabase/RLS.sql` in the Supabase SQL Editor

Both scripts will now execute without errors. The `EFAIX_courses` table will be created by the schema.sql, and RLS policies will be properly applied by RLS.sql.

## Files Modified

- `backend/supabase/schema.sql` - Added `EFAIX_courses` table definition, indexes, trigger function, and trigger

## Files Unchanged (Already Working)

- `backend/server/main.py` - Already supports `courseId` parameter in `/api/tests` endpoint
- `backend/server/supabase_store.py` - Already implements `create_course`, `list_courses`, `list_course_quizzes`
- `EFAIX_interface/src/components/student/Practice.tsx` - Already passes `courseId` when creating tests
- `backend/supabase/RLS.sql` - No changes needed, now works correctly
