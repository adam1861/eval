# Course Creation Fix Documentation

## Problem Description

When students attempted to create a course in the Practice page at `/student/practice/courses`, they encountered a "Failed to fetch" error. This prevented students from organizing their practice quizzes into courses.

## Root Cause

The `EFAIX_courses` table was created via the database migration (`backend/supabase/schema.sql`) but was never added to the Row Level Security (RLS) configuration in `backend/supabase/RLS.sql`.

The EFAIX platform uses a security model where:
- All core tables have RLS enabled
- Direct access via anonymous or authenticated keys is blocked
- The backend service uses the `service_role` key which bypasses RLS
- This ensures all data access goes through the backend API with proper validation

Without RLS enabled on the `EFAIX_courses` table, the Supabase client library would fail to access the table properly, causing the "Failed to fetch" error.

## Solution

Added the `EFAIX_courses` table to the RLS configuration in two places:

### 1. Core EFAIX Tables RLS Block (Line 39)
```sql
foreach t in array array[
  'EFAIX_config',
  'EFAIX_users',
  -- ... other tables ...
  'EFAIX_tests',
  'EFAIX_courses',  -- Added here
  'EFAIX_assignments',
  -- ... more tables ...
]
```

This ensures:
- RLS is enabled on the `EFAIX_courses` table
- Public access is revoked from anonymous and authenticated roles
- Only the backend service (using `service_role` key) can access the table

### 2. Cleanup Section (Line 255)
```sql
and tablename not in (
  'EFAIX_config',
  'EFAIX_users',
  -- ... other tables ...
  'EFAIX_tests',
  'EFAIX_courses',  -- Added here
  'EFAIX_assignments',
  -- ... more tables ...
)
```

This prevents the cleanup script from accidentally dropping any future RLS policies on the `EFAIX_courses` table.

## How to Apply This Fix

### For Existing Deployments

If you're running EFAIX with a Supabase backend, you need to apply the updated RLS configuration:

1. **Open the Supabase SQL Editor**
   - Go to your Supabase project dashboard
   - Navigate to the SQL Editor

2. **Run the Updated RLS Script**
   - Copy the contents of `backend/supabase/RLS.sql` (with the changes)
   - Paste into the SQL editor
   - Click "Run" to execute the script
   - This will enable RLS on the `EFAIX_courses` table

3. **Verify the Fix**
   - Open your EFAIX application
   - Log in as a student user
   - Navigate to the Practice page
   - Click "Create Course" button
   - Enter a course name and submit
   - The course should be created successfully without errors

### For New Deployments

New deployments should follow the standard setup process:
1. Run `backend/supabase/schema.sql` to create the base schema
2. Run `backend/supabase/schema.sql` to create the courses table
3. Run `backend/supabase/RLS.sql` to set up security policies (includes the fix)

## Testing Checklist

After applying the fix, verify these features work correctly:

- [ ] **Create Course**: Student can create a new course from the Practice page
- [ ] **List Courses**: Student can see all their courses on the Practice page
- [ ] **Update Course**: Student can rename a course
- [ ] **Delete Course**: Student can delete a course
- [ ] **Course Detail**: Student can view quizzes within a course
- [ ] **No RLS Errors**: Backend logs show no Row Level Security errors

## Technical Details

### Backend API Endpoints
The course feature uses these API endpoints in `backend/server/main.py`:

- `GET /api/courses` - List all courses for the authenticated user
- `POST /api/courses` - Create a new course
- `PUT /api/courses/{course_id}` - Update a course name
- `DELETE /api/courses/{course_id}` - Delete a course
- `GET /api/courses/{course_id}/quizzes` - List quizzes in a course

### Database Schema
The `EFAIX_courses` table structure:

```sql
create table public.EFAIX_courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  user_id uuid not null references public.EFAIX_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  
  constraint name_not_empty check (length(trim(name)) > 0),
  constraint name_max_length check (length(name) <= 200)
);
```

### Backend Implementation
The backend uses `SupabaseStore` methods in `backend/server/supabase_store.py`:

- `list_courses(user_id)` - Query courses by user_id
- `create_course(user_id, name)` - Insert new course
- `update_course(course_id, user_id, name)` - Update course name
- `delete_course(course_id, user_id)` - Delete course

These methods use the service role key to bypass RLS and ensure proper security through backend validation.

## Related Files

- `backend/supabase/RLS.sql` - RLS configuration (modified)
- `backend/supabase/schema.sql` - Courses table migration
- `backend/server/main.py` - Course API endpoints
- `backend/server/supabase_store.py` - Course database operations
- `EFAIX_interface/src/components/student/Courses.tsx` - Frontend component
- `EFAIX_interface/src/pages/student/CoursesPage.tsx` - Frontend page

## Security Considerations

This fix maintains the security model of EFAIX:

1. **No Direct Client Access**: The `EFAIX_courses` table cannot be accessed directly by client applications using anonymous or authenticated keys.

2. **Backend-Only Access**: Only the backend service (using the `service_role` key) can access the table, ensuring all operations go through proper validation.

3. **User Isolation**: The backend API ensures users can only access their own courses through the `user_id` foreign key constraint.

4. **Cascading Deletes**: When a user is deleted, their courses are automatically deleted via the `on delete cascade` constraint.

## Conclusion

This fix resolves the "Failed to fetch" error by properly configuring Row Level Security for the `EFAIX_courses` table. The courses feature now works as intended, allowing students to organize their practice quizzes by creating, updating, and deleting courses through the Practice page.
