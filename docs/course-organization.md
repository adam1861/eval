# Course Organization Feature

## Overview
The Course Organization feature allows students to organize their practice quizzes by creating named courses for different subjects or topics. This makes it easier to manage multiple practice materials and keep them organized.

## Database Migration

Before using this feature, apply the database migration:

```sql
-- Run this in your Supabase SQL editor
\i backend/supabase/schema.sql
```

Or manually execute the contents of `backend/supabase/schema.sql`.

## Features

### 1. Course Management
- **Create Course**: Students can create courses with meaningful names (e.g., "Calculus I", "Data Structures")
- **Edit Course**: Rename existing courses
- **Delete Course**: Remove courses (quizzes are retained but course association is removed)
- **List Courses**: View all courses in a grid layout with visual cards

### 2. Quiz Organization
- **Course-Specific Quizzes**: When creating a quiz from within a course, it's automatically associated with that course
- **Filtered View**: Each course shows only the quizzes created within it
- **Backward Compatible**: Existing quizzes without a course continue to work in the main Practice Studio

### 3. Navigation
- **Main Practice Studio** (`/student/practice`): Traditional practice page with "Organize by Course" button
- **Courses View** (`/student/practice/courses`): Grid of all courses
- **Course Detail** (`/student/practice/courses/:courseId`): Shows quizzes for a specific course

## API Endpoints

### Course Endpoints

#### GET `/api/courses`
List all courses for the authenticated user.

**Response:**
```json
{
  "courses": [
    {
      "id": "course-uuid",
      "name": "Calculus I",
      "userId": "user-uuid",
      "createdAt": "2024-01-01T00:00:00Z",
      "updatedAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### POST `/api/courses`
Create a new course.

**Request:**
```json
{
  "name": "Physics 101"
}
```

**Response:**
```json
{
  "course": {
    "id": "course-uuid",
    "name": "Physics 101",
    "userId": "user-uuid",
    "createdAt": "2024-01-01T00:00:00Z"
  }
}
```

#### PUT `/api/courses/:courseId`
Update a course name.

**Request:**
```json
{
  "name": "Physics 101 - Updated"
}
```

#### DELETE `/api/courses/:courseId`
Delete a course. Quizzes associated with the course will have their `courseId` set to `null`.

#### GET `/api/courses/:courseId/quizzes`
List all quizzes in a course.

**Response:**
```json
{
  "tests": [
    {
      "id": "test-uuid",
      "title": "Quiz 1",
      "courseId": "course-uuid",
      "status": "ready",
      "questionLimit": 20,
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

### Updated Endpoint

#### POST `/api/tests`
Now accepts optional `courseId` parameter to associate a quiz with a course.

**Request:**
```json
{
  "title": "Practice Quiz",
  "questionLimit": 20,
  "model": "llama-3.3-70b",
  "kind": "practice",
  "courseId": "course-uuid",
  "files": [...]
}
```

## UI Components

### Courses Component (`src/components/student/Courses.tsx`)
- Displays courses in a responsive grid
- Gradient cards with course icon
- Create, edit, delete actions
- Empty state with helpful prompt

### Practice Component (`src/components/student/Practice.tsx`)
- Extended to accept `courseId` and `courseName` props
- Filters quizzes by course when `courseId` is provided
- Adds "Organize by Course" button when not in course context
- Associates new quizzes with course when creating from within a course

## User Flow

1. **Navigate to Practice Studio** → Click "Organize by Course"
2. **Create First Course** → Enter course name (e.g., "Data Structures")
3. **Open Course** → Click "Open Course" to view course detail
4. **Create Quiz in Course** → Click "Create Practice Quiz" → Quiz is associated with course
5. **View Course Quizzes** → See only quizzes created for this course
6. **Manage Courses** → Edit names or delete courses as needed

## Database Schema

### `EFAIX_courses` Table
```sql
CREATE TABLE EFAIX_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  user_id uuid NOT NULL REFERENCES EFAIX_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT name_max_length CHECK (length(name) <= 200)
);
```

### `EFAIX_tests` Table (Updated)
Added column:
```sql
ALTER TABLE EFAIX_tests 
ADD COLUMN course_id uuid REFERENCES EFAIX_courses(id) ON DELETE SET NULL;
```

## Design Decisions

1. **Optional Association**: Courses are optional - quizzes can exist without a course
2. **Cascade Behavior**: Deleting a course sets `course_id` to `NULL` on quizzes (preserves quiz data)
3. **User Ownership**: Courses are user-specific (each student manages their own courses)
4. **Name Constraints**: Course names limited to 200 characters, must be non-empty
5. **Backward Compatibility**: Existing practice functionality unchanged when not using courses

## Testing Checklist

- [ ] Create a course
- [ ] Create a quiz within a course
- [ ] Verify quiz appears in course detail view
- [ ] Verify quiz does NOT appear in other courses
- [ ] Edit course name
- [ ] Delete a course (verify quizzes remain but lose course association)
- [ ] Navigate between Practice Studio and Courses view
- [ ] Test with no courses (empty state)
- [ ] Test with multiple courses and quizzes
