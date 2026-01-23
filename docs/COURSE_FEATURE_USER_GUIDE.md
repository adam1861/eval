# Course Organization Feature - User Guide

## Overview

The Course Organization feature allows students to organize their practice quizzes by subject or topic. Instead of having all quizzes in one long list, students can create courses (like "Mathematics", "Physics", "Computer Science") and keep related quizzes together.

## How It Works

### 1. Practice Page (Main View)

**Location**: `/student/practice`

This is the traditional practice page that shows **all** your practice quizzes, regardless of which course they're in.

**Key Features**:
- View all your practice quizzes in one place
- Create new practice quizzes
- Access the "Organize by Course" button to navigate to the Courses page

**When to use**: When you want to see all your quizzes at once, or create a quiz without assigning it to a specific course.

### 2. Courses Page (New!)

**Location**: `/student/practice/courses`

**How to get there**: 
- From the Practice page, click the **"Organize by Course"** button
- Or navigate directly to `/student/practice/courses`

**What you see**:
- A grid of all your created courses
- Each course card shows:
  - Course name
  - Creation date
  - Actions: Open, Edit, Delete
- "Create Course" button at the top

**Actions**:
- **Create Course**: Opens a modal to create a new course
  - Enter a course name (1-200 characters)
  - Click "Create Course"
  - Course appears in the list
- **Open Course**: Click to view quizzes within that course
- **Edit Course**: Rename the course
- **Delete Course**: Remove the course (quizzes are kept, just no longer in a course)

### 3. Course Detail Page (New!)

**Location**: `/student/practice/courses/:courseId`

**How to get there**: 
- From the Courses page, click "Open Course" on any course card

**What you see**:
- Hero section with course name
- "Create Practice Quiz" button - **quizzes created here stay in this course**
- List of all quizzes in this course only
- Search bar to filter quizzes
- Recent practice sessions for quizzes in this course

**Key Feature**: When you create a quiz from within a course, it automatically belongs to that course!

## User Flow Examples

### Example 1: Organizing Quizzes by Subject

**Scenario**: Sarah is a student taking multiple subjects and wants to keep her practice quizzes organized.

1. **Create Courses**:
   - Sarah goes to Practice page → clicks "Organize by Course"
   - Creates three courses: "Calculus", "Physics", and "Programming"

2. **Create Quizzes in Each Course**:
   - Clicks "Open Course" on "Calculus"
   - Clicks "Create Practice Quiz"
   - Uploads calculus textbook PDF
   - Generates quiz → quiz stays in "Calculus" course
   - Repeats for Physics and Programming

3. **Study Session**:
   - When studying calculus, Sarah opens "Calculus" course
   - Sees only her calculus quizzes
   - Starts practice on a specific quiz
   - After completing, can retry weak concepts

### Example 2: Mixing Organized and Unorganized Quizzes

**Scenario**: Mike has some old quizzes and wants to organize new ones.

1. **Old Quizzes**:
   - Mike's old quizzes (created before courses) appear on the main Practice page
   - They don't belong to any course

2. **New Organized Quizzes**:
   - Mike creates a "Data Structures" course
   - Creates new quizzes within that course
   - Those quizzes only show up in "Data Structures" course

3. **Access**:
   - Main Practice page: Shows ALL quizzes (old + new)
   - "Data Structures" course: Shows only quizzes created in that course
   - Old quizzes remain accessible on main Practice page

### Example 3: Renaming and Deleting Courses

**Scenario**: Emma made a typo in a course name and later decides to remove a course.

1. **Rename Course**:
   - Goes to Courses page
   - Clicks "Edit" button on "Mathmatics" course
   - Changes name to "Mathematics"
   - Saves → course name updated

2. **Delete Course**:
   - Later, Emma finishes her semester
   - Clicks "Delete" on "Mathematics" course
   - Confirms deletion
   - Course is removed from list
   - **Important**: Quizzes that were in that course remain accessible on the main Practice page

## UI Components

### Course Card
```
┌─────────────────────────────────────┐
│ 📚 Mathematics                      │
│ Created: Jan 10, 2026               │
│                                     │
│ [Open Course] [Edit] [Delete]      │
└─────────────────────────────────────┘
```

### Course Detail Hero
```
════════════════════════════════════════
    Mathematics
    Create and manage practice quizzes for Mathematics.
    
    [📤 Create Practice Quiz]
════════════════════════════════════════
```

### Create Course Modal
```
┌─────────────────────────────────────┐
│  Create New Course            [X]   │
├─────────────────────────────────────┤
│  Give your course a meaningful name │
│  to help organize your practice     │
│  quizzes.                           │
│                                     │
│  Course Name *                      │
│  ┌─────────────────────────────┐   │
│  │ e.g., Calculus I            │   │
│  └─────────────────────────────┘   │
│  0/200 characters                   │
│                                     │
│           [Cancel] [Create Course]  │
└─────────────────────────────────────┘
```

## Navigation Flow

```
Main Practice Page (/student/practice)
    │
    ├─ "Organize by Course" button
    │   ↓
    │  Courses Page (/student/practice/courses)
    │   │
    │   ├─ "Create Course" → Modal → New course created
    │   │
    │   └─ "Open Course" on course card
    │       ↓
    │      Course Detail Page (/student/practice/courses/:courseId)
    │       │
    │       ├─ "Create Practice Quiz" → Quiz wizard → New quiz in course
    │       │
    │       └─ "Start Practice" on quiz → Practice session
    │
    └─ "Create Practice Quiz" → Quiz wizard → Quiz NOT in any course (legacy behavior)
```

## Key Benefits

1. **Organization**: Keep related quizzes together by subject/topic
2. **Focus**: When studying a specific subject, see only relevant quizzes
3. **Backward Compatible**: Old quizzes still work, just not in a course
4. **Flexible**: Can create quizzes in courses OR outside courses
5. **Non-Destructive**: Deleting a course doesn't delete the quizzes

## Design Principles

- **Progressive Enhancement**: Main Practice page still works as before
- **Opt-In Organization**: Students choose whether to use courses
- **Clear Navigation**: "Organize by Course" button is prominent but optional
- **Polished UI**: Clean, modern design with smooth animations
- **Intuitive**: Course metaphor is familiar to all students

## Technical Details (for developers)

### Database Schema
- `EFAIX_courses` table: Stores course information
- `EFAIX_tests.course_id` column: Links quizzes to courses (nullable)

### API Endpoints
- `GET /api/courses` - List user's courses
- `POST /api/courses` - Create course
- `PUT /api/courses/:id` - Update course
- `DELETE /api/courses/:id` - Delete course
- `GET /api/courses/:id/quizzes` - List quizzes in course

### Frontend Components
- `Courses.tsx` - Courses list page
- `Practice.tsx` - Enhanced with courseId/courseName props
- `CoursesPage.tsx` - Student wrapper for courses list
- `CourseDetailPage.tsx` - Student wrapper for course detail

### State Management
- Course ID and name passed via React Router state
- API calls use the existing `api()` utility with caching
- Toast notifications for user feedback

## FAQ

**Q: What happens to my old quizzes?**
A: They remain accessible on the main Practice page. They just don't belong to any course.

**Q: Can I move a quiz from one course to another?**
A: Not currently. Quizzes stay in the course where they were created. You can create a new quiz in a different course if needed.

**Q: Can I create a quiz without assigning it to a course?**
A: Yes! Use the "Create Practice Quiz" button on the main Practice page (not within a specific course).

**Q: What happens if I delete a course?**
A: The course is removed, but all quizzes that were in that course remain accessible on the main Practice page.

**Q: Can I have the same quiz in multiple courses?**
A: No, each quiz belongs to at most one course.

**Q: Is there a limit to how many courses I can create?**
A: No hard limit, but we recommend creating courses that match your actual subjects/topics for best organization.

**Q: Can teachers use this feature?**
A: Currently, this is a student-only feature for organizing practice quizzes. Assigned tests are not part of this system.

## Future Enhancements (Potential)

- Move quizzes between courses
- Share courses with other students
- Course templates
- Analytics per course
- Archive old courses
- Course colors/icons for visual identification
