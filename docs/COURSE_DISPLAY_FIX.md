# Fix for Assigned Course Display Issue

## Problem Statement

Students were not seeing course names (e.g., "math") in the "Assigned Tests" page even though:
- The teacher had set their course name in their profile
- The teacher was assigned to the class
- The test was assigned to the class containing the student

## Root Cause

The database schema (`backend/supabase/schema.sql`) was missing the `course_name` column in several tables:
- `EFAIX_users` - stores teacher's course name
- `EFAIX_assignments` - stores the course for each assignment
- `EFAIX_tests` - stores the course for each test
- `EFAIX_class_teachers` - stores course per teacher-class relationship

Even though the backend code (in `backend/server/main.py` and `backend/server/supabase_store.py`) was attempting to read and write the `course_name` field, the database schema didn't include these columns.

## Solution

Updated the `backend/supabase/schema.sql` file to include:

1. **`course_name` column in `EFAIX_users` table** (line 149):
   ```sql
   course_name text
   ```

2. **`course_name` column in `EFAIX_class_teachers` table** (line 189):
   ```sql
   course_name text
   ```

3. **`course_name` column in `EFAIX_tests` table** (line 234):
   ```sql
   course_name text
   ```

4. **`course_name` column in `EFAIX_assignments` table** (line 259):
   ```sql
   course_name text
   ```

5. **Appropriate indexes** for efficient course lookups on all tables

6. **Backward-compatible ALTER TABLE statements** to add columns to existing databases:
   ```sql
   do $$ begin
     alter table public.EFAIX_assignments add column if not exists course_name text;
   exception when others then null; end $$;
   ```

## How to Apply This Fix

### For New Deployments

Simply run the updated `backend/supabase/schema.sql` file in the Supabase SQL editor. All tables will be created with the `course_name` columns included.

### For Existing Databases

The schema file includes backward-compatible `ALTER TABLE` statements that will:
1. Add the `course_name` column if it doesn't exist
2. Skip gracefully if the column already exists
3. Create indexes for efficient course-based queries

**To apply to an existing database:**

1. Open your Supabase project dashboard
2. Navigate to SQL Editor
3. Run the updated `backend/supabase/schema.sql` file
4. The ALTER TABLE statements will automatically add the missing columns

**Or apply just the migration:**

Alternatively, you can run just the migration file:
```sql
-- Run backend/supabase/schema.sql
```

## How It Works

### Backend Flow

1. **Teacher sets course name** in their profile (`course_name` field in `EFAIX_users`)
2. **Teacher assigns test** to a class via `/api/tests/assign`
3. **Backend retrieves course name** from the teacher's profile:
   ```python
   course_name = user.get("course_name") or test.get("course_name") or ""
   ```
4. **Backend creates assignments** with the course name:
   ```python
   create_assignments_for_class(
       test_id=test_id,
       class_id=class_id,
       student_ids=[...],
       course_name=course_name,
   )
   ```
5. **Assignments are stored** in the database with the `course_name` field populated

### Frontend Flow

1. **Student loads "Assigned Tests" page** (`/student/assigned-tests`)
2. **Frontend fetches assignments** from `/api/assignments/my-assignments`
3. **Backend returns assignments** with the `course_name` field included
4. **Frontend displays courses**:
   - Groups tests by course in "By Course" view
   - Shows course name for each test in "List View"
   - Falls back to "General" if no course name is provided

### Frontend Code Reference

From `EFAIX_interface/src/components/student/AssignedTests.tsx` (line 56):
```typescript
course: a.course_name || a.courseName || DEFAULT_COURSE_NAME,
```

The frontend checks for `course_name` (snake_case) or `courseName` (camelCase) and falls back to "General" if neither is present.

## Testing

After applying this fix, verify:

1. **Teacher can set course name** in Settings page
2. **Teacher assigns test** to a class
3. **Student sees course name** in the "Assigned Tests" page:
   - Course name appears in the course grouping (By Course view)
   - Course name appears in the test details (List View)

## Related Files

- `backend/supabase/schema.sql` - Main database schema (now updated)
- `backend/supabase/schema.sql` - Migration file for course support
- `backend/server/main.py` - Backend API endpoints
- `backend/server/supabase_store.py` - Database operations
- `EFAIX_interface/src/components/student/AssignedTests.tsx` - Frontend component

## Additional Notes

- The `course_name` field is optional (nullable) to maintain backward compatibility
- If no course name is set, tests will be grouped under "General"
- The frontend gracefully handles missing course names
- Indexes are created on `course_name` columns for efficient filtering and grouping
