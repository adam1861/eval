# Testing Checklist for Course Display Fix

## Prerequisites
- [ ] Applied the updated `backend/supabase/schema.sql` to your Supabase database
- [ ] Backend server is running
- [ ] Frontend is running

## Test Scenario: Teacher10 + Ayoub EN-NADIF + ClassA + Math Course

### Step 1: Verify Database Schema
```sql
-- In Supabase SQL Editor, run:
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'EFAIX_assignments' AND column_name = 'course_name';

-- Expected result: One row showing course_name | text
```

### Step 2: Set Teacher's Course Name
- [ ] Log in as teacher10 (teacher10@gmail.com)
- [ ] Navigate to Settings page
- [ ] Verify "Course Name" field is visible
- [ ] Enter "math" in the Course Name field
- [ ] Click Save/Update
- [ ] Verify success message appears

**Expected Database State:**
```sql
SELECT email, course_name FROM EFAIX_users WHERE email = 'teacher10@gmail.com';
-- Should show: teacher10@gmail.com | math
```

### Step 3: Verify Class Assignment
- [ ] Still logged in as teacher10
- [ ] Navigate to Classes page
- [ ] Verify "ClassA" exists
- [ ] Click on "ClassA" to manage it
- [ ] Verify teacher10 is in the teachers list
- [ ] Verify "Ayoub EN-NADIF" is in the students list

### Step 4: Assign a Test
- [ ] Navigate to Tests page (as teacher10)
- [ ] Create a new test OR select an existing test
- [ ] Click "Assign Test" or "Assign to Class"
- [ ] Select "ClassA" from the class dropdown
- [ ] Set a due date (optional)
- [ ] Click "Assign" button
- [ ] Verify success message appears

**Expected Backend Behavior:**
The backend should:
1. Retrieve teacher10's `course_name` ("math") from the users table
2. Create assignment records for all students in ClassA
3. Store `course_name="math"` in each assignment record

**Verify in Database:**
```sql
SELECT 
  a.id,
  a.course_name,
  u.full_name as student_name,
  t.title as test_title
FROM EFAIX_assignments a
JOIN EFAIX_users u ON a.student_id = u.id
JOIN EFAIX_tests t ON a.test_id = t.id
WHERE u.email LIKE '%ayoub%' OR u.full_name LIKE '%Ayoub%';

-- Should show: assignment with course_name = 'math'
```

### Step 5: Verify Student View
- [ ] Log out from teacher10 account
- [ ] Log in as Ayoub EN-NADIF student account
- [ ] Navigate to "Assigned Tests" page
- [ ] Verify the page loads without errors

#### Test: "By Course" View
- [ ] Click the "By Course" button (should be selected by default)
- [ ] **CRITICAL:** Verify you see a course card labeled "math"
- [ ] Click on the "math" course card
- [ ] Verify the assigned test appears in the list
- [ ] Verify test details show:
  - Test title
  - Class: ClassA
  - Teacher: teacher10
  - Questions count
  - Due date (if set)

#### Test: "List View"
- [ ] Click the "List View" button
- [ ] Verify all assigned tests are shown in a list
- [ ] **CRITICAL:** Each test should show "Course: math" in the metadata
- [ ] Verify you can see the course name displayed in the test card

### Step 6: Test Backward Compatibility
- [ ] Create another test assignment WITHOUT setting a course name
  1. Log in as a different teacher (or clear teacher10's course_name)
  2. Assign a test to a class
- [ ] Log in as a student in that class
- [ ] Navigate to Assigned Tests
- [ ] Verify the test appears under "General" course (fallback)
- [ ] Verify the app doesn't crash or show errors

### Step 7: Edge Cases
- [ ] Test with empty course name (blank string)
  - Expected: Should appear under "General"
- [ ] Test with special characters in course name (e.g., "Math & Science")
  - Expected: Should display correctly
- [ ] Test with very long course name (e.g., 100+ characters)
  - Expected: Should display with proper truncation or wrapping

## Expected Results Summary

### ✅ Success Criteria
1. Teacher can set course name in profile
2. Course name is saved to database (EFAIX_users.course_name)
3. When assigning test, course name is copied to assignment (EFAIX_assignments.course_name)
4. Student sees course name in "Assigned Tests" page
5. Tests are grouped by course in "By Course" view
6. Course name appears in test details in "List View"
7. Tests without course name appear under "General"
8. No errors or crashes occur

### ❌ Failure Indicators
- Student doesn't see course name in Assigned Tests
- Course grouping shows only "General" despite course being set
- Database queries show NULL in course_name column
- Console errors in browser DevTools
- Backend API errors in server logs

## Troubleshooting

### Issue: Course name not appearing for student
1. Check database:
   ```sql
   -- Verify teacher has course_name
   SELECT email, course_name FROM EFAIX_users WHERE email = 'teacher10@gmail.com';
   
   -- Verify assignment has course_name
   SELECT a.course_name, u.full_name 
   FROM EFAIX_assignments a
   JOIN EFAIX_users u ON a.student_id = u.id
   WHERE u.email LIKE '%ayoub%';
   ```

2. Check backend logs for errors during assignment creation

3. Check browser DevTools console for frontend errors

4. Verify the schema update was applied correctly:
   ```sql
   \d EFAIX_assignments
   -- Should show course_name column
   ```

### Issue: Schema update didn't apply
- Re-run the entire `backend/supabase/schema.sql` file
- The `ALTER TABLE IF NOT EXISTS` statements are safe to run multiple times
- Check Supabase logs for any SQL errors

### Issue: Old assignments don't have course name
This is expected! The fix only applies to:
- New assignments created after applying the schema update
- Assignments where the teacher has a course_name set

Old assignments without course_name will show under "General" - this is correct behavior.

## API Testing (Optional)

### Test Backend API Directly
```bash
# Get student assignments (requires auth token)
curl -H "Authorization: Bearer YOUR_SESSION_TOKEN" \
  http://localhost:8001/api/assignments/my-assignments

# Expected response includes:
# {
#   "assignments": [
#     {
#       "id": "asg_xxx",
#       "course_name": "math",  // <-- Should be present!
#       "class_name": "ClassA",
#       "student_id": "...",
#       "test": { ... }
#     }
#   ]
# }
```

## Completion Checklist
- [ ] All tests in Step 1-7 passed
- [ ] Student can see course "math" in Assigned Tests
- [ ] "By Course" view groups tests correctly
- [ ] "List View" shows course names
- [ ] Backward compatibility verified (assignments without course work)
- [ ] No errors in browser console
- [ ] No errors in backend logs
- [ ] Database queries confirm course_name is stored correctly

---

If all tests pass, the fix is working correctly! 🎉
