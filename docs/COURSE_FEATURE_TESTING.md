# Course Organization Feature - Testing Guide

## Prerequisites
1. Database migration applied: `backend/supabase/schema.sql`
2. Backend and frontend deployed with latest code
3. Test accounts: 1 teacher, 2 students, 1 class

## Testing Scenarios

### Scenario 1: Teacher Sets Course Name

**Steps:**
1. Login as a teacher
2. Navigate to Settings page
3. Locate the "Course Name" field (should be visible below Country field)
4. Enter "Advanced Mathematics"
5. Click "Save Changes"
6. Verify success toast appears
7. Refresh the page
8. Verify the course name persists

**Expected Results:**
- Course Name field is only visible for teachers
- Field has placeholder: "e.g., Mathematics, Physics, Computer Science"
- Helper text: "This helps students identify the subject you teach."
- Value is saved and persists across sessions

---

### Scenario 2: Teacher Assigns Test With Course

**Steps:**
1. Login as teacher with course name set (from Scenario 1)
2. Create a new test
3. Assign the test to a class
4. Check backend logs or database to verify course_name is included

**Expected Results:**
- Assignment includes course_name field
- Course name comes from teacher's profile

---

### Scenario 3: Student Views Courses (Default View)

**Steps:**
1. Login as a student in the class (from Scenario 2)
2. Navigate to "Assigned Tests" page
3. Verify the default view shows course cards

**Expected Results:**
- Page shows "By Course" view by default
- Course card displays:
  - Book icon with gradient background
  - Course name "Advanced Mathematics"
  - "X tests assigned" subtitle
  - Statistics: Not Started, In Progress, Completed counts
  - Chevron icon on the right
- Card is clickable

---

### Scenario 4: Student Navigates Into Course

**Steps:**
1. From Scenario 3, click on "Advanced Mathematics" course card
2. Observe the course detail view

**Expected Results:**
- URL or state updates to show course context
- "Back to Courses" button appears
- Course header displays: "📚 Advanced Mathematics - X tests in this course"
- Only tests from that course are shown
- Course field is NOT shown in individual test cards (redundant)
- All test functionality works normally

---

### Scenario 5: Student Uses List View

**Steps:**
1. From Assigned Tests page, click "List View" button
2. Observe the list view

**Expected Results:**
- View switches to flat list of all tests
- Each test card shows "Course: [Course Name]" field
- Course name is styled in blue for emphasis
- Tests are NOT grouped by course
- Filters and search still work

---

### Scenario 6: Student Switches Between Views

**Steps:**
1. Start in "By Course" view
2. Click "List View"
3. Click "By Course" again

**Expected Results:**
- Smooth transitions between views
- Active view button is highlighted (primary color)
- View preference is maintained during the session
- No data is lost when switching

---

### Scenario 7: Multiple Courses

**Setup:**
1. Create second teacher account with course name "Physics"
2. Create another class, assign both teachers
3. Both teachers assign tests to the class

**Steps:**
1. Login as student
2. Navigate to Assigned Tests

**Expected Results:**
- Two course cards displayed:
  - "General" (if any tests without course)
  - "Advanced Mathematics"
  - "Physics"
- Courses sorted: "General" first, then alphabetically
- Each course shows correct test count
- Can navigate into each course independently

---

### Scenario 8: Tests Without Course (Backward Compatibility)

**Setup:**
1. Create test before migration (no course_name)
2. Assign to student

**Steps:**
1. Login as student
2. Navigate to Assigned Tests

**Expected Results:**
- Test appears under "General" course
- All functionality works normally
- No errors or broken UI

---

### Scenario 9: Search Across Courses

**Steps:**
1. Have tests in multiple courses
2. In "By Course" view, search for specific test name
3. Switch to "List View" and search again

**Expected Results:**
- Search works in both views
- Filters by test title, course name, class, teacher, concepts
- Course cards update to show only matching courses
- List view shows only matching tests

---

### Scenario 10: Status Filters With Courses

**Steps:**
1. Have tests in different statuses across courses
2. Apply "Not Started" filter in "By Course" view
3. Click into a course
4. Apply "Completed" filter

**Expected Results:**
- Course cards update to show only courses with matching tests
- Statistics on cards update accordingly
- Filters persist when navigating into course
- Empty courses are hidden

---

### Scenario 11: Mobile Responsiveness

**Steps:**
1. Access Assigned Tests on mobile viewport (<768px)
2. Test course cards
3. Navigate into course
4. Switch views

**Expected Results:**
- Course cards stack vertically
- Statistics remain readable
- View toggle buttons stack below filters
- Back button is full width
- Touch targets are adequate (≥44px)

---

### Scenario 12: Teacher Without Course Name

**Setup:**
1. Create teacher without setting course name
2. Assign test to class

**Steps:**
1. Login as student
2. Navigate to Assigned Tests

**Expected Results:**
- Test appears under "General" course
- No errors
- UI encourages teachers to set course names (future enhancement)

---

## Edge Cases

### Empty States

**Test 1: No Assigned Tests**
- Should show empty state message
- No course cards displayed

**Test 2: All Tests Filtered Out**
- Empty state with suggestion to change filters

**Test 3: Course With No Tests (after filtering)**
- Course card should not appear

---

### Performance

**Test 1: Many Courses (>10)**
- Page should render smoothly
- Course cards should animate without lag
- Search should be instant

**Test 2: Many Tests (>50)**
- List view should handle large lists
- Grouping should be efficient
- No noticeable delay

---

### Data Integrity

**Test 1: Course Name Update**
- Teacher updates course name
- Existing assignments should retain original course name
- New assignments use new course name

**Test 2: Test Deletion**
- Delete test from course
- Course card updates statistics
- Empty course is removed

---

## Automated Test Checklist

### Backend API Tests
- [ ] PUT /api/auth/me accepts course_name field
- [ ] PUT /api/auth/me validates course_name is optional
- [ ] POST /api/tests/assign includes course_name from teacher
- [ ] POST /api/tests/approve includes course_name from test owner
- [ ] GET /api/assignments/my-assignments returns course_name

### Frontend Component Tests
- [ ] Settings page shows course field for teachers only
- [ ] AssignedTests component groups by course
- [ ] Course sorting works correctly
- [ ] View toggle switches views
- [ ] Course navigation works
- [ ] Search filters across courses

### Integration Tests
- [ ] End-to-end: Teacher sets course → assigns test → student sees in course
- [ ] Course name propagates through entire flow
- [ ] Backward compatibility with old data

---

## Known Limitations

1. **Single Course Per Teacher**: Teachers can only set one course name. Future enhancement: multiple courses.
2. **No Course Editing**: Once assigned, course name on assignment doesn't update if teacher changes their course name.
3. **No Course Colors**: All courses use the same gradient. Future enhancement: custom colors.
4. **No Course Analytics**: No per-course analytics yet. Future enhancement.

---

## Rollback Procedure

If issues are found:

1. **Frontend Only**: Revert frontend changes, backend remains compatible
2. **Backend Only**: Add course_name defaults in API responses
3. **Database**: Migration is additive (adds columns), safe to leave in place

No destructive changes made, rollback is low-risk.

---

## Success Criteria

✅ All scenarios pass
✅ No TypeScript errors
✅ No Python errors
✅ No security vulnerabilities (CodeQL)
✅ No broken functionality
✅ Mobile responsive
✅ Accessible (keyboard navigation, screen readers)
✅ Performance acceptable (page load <3s, interactions <100ms)

---

## Post-Deployment Monitoring

Monitor for:
- API errors related to course_name field
- Frontend JavaScript errors in AssignedTests component
- Performance degradation with many courses
- User feedback on course organization
- Database query performance

---

## Future Enhancements

1. **Multiple Courses**: Allow teachers to teach multiple courses
2. **Course Settings**: Custom colors, icons, descriptions
3. **Course Analytics**: Per-course performance metrics
4. **Course Calendar**: View assignments on course timeline
5. **Course Roster**: See students enrolled in each course
6. **Course Materials**: Attach resources to courses
7. **Course Permissions**: Fine-grained access control
8. **Course Templates**: Pre-configured course structures
9. **Course Archive**: Archive old courses
10. **Course Reports**: Downloadable course reports
