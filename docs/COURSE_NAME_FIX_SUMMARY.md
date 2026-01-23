# Course Name Database Issue - Fix Summary

## Issue Description

When teachers set the `course_name` field in their profile settings, the value was not being saved to the Supabase database. Consequently, when teachers assigned tests to students, the course name was not included in the assignments, preventing students from seeing the course name in the "Assigned Tests" page.

### Screenshots from Issue

1. **Database View**: Shows teacher profile with course_name field (teacher10 profile shows empty course_name in database)
2. **Profile Settings**: Shows teacher entering "maths" as course name in the profile form

## Root Causes

### 1. Profile Update Issue
The `patch_user` method in `backend/server/supabase_store.py` (lines 1484-1555) was handling profile field updates for:
- `fullName` → `full_name` (database column)
- `school` → `school`
- `country` → `country`
- `role` → `role`

But it was **missing** the `course_name` field, even though:
- It was listed in `UPDATABLE_PROFILE_FIELDS` constant in `main.py`
- The frontend was sending it in the PUT request
- The database column existed in `EFAIX_users` table

### 2. Assignment Schema Issue
The `EFAIX_assignments` table was missing a `course_name` column. The original migration (`schema.sql`) added `course_name` to:
- ✅ `EFAIX_users` table (for teachers)
- ✅ `EFAIX_class_teachers` table
- ✅ `EFAIX_tests` table
- ❌ `EFAIX_assignments` table (MISSING)

### 3. Assignment Creation Issue
The `create_assignments_for_class` method in `supabase_store.py` wasn't:
- Accepting a `course_name` parameter
- Retrieving the teacher's course name
- Storing course_name in assignment records

## Changes Made

### 1. Backend: supabase_store.py

#### Fix 1: Add course_name handling to patch_user
```python
# Line 1508-1509 (added)
if "course_name" in patch:
    row["course_name"] = str(patch.get("course_name") or "")
```

#### Fix 2: Update create_assignments_for_class signature
```python
# Line 1994-2001 (modified)
def create_assignments_for_class(
    self,
    *,
    test_id: str,
    class_id: str,
    student_ids: List[str],
    due_date: Optional[str] = None,
    course_name: Optional[str] = None,  # NEW parameter
) -> List[Dict[str, Any]]:
```

#### Fix 3: Store course_name in assignment records
```python
# Line 2033-2034 (added)
# Convert course_name to string, defaulting to empty if None
course = str(course_name or "")

# Line 2066 (added to new_rows)
"course_name": course,

# Line 2082 (added to created list)
"course_name": course,
```

### 2. Backend: main.py

#### Fix 1: Pass course_name in assign_test endpoint
```python
# Line 2697-2704 (modified)
# Get course name from the teacher's profile or from the test
course_name = user.get("course_name") or test.get("course_name") or ""
created = getattr(STORE, "create_assignments_for_class")(
    test_id=test_id,
    class_id=class_id,
    student_ids=[str(s) for s in (cls.get("students") or [])],
    due_date=_normalize_due_date(due_date),
    course_name=course_name,  # NEW parameter
)
```

#### Fix 2: Pass course_name in approve_test endpoint
```python
# Line 2764-2774 (modified)
# Get course name from test owner (the teacher who created the test)
users_by_id = {u.get("id"): u for u in (store.get("users") or [])}
test_owner = users_by_id.get(test_obj.get("owner_id"))
course_name = (test_owner.get("course_name") if test_owner else None) or test_obj.get("course_name") or ""
_test_update(test_id, {"status": "approved"})
getattr(STORE, "create_assignments_for_class")(
    test_id=test_id,
    class_id=class_id,
    student_ids=[str(s) for s in (cls.get("students") or [])],
    due_date=None,
    course_name=course_name,  # NEW parameter
)
```

#### Fix 3: Fix regex pattern in _normalize_due_date (code review feedback)
```python
# Line 2684 (fixed)
# Before: r"^(\\d{4}-\\d{2}-\\d{2})"
# After:  r"^(\d{4}-\d{2}-\d{2})"
```

### 3. Database: schema.sql

#### Added course_name column to assignments table
```sql
-- Add course_name to assignments table
-- This allows students to see which course each assignment is for
do $$ begin
  alter table public.EFAIX_assignments add column if not exists course_name text;
exception when others then null; end $$;

create index if not exists EFAIX_assignments_course_idx on public.EFAIX_assignments(course_name) where course_name is not null;
```

### 4. Frontend: No Changes Required

The frontend (`EFAIX_interface/src/components/student/AssignedTests.tsx`) was already correctly configured:

```typescript
// Line 56 - Already handling course_name
course: a.course_name || a.courseName || DEFAULT_COURSE_NAME,
```

The component displays courses in a grouped view and handles fallback to "General" if no course is specified.

## Data Flow

### Before Fix (Broken)
```
1. Teacher enters "maths" in profile → PUT /api/auth/me
2. Backend receives course_name but patch_user ignores it ❌
3. Database: EFAIX_users.course_name remains NULL ❌
4. Teacher assigns test → POST /api/tests/assign
5. create_assignments_for_class doesn't retrieve or store course_name ❌
6. Database: EFAIX_assignments has no course_name column ❌
7. Student views assignments → course_name is missing
8. Frontend shows "General" as fallback
```

### After Fix (Working)
```
1. Teacher enters "maths" in profile → PUT /api/auth/me
2. Backend receives course_name and patch_user saves it ✅
3. Database: EFAIX_users.course_name = "maths" ✅
4. Teacher assigns test → POST /api/tests/assign
5. Backend retrieves teacher's course_name ✅
6. create_assignments_for_class stores course_name in assignment ✅
7. Database: EFAIX_assignments.course_name = "maths" ✅
8. Student views assignments → GET /api/assignments/my-assignments
9. Frontend displays "maths" in course field ✅
```

## Testing Instructions

### 1. Database Migration (Production)
Run the updated migration script:
```bash
# Connect to Supabase SQL Editor
# Run: backend/supabase/schema.sql
```

This will:
- Add `course_name` column to `EFAIX_assignments` table if it doesn't exist
- Create an index for efficient course lookups
- Safe to run multiple times (uses `IF NOT EXISTS`)

### 2. Manual Testing Workflow

#### Test 1: Profile Update
1. Log in as a teacher (e.g., teacher10)
2. Navigate to Settings/Profile page
3. Enter a course name (e.g., "Mathematics")
4. Click "Save Changes"
5. **Verify**: Check Supabase `EFAIX_users` table → `course_name` should be "Mathematics"

#### Test 2: Assignment Creation
1. Still logged in as teacher
2. Create or select a test
3. Assign the test to a class with students
4. **Verify**: Check Supabase `EFAIX_assignments` table → all new assignments should have `course_name = "Mathematics"`

#### Test 3: Student View
1. Log in as a student in that class
2. Navigate to "Assigned Tests" page
3. **Verify**: The assigned test should show "Mathematics" as the course name
4. **Verify**: Tests are grouped by course when using "By Course" view

#### Test 4: Existing Assignments
1. For assignments created before the fix, `course_name` will be NULL
2. These will display as "General" in the frontend (expected behavior)
3. New assignments will have the correct course name

### 3. Edge Cases to Test

- **Teacher with no course name**: Assignments should have empty course_name, display as "General"
- **Test with course_name**: If teacher profile has no course but test has one, use test's course_name
- **Multiple teachers**: Each teacher's course_name should be independent
- **Course name update**: Changing teacher's course_name should affect future assignments, not existing ones

## Deployment Checklist

- [ ] Run database migration: `backend/supabase/schema.sql`
- [ ] Deploy backend changes (main.py, supabase_store.py)
- [ ] Monitor logs for any errors in assignment creation
- [ ] Verify existing functionality still works
- [ ] Test profile updates with teacher accounts
- [ ] Test assignment creation and student views
- [ ] Check for any performance issues with new index

## Impact Analysis

### Breaking Changes
None. All changes are backward compatible:
- New database column is nullable
- Frontend already handles missing course_name with fallback
- Existing assignments without course_name will continue to work

### Performance
- Minimal impact: added one column to assignments table
- Index created for efficient course lookups
- No additional database queries required

### Affected Components
- ✅ Teacher Profile Settings
- ✅ Test Assignment Flow
- ✅ Student Assigned Tests View
- ✅ Test Approval Flow (Admin)

### Not Affected
- Practice tests (separate from assignments)
- Class management
- User authentication
- Test generation

## Security Review

- ✅ No SQL injection risks (uses parameterized queries)
- ✅ No XSS vulnerabilities (course_name is text, properly escaped)
- ✅ Authorization checks remain in place (teacher-only, student-only endpoints)
- ✅ CodeQL scan passed with 0 alerts

## Rollback Plan

If issues arise, rollback is straightforward:

1. **Code Rollback**: Revert commits (git revert)
2. **Database**: Column can remain (no harm), or drop with:
   ```sql
   ALTER TABLE public.EFAIX_assignments DROP COLUMN IF EXISTS course_name;
   ```
3. **Frontend**: No changes required

## Additional Notes

- The `course_name` field is optional (can be empty)
- Frontend displays "General" when course_name is empty/null
- The same course_name field is used in:
  - `EFAIX_users` (teacher's default course)
  - `EFAIX_tests` (test-specific course)
  - `EFAIX_class_teachers` (course for specific class-teacher relationship)
  - `EFAIX_assignments` (course for specific assignment) - NEWLY ADDED

## Files Changed

1. `backend/server/supabase_store.py` - Add course_name handling in patch_user and create_assignments_for_class
2. `backend/server/main.py` - Pass course_name in assign_test and approve_test endpoints, fix regex
3. `backend/supabase/schema.sql` - Add course_name column to EFAIX_assignments table

## Commits

1. `782b7bc` - Fix course_name not being saved and propagated to assignments
2. `f003760` - Address code review feedback (regex fix, comment improvement)

## Resolution

This fix resolves **both** issues mentioned in the problem statement:

1. ✅ **Profile Issue**: Teachers can now set course_name in profile and it saves to database
2. ✅ **Assignment Issue**: Students can now see the course name in their "Assigned Tests" page

The root cause was a simple omission in the `patch_user` method and missing database schema, which has now been corrected with minimal, surgical changes to the codebase.
