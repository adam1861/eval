# Course Feature Data Flow Diagram

## Teacher Sets Course Name

```
┌──────────────────────────────────────────────────────────────┐
│  TEACHER SETS COURSE NAME IN SETTINGS                       │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: Settings.tsx                                      │
│  - User enters "Math" in Course Name field                   │
│  - Clicks "Save Changes"                                     │
│  - Sends PUT /api/auth/me with {course_name: "Math"}        │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: main.py - PUT /api/auth/me                        │
│  - Receives course_name in request body                     │
│  - Updates user record in database                          │
│  - Sets EFAIX_users.course_name = "Math"                  │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Database: EFAIX_users table                                │
│  ┌────────┬───────────┬──────────────┬──────┐               │
│  │  id    │  email    │  full_name   │ ...  │               │
│  ├────────┼───────────┼──────────────┼──────┤               │
│  │ uuid1  │ teacher10 │  teacher10   │ Math │ ← Saved!      │
│  └────────┴───────────┴──────────────┴──────┘               │
│                                     course_name              │
└──────────────────────────────────────────────────────────────┘
```

## Teacher Assigns Quiz to Class

```
┌──────────────────────────────────────────────────────────────┐
│  TEACHER ASSIGNS QUIZ TO CLASS                               │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: Tests Management                                  │
│  - Teacher clicks "Assign to Class A"                        │
│  - Sends POST /api/tests/assign                             │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: main.py - POST /api/tests/assign                  │
│  - Gets teacher's course_name from user profile              │
│  - course_name = user.get("course_name") = "Math"          │
│  - Creates assignments for each student in class            │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: supabase_store.py - create_assignments_for_class  │
│  - For each student in class, creates assignment record     │
│  - Sets assignment.course_name = "Math"                     │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Database: EFAIX_assignments table                          │
│  ┌──────┬─────────┬──────────┬────────────┬──────┐          │
│  │  id  │ test_id │ class_id │ student_id │ ...  │          │
│  ├──────┼─────────┼──────────┼────────────┼──────┤          │
│  │ asg1 │ test1   │ classA   │  student1  │ Math │ ← Saved! │
│  │ asg2 │ test1   │ classA   │  student2  │ Math │ ← Saved! │
│  └──────┴─────────┴──────────┴────────────┴──────┘          │
│                                           course_name        │
└──────────────────────────────────────────────────────────────┘
```

## Student Views Assigned Tests (BEFORE THE FIX)

```
┌──────────────────────────────────────────────────────────────┐
│  STUDENT VIEWS ASSIGNED TESTS - BEFORE FIX ❌                │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: AssignedTestsPage.tsx                             │
│  - Student navigates to "Assigned Tests"                     │
│  - Sends GET /api/assignments/my-assignments                 │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: main.py - GET /api/assignments/my-assignments     │
│  - Calls STORE.load() to get assignments                    │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: supabase_store.py - load() ❌ BUG HERE!           │
│  - Reads from EFAIX_assignments table                      │
│  - ❌ Does NOT include course_name in returned data         │
│  - Returns: {id, test_id, class_id, student_id, ...}        │
│  - Missing: course_name field!                              │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: AssignedTests.tsx ❌                              │
│  - Receives assignments WITHOUT course_name                 │
│  - course: a.course_name || a.courseName || "General"      │
│  - All tests fall back to "General"                         │
│  - ❌ Student only sees "General" course, not "Math"        │
└──────────────────────────────────────────────────────────────┘
```

## Student Views Assigned Tests (AFTER THE FIX)

```
┌──────────────────────────────────────────────────────────────┐
│  STUDENT VIEWS ASSIGNED TESTS - AFTER FIX ✅                 │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: AssignedTestsPage.tsx                             │
│  - Student navigates to "Assigned Tests"                     │
│  - Sends GET /api/assignments/my-assignments                 │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: main.py - GET /api/assignments/my-assignments     │
│  - Calls STORE.load() to get assignments                    │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: supabase_store.py - load() ✅ FIXED!              │
│  - Reads from EFAIX_assignments table                      │
│  - ✅ NOW includes course_name in returned data             │
│  - Returns: {..., course_name: "Math"}                      │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: AssignedTests.tsx ✅                              │
│  - Receives assignments WITH course_name = "Math"           │
│  - course: a.course_name = "Math" ✅                        │
│  - Groups tests by course name                              │
│  - ✅ Student sees "Math" course card!                      │
│  - Clicking "Math" shows all tests from teacher10           │
└──────────────────────────────────────────────────────────────┘
```

## The Three Bug Fixes

### Fix #1: supabase_store.py - Load assignments with course_name
```python
# BEFORE (line 499)
"finalScore": a.get("final_score"),
# Missing course_name!

# AFTER (line 500)
"finalScore": a.get("final_score"),
"course_name": a.get("course_name") or "",  # ← ADDED
```

### Fix #2: supabase_store.py - Load users with course_name
```python
# BEFORE (line 397)
"photo_url": u.get("photo_url") or "",
# Missing course_name!

# AFTER (line 398)
"photo_url": u.get("photo_url") or "",
"course_name": u.get("course_name") or "",  # ← ADDED
```

### Fix #3: main.py - Include course_name in public user API
```python
# BEFORE (line 370)
"country": user.get("country") or "",
"learning_preferences": user.get("learning_preferences") or {},
# Missing course_name!

# AFTER (line 371)
"country": user.get("country") or "",
"course_name": user.get("course_name") or "",  # ← ADDED
"learning_preferences": user.get("learning_preferences") or {},
```

## Summary

The bug was a **data transformation issue**:
- ✅ Data was correctly **saved** to the database
- ❌ Data was **not loaded** when reading from the database
- ❌ Data was **not included** in API responses

The fix adds 3 lines to include the `course_name` field in all the right places, allowing the existing UI to work as designed.
