# Course Feature Deployment Guide

## Overview

The Course Organization feature allows students to create courses and organize their practice quizzes by subject. This feature has been fully implemented in the codebase, but requires database migration steps to work properly in production.

## Problem: "Failed to fetch" Error

If you see a "Failed to fetch" error when trying to access `/student/practice/courses` or when trying to create a course, it means the database migration has not been applied to your Supabase instance.

### Error Symptoms
- "Failed to fetch" message when loading the courses page
- CORS errors in browser console (even though CORS is properly configured)
- Backend logs showing Supabase REST API errors

### Root Cause
The `Eval_courses` table exists in the database schema, but Row Level Security (RLS) has not been properly configured. Without RLS enabled, the Supabase client cannot access the table properly, resulting in failed API calls.

## Deployment Steps

### Step 1: Apply Database Migrations

You need to run two SQL scripts on your production Supabase database:

#### A. Create the Courses Table (if not already done)

1. Open your Supabase project dashboard
2. Go to **SQL Editor**
3. Create a new query
4. Copy the contents of `backend/supabase/schema.sql`
5. Paste and click **Run**
6. Verify success: You should see "Success. No rows returned"

This script creates:
- `Eval_courses` table with proper schema
- `course_id` column in `Eval_tests` table
- Necessary indexes for performance
- Trigger for automatic timestamp updates

#### B. Configure Row Level Security

1. Stay in the **SQL Editor**
2. Create a new query
3. Copy the **entire contents** of `backend/supabase/RLS.sql`
4. Paste and click **Run**
5. Verify success: You should see "Success. No rows returned"

This script:
- Enables RLS on all Eval tables (including `Eval_courses`)
- Revokes public access from anonymous and authenticated roles
- Ensures only the backend service can access the tables

**IMPORTANT**: The RLS script must be run in its entirety. It configures security for all Eval tables, not just courses.

### Step 2: Verify Database Configuration

After running both scripts, verify the setup:

```sql
-- Check if Eval_courses table exists
SELECT EXISTS (
  SELECT FROM information_schema.tables 
  WHERE table_schema = 'public' 
  AND table_name = 'Eval_courses'
);
-- Should return: true

-- Check if RLS is enabled
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE tablename = 'Eval_courses' AND schemaname = 'public';
-- Should return: Eval_courses | true

-- Check if course_id column exists in Eval_tests
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'Eval_tests' 
AND column_name = 'course_id';
-- Should return: course_id | uuid
```

### Step 3: Restart Backend Service

After applying the database migrations:

1. If using Render.com:
   - Go to your `Eval-backend` service dashboard
   - Click **Manual Deploy** → **Clear build cache & deploy**
   - Wait for deployment to complete

2. If using another platform:
   - Restart your backend service
   - Check logs for any errors during startup

### Step 4: Verify Frontend Environment

Ensure your frontend is properly configured:

1. Check environment variables (Render.com → `Eval-frontend` → Environment):
   ```
   VITE_API_BASE_URL = https://Eval-backend.onrender.com
   VITE_SUPABASE_URL = your_supabase_url
   VITE_SUPABASE_PUBLISHABLE_KEY = your_publishable_key
   ```

2. If you changed environment variables, redeploy:
   - Click **Manual Deploy** → **Deploy latest commit**

### Step 5: Test the Feature

1. **Open the Application**
   - Navigate to https://Eval.academy (or your domain)
   - Log in as a student user

2. **Test Course Management**
   - Go to Practice page
   - Click **"Organize by Course"** button
   - You should see the Courses page without errors

3. **Create a Course**
   - Click **"Create Course"** button
   - Enter course name (e.g., "Mathematics")
   - Click **"Create Course"**
   - Course should be created successfully

4. **Create Quiz in Course**
   - Click **"Open Course"** on your new course
   - Click **"Create Practice Quiz"**
   - Upload a file and generate a quiz
   - The quiz should be associated with the course

5. **Verify Course List**
   - Go back to Courses page
   - Click on the course you created
   - You should see the quiz you just created

## Troubleshooting

### Issue: Still Getting "Failed to fetch"

**Possible Causes:**
1. RLS script wasn't applied or failed partway through
2. Backend service hasn't restarted to pick up changes
3. Supabase credentials are incorrect

**Solutions:**
- Re-run the RLS script in its entirety
- Force restart the backend service
- Check backend logs for specific error messages
- Verify `SUPABASE_SERVICE_ROLE_KEY` is set correctly (not the publishable key!)

### Issue: CORS Errors Persist

**Possible Causes:**
1. Frontend and backend are not talking to each other
2. Backend CORS configuration doesn't match frontend origin

**Solutions:**
- Verify `VITE_API_BASE_URL` in frontend environment
- Check backend logs show requests coming in
- Verify `Eval_CORS_ORIGINS` includes your frontend domain
- Check that both services are running (not in "sleeping" state on free tier)

### Issue: "Course not found" or Empty Course List

**Possible Causes:**
1. User ID mismatch between course and logged-in user
2. RLS policies blocking access

**Solutions:**
- Check browser console for any error messages
- Verify you're logged in as the same user who created the course
- Re-run RLS script to ensure policies are correct

### Issue: Quizzes Not Showing in Course

**Possible Causes:**
1. Quiz was created before course feature was deployed
2. Quiz `course_id` is NULL or doesn't match

**Solutions:**
- Create a new quiz from within the course detail page
- Old quizzes (before course feature) won't appear in any course
- You can verify by checking the `Eval_tests` table in Supabase

## Backend Configuration

The backend automatically detects if Supabase backend is available and uses the course methods. No code changes needed.

### Required Environment Variables

Ensure these are set in your backend service:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
SUPABASE_PUBLISHABLE_KEY=your_publishable_key_here

# CORS configuration
Eval_CORS_ORIGINS=https://Eval-frontend.onrender.com,https://Eval.academy,https://www.Eval.academy

# Cookie configuration for production
Eval_COOKIE_SECURE=true
Eval_COOKIE_SAMESITE=none
```

**CRITICAL**: Do NOT use the Supabase publishable key for `SUPABASE_SERVICE_ROLE_KEY`. The service role key is different and has elevated permissions.

## Feature Documentation

### User Experience

1. **Practice Page** (`/student/practice`):
   - Shows all quizzes (regardless of course)
   - Has "Organize by Course" button → navigates to Courses page

2. **Courses Page** (`/student/practice/courses`):
   - Lists all courses created by the student
   - "Create Course" button → modal to create new course
   - Click course card → navigates to Course Detail page

3. **Course Detail Page** (`/student/practice/courses/:courseId`):
   - Shows hero with course name
   - Lists only quizzes in this course
   - "Create Practice Quiz" button creates quiz in this course
   - Quizzes stay in the course where they were created

### API Endpoints

- `GET /api/courses` - List all courses for user
- `POST /api/courses` - Create new course
- `PUT /api/courses/{course_id}` - Update course name
- `DELETE /api/courses/{course_id}` - Delete course (quizzes remain but course_id becomes null)
- `GET /api/courses/{course_id}/quizzes` - List quizzes in a course

### Database Schema

```sql
-- Courses table
CREATE TABLE Eval_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 200),
  user_id UUID NOT NULL REFERENCES Eval_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Course reference in tests table
ALTER TABLE Eval_tests 
  ADD COLUMN course_id UUID REFERENCES Eval_courses(id) ON DELETE SET NULL;
```

## Rollback Plan

If you need to rollback the course feature:

1. **Database**: Courses table is non-destructive. Removing it won't affect existing quizzes:
   ```sql
   -- Optional: Remove course_id from tests (sets to NULL, doesn't delete tests)
   ALTER TABLE Eval_tests DROP COLUMN IF EXISTS course_id;
   
   -- Optional: Remove courses table
   DROP TABLE IF EXISTS Eval_courses CASCADE;
   ```

2. **Code**: The frontend gracefully handles the absence of courses. If the backend doesn't have course support, the "Organize by Course" button simply shows all quizzes.

## Support

If you continue to experience issues after following this guide:

1. Check the backend logs in your Render dashboard
2. Open browser DevTools → Console tab for frontend errors
3. Check browser DevTools → Network tab for failed API calls
4. Share the specific error messages with the development team

## Summary

The course feature is fully implemented in code but requires database migration. The key steps are:

1. ✅ Run `schema.sql` to create tables
2. ✅ Run `RLS.sql` to configure security
3. ✅ Restart backend service
4. ✅ Test by creating a course

Once these steps are complete, the feature will work seamlessly in production.
