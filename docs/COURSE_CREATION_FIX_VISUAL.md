# Course Creation Fix - Visual Explanation

## Before the Fix ❌

```
┌─────────────────────────────────────────────────────────┐
│                      Frontend (Student)                  │
│                                                          │
│  Practice Page: /student/practice/courses               │
│                                                          │
│  [Create Course Button] ──> Click                       │
│                                                          │
│  ┌──────────────────────────────────┐                   │
│  │ Create New Course Modal          │                   │
│  │ ┌──────────────────────────────┐ │                   │
│  │ │ Course Name: [math         ] │ │                   │
│  │ └──────────────────────────────┘ │                   │
│  │ [Create Course Button] ──> Click│                   │
│  └──────────────────────────────────┘                   │
│                                                          │
│                     ↓                                    │
│         POST /api/courses {name: "math"}                │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                    Backend API Server                    │
│                                                          │
│  FastAPI Endpoint: POST /api/courses                    │
│  - Validates request                                     │
│  - Extracts user_id from session                        │
│  - Calls STORE.create_course(user_id, name)             │
│                                                          │
│                     ↓                                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                  Supabase Database                       │
│                                                          │
│  ┌───────────────────────────────────────────────────┐  │
│  │ Table: EFAIX_courses                             │  │
│  │ ┌───────────────────────────────────────────────┐ │  │
│  │ │ ❌ Row Level Security: DISABLED               │ │  │
│  │ └───────────────────────────────────────────────┘ │  │
│  │                                                   │  │
│  │ Result: PERMISSION DENIED                         │  │
│  │ Error: Row Level Security not configured         │  │
│  └───────────────────────────────────────────────────┘  │
│                                                          │
│                     ↓                                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                      Frontend                            │
│                                                          │
│  ┌──────────────────────────────────┐                   │
│  │  ❌ Failed to fetch              │                   │
│  └──────────────────────────────────┘                   │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## After the Fix ✅

```
┌─────────────────────────────────────────────────────────┐
│                      Frontend (Student)                  │
│                                                          │
│  Practice Page: /student/practice/courses               │
│                                                          │
│  [Create Course Button] ──> Click                       │
│                                                          │
│  ┌──────────────────────────────────┐                   │
│  │ Create New Course Modal          │                   │
│  │ ┌──────────────────────────────┐ │                   │
│  │ │ Course Name: [math         ] │ │                   │
│  │ └──────────────────────────────┘ │                   │
│  │ [Create Course Button] ──> Click│                   │
│  └──────────────────────────────────┘                   │
│                                                          │
│                     ↓                                    │
│         POST /api/courses {name: "math"}                │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                    Backend API Server                    │
│                                                          │
│  FastAPI Endpoint: POST /api/courses                    │
│  - Validates request                                     │
│  - Extracts user_id from session                        │
│  - Calls STORE.create_course(user_id, name)             │
│  - Uses SERVICE_ROLE key (bypasses RLS)                 │
│                                                          │
│                     ↓                                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                  Supabase Database                       │
│                                                          │
│  ┌───────────────────────────────────────────────────┐  │
│  │ Table: EFAIX_courses                             │  │
│  │ ┌───────────────────────────────────────────────┐ │  │
│  │ │ ✅ Row Level Security: ENABLED                │ │  │
│  │ │ - Direct client access: BLOCKED               │ │  │
│  │ │ - Service role access: ALLOWED                │ │  │
│  │ └───────────────────────────────────────────────┘ │  │
│  │                                                   │  │
│  │ INSERT INTO EFAIX_courses                        │  │
│  │   (id, name, user_id, created_at, updated_at)     │  │
│  │ VALUES                                            │  │
│  │   (uuid, 'math', 'user-123', now(), now())        │  │
│  │                                                   │  │
│  │ Result: SUCCESS ✅                                │  │
│  │ Returns: {id, name, userId, createdAt}            │  │
│  └───────────────────────────────────────────────────┘  │
│                                                          │
│                     ↓                                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                    Backend API Server                    │
│                                                          │
│  Returns: {course: {id, name, userId, createdAt}}       │
│                                                          │
│                     ↓                                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                      Frontend                            │
│                                                          │
│  ✅ Course created successfully                         │
│                                                          │
│  ┌───────────────────────────────────────────────────┐  │
│  │ Course List:                                      │  │
│  │ ┌─────────────────────────────────────────────┐   │  │
│  │ │ 📚 math                                     │   │  │
│  │ │    Created: Jan 8, 2026                     │   │  │
│  │ │    [Open Course] [Edit] [Delete]            │   │  │
│  │ └─────────────────────────────────────────────┘   │  │
│  └───────────────────────────────────────────────────┘  │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## The Fix: RLS Configuration

### What Changed in `backend/supabase/RLS.sql`

```sql
-- Added 'EFAIX_courses' to the protected tables list
do $$
declare
  t text;
begin
  foreach t in array array[
    'EFAIX_config',
    'EFAIX_users',
    'EFAIX_user_focus_topics',
    'EFAIX_sessions',
    'EFAIX_classes',
    'EFAIX_class_teachers',
    'EFAIX_class_students',
    'EFAIX_tests',
    'EFAIX_courses',  ← NEW! This enables RLS on the courses table
    'EFAIX_assignments',
    -- ... more tables ...
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('revoke all on table public.%I from anon;', t);
    execute format('revoke all on table public.%I from authenticated;', t);
  end loop;
end $$;
```

### What This Does

1. **Enables Row Level Security** on `EFAIX_courses` table
2. **Revokes direct access** from anonymous and authenticated users
3. **Allows backend service** to access via service_role key (bypasses RLS)
4. **Ensures security** by forcing all operations through the backend API

### Security Model

```
┌──────────────────────────────────────────────────────────────┐
│                    Access Control Model                       │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  Frontend (Student/Teacher/Admin)                            │
│         │                                                     │
│         │ Uses: authenticated key (limited permissions)      │
│         │                                                     │
│         ↓                                                     │
│  Backend API                                                  │
│         │                                                     │
│         │ Uses: service_role key (bypasses RLS)              │
│         │ Validates: user permissions, data ownership        │
│         │                                                     │
│         ↓                                                     │
│  Supabase Database                                            │
│         │                                                     │
│         │ RLS Enabled: ✅                                     │
│         │ Direct Client Access: ❌ BLOCKED                    │
│         │ Service Role Access: ✅ ALLOWED                     │
│         │                                                     │
│         ↓                                                     │
│  EFAIX_courses table                                         │
│  - id (UUID, primary key)                                     │
│  - name (TEXT, not null, max 200 chars)                      │
│  - user_id (UUID, foreign key to EFAIX_users)               │
│  - created_at (TIMESTAMPTZ)                                   │
│  - updated_at (TIMESTAMPTZ)                                   │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

## Key Concepts

### Row Level Security (RLS)
- PostgreSQL feature that restricts table access based on policies
- EFAIX uses RLS to block direct client access to sensitive tables
- Backend service uses service_role key to bypass RLS for validated operations

### Why This Fix Works
1. The backend already had the correct code to access the courses table
2. The backend already used the service_role key
3. The only missing piece was enabling RLS on the table
4. Once RLS is enabled, the backend's service_role key allows it to work

### Why It Failed Before
- Supabase requires RLS to be explicitly enabled on tables
- Without RLS enabled, the Postgres client gets confused about permissions
- This caused the "Failed to fetch" error even though the backend had correct credentials

## Summary

The fix is simple: **Add one line to the RLS configuration**

```sql
'EFAIX_courses',  ← This line enables proper security for the courses table
```

This ensures:
- ✅ Students can create courses through the UI
- ✅ All operations go through the backend API
- ✅ User data is properly isolated
- ✅ Security model is consistent across all tables
