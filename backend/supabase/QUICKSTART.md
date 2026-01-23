# EFAIX Database Quick Start Guide

This guide shows you how to set up the EFAIX database in Supabase using only 2 SQL files.

## Prerequisites

- A Supabase project created at [supabase.com](https://supabase.com)
- Access to the Supabase SQL Editor

## Step-by-Step Setup

### Step 1: Open SQL Editor

1. Go to your Supabase project dashboard
2. Click on **SQL Editor** in the left sidebar
3. Click **New query**

### Step 2: Run schema.sql

1. Open the file `schema.sql` from this directory
2. Copy **all** of its contents (Ctrl+A, Ctrl+C)
3. Paste into the SQL Editor
4. Ensure the **Role** is set to `postgres` (should be default)
5. Click **Run** (or press Ctrl+Enter)

**What to expect:**
- Script will create 25 tables
- Script will create 11 enum types
- Script will create 5 helper functions
- Script will create storage bucket and policies
- Script will display notices about any skipped operations (normal)
- Should complete in 5-10 seconds

**Success indicators:**
- Green checkmark appears
- No red error messages (warnings/notices are OK)
- Message shows "Success. No rows returned"

### Step 3: Run RLS.sql

1. Click **New query** to create another query tab
2. Open the file `RLS.sql` from this directory
3. Copy **all** of its contents
4. Paste into the SQL Editor
5. Ensure the **Role** is set to `postgres`
6. Click **Run**

**What to expect:**
- Script will enable RLS on all tables
- Script will create security policies
- Script will revoke public access
- Should complete in 2-3 seconds

**Success indicators:**
- Green checkmark appears
- No red error messages (warnings/notices are OK)
- Message shows "Success. No rows returned"

### Step 4: Verify Setup

Run this verification query in SQL Editor:

```sql
-- Check tables were created
SELECT COUNT(*) as table_count 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name LIKE 'EFAIX_%';
```

**Expected result:** Should return `25` tables

Run this to verify RLS:

```sql
-- Check RLS is enabled
SELECT COUNT(*) as rls_enabled_count
FROM pg_tables 
WHERE schemaname = 'public' 
  AND tablename LIKE 'EFAIX_%'
  AND rowsecurity = true;
```

**Expected result:** Should return `25` (all tables have RLS enabled)

### Step 5: Configure Environment Variables

In your backend `.env` file, set:

```env
SUPABASE_URL=your_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Find these values in: **Supabase Dashboard → Settings → API**

### Step 6: Create Storage Bucket (Optional)

If you plan to upload course materials:

1. Go to **Storage** in Supabase dashboard
2. Click **New bucket**
3. Name: `EFAIX-artifacts`
4. Set to **Private**
5. Click **Create bucket**

The `support-screenshots` bucket is automatically created by schema.sql.

## Done!

Your database is now ready. Start the backend server and it will connect automatically.

## Troubleshooting

### "Insufficient privilege" notices

**Symptom:** You see notices like "Skipping storage policy creation - insufficient privileges"

**Cause:** The postgres role may not have permission to create storage policies

**Impact:** None - core functionality works fine, storage policies can be created later

**Solution:** 
- Ignore these notices - they're informational only
- Storage policies can be created manually in Supabase Dashboard → Storage → Policies

### "Relation already exists" messages

**Symptom:** You see "relation already exists" when running schema.sql

**Cause:** You've run the script before

**Impact:** None - scripts are idempotent

**Solution:** Continue - this is normal and safe

### Backend can't connect

**Symptom:** Backend shows "could not connect to database"

**Cause:** Wrong environment variables

**Solution:**
1. Check `SUPABASE_URL` is correct (from Settings → API)
2. Check `SUPABASE_SERVICE_ROLE_KEY` is the **service role** key (not anon key)
3. Restart backend after changing `.env`

### Tables created but no data

**Symptom:** Tables exist but config table is empty

**Cause:** Script didn't complete

**Solution:** Re-run schema.sql - it will insert missing default data

## Need Help?

- Check the main [README.md](README.md) for detailed information
- Review backend logs for specific error messages
- Ensure you're using postgres role (not service_role or anon)

## Re-running Scripts

Both scripts are **idempotent** - you can safely run them multiple times:

- ✅ Safe to re-run after updates
- ✅ Won't duplicate data
- ✅ Won't break existing tables
- ✅ Will add missing tables/policies
- ✅ Will remove obsolete tables/policies

To update your database after pulling new code:
1. Re-run `schema.sql`
2. Re-run `RLS.sql`
3. Done!
