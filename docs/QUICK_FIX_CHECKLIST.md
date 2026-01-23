# Quick Fix Checklist for "Failed to fetch" Error on Courses Page

## ⚡ TL;DR

The courses feature is **fully implemented** in the code but needs a **database configuration step** to work in production.

**Solution**: Run the RLS script on your Supabase database, then restart the backend.

---

## Step-by-Step Fix (5 minutes)

### Step 1: Open Supabase SQL Editor
1. Go to your Supabase project dashboard
2. Click **SQL Editor** in the left sidebar
3. Click **New query**

### Step 2: Run the RLS Script
1. Open `backend/supabase/RLS.sql` from this repository
2. Copy **the entire file contents**
3. Paste into the Supabase SQL Editor
4. Click **Run**
5. Wait for "Success. No rows returned" message

### Step 3: Restart Backend Service
1. Go to your Render.com dashboard
2. Open the **EFAIX-backend** service
3. Click **Manual Deploy** → **Clear build cache & deploy**
4. Wait for deployment to complete (2-3 minutes)

### Step 4: Test the Fix
1. Open https://EFAIX.academy (or your domain)
2. Log in as a student
3. Go to **Practice** page
4. Click **"Organize by Course"** button
5. You should see the Courses page **without errors**
6. Click **"Create Course"** to create your first course

---

## Why This Happens

The course organization feature requires a database table called `EFAIX_courses`. This table has been created in your database via the migration script, but it's missing **Row Level Security (RLS)** configuration.

Without RLS enabled, the Supabase API blocks access to the table, causing the "Failed to fetch" error.

Running `backend/supabase/RLS.sql` enables RLS on all EFAIX tables (including `EFAIX_courses`), which allows the backend to access the table properly.

---

## Verification

After following the steps above, verify everything is working:

### ✅ Check 1: Courses Page Loads
- Navigate to `/student/practice/courses`
- Page should load without "Failed to fetch" error
- You should see empty state or list of courses

### ✅ Check 2: Can Create Course
- Click "Create Course" button
- Enter a course name (e.g., "Mathematics")
- Click "Create Course"
- Course should appear in the list

### ✅ Check 3: Can Access Course Detail
- Click "Open Course" on a course
- You should see the course detail page
- "Create Practice Quiz" button should be available

### ✅ Check 4: Backend Logs Show No Errors
- Check Render.com logs for your backend service
- Should see no "403 Forbidden" or "401 Unauthorized" errors related to `EFAIX_courses`

---

## Still Having Issues?

If the error persists after following these steps:

### Common Issue #1: Script Didn't Run Completely
**Symptoms**: Still seeing "Failed to fetch" error

**Solution**:
1. Check Supabase SQL Editor for any error messages
2. Ensure the entire `RLS.sql` file was pasted (it's a large file ~4000+ lines)
3. Try running the script again
4. Force restart the backend service

### Common Issue #2: Wrong Supabase Key
**Symptoms**: Backend logs show "401 Unauthorized"

**Solution**:
1. Check Render.com environment variables for **EFAIX-backend**
2. Verify `SUPABASE_SERVICE_ROLE_KEY` is set
3. Ensure it's the **service role key**, not the publishable key (they look similar!)
4. Service role key starts with `eyJ` and is very long
5. If you're not sure, regenerate it in Supabase → Settings → API → Service role key

### Common Issue #3: Backend Not Restarted
**Symptoms**: Courses page still shows error after running RLS script

**Solution**:
1. Go to Render.com → EFAIX-backend service
2. Click **Manual Deploy** → **Clear build cache & deploy**
3. Wait for deployment to complete
4. Try accessing the courses page again

### Common Issue #4: Old Browser Cache
**Symptoms**: Some pages work, some still show errors

**Solution**:
1. Clear browser cache completely
2. Or open in incognito/private browsing window
3. Force refresh the page (Ctrl+Shift+R or Cmd+Shift+R)

---

## Need More Help?

- **Detailed Guide**: See `COURSE_FEATURE_DEPLOYMENT_GUIDE.md` in the repository root
- **Supabase Setup**: See `backend/supabase/README.md` for database setup instructions
- **Backend Logs**: Check Render.com dashboard → EFAIX-backend → Logs for specific errors

---

## What Happens After the Fix?

Once RLS is configured and the backend is restarted:

1. **Courses Page Works**: Students can see the courses page without errors
2. **Can Create Courses**: Students can create and name their own courses
3. **Organize Quizzes**: New quizzes created within a course stay in that course
4. **Edit/Delete Courses**: Students can rename or delete courses
5. **Legacy Quizzes**: Old quizzes (created before courses) remain accessible on the main Practice page

The feature is **fully implemented** - you just needed to enable the database security configuration!
