# Database Optimization Analysis

This document provides a detailed analysis of the EFAIX Supabase database schema with recommendations for optimizing storage, performance, and resource consumption. The goal is to reduce database resource usage while maintaining data integrity and query efficiency.

## Implementation status (current repo)

The main items in this document are implemented in:

- `backend/supabase/schema.sql` (native `uuid` IDs, Postgres `ENUM`s, normalized quiz session columns, additional indexes, data retention utilities)
- `backend/server/supabase_store.py` (adapter updated to read/write the new schema while keeping the legacy in-memory store shape)

**For new deployments**: Simply run `schema.sql` and `RLS.sql` in order.

**For existing deployments with legacy schema**: The schema now includes automatic migration logic and cleanup. Re-running `schema.sql` will update your tables while preserving data.

**Optional utilities** (included in `schema.sql`):
- Data retention function: `EFAIX_purge_old_data()` - manages database growth by purging old audit logs and quiz responses
- Legacy table cleanup: Automatically drops obsolete tables including `login_attempts`

If you already have an existing Supabase project with the old schema (text IDs / `state_json`), simply re-run `schema.sql` - it includes idempotent CREATE statements and will update your schema safely.

## Executive Summary

After analyzing the existing schema in `backend/supabase/schema.sql` and the data access patterns in `backend/server/supabase_store.py`, the following key optimizations are recommended:

1. **Replace JSONB columns with explicit columns** - Normalize `state_json` in `EFAIX_quiz_sessions`
2. **Use appropriate data types** - Use `smallint`/`integer` instead of `text` for enumerated values, proper UUID/SERIAL types
3. **Add missing indexes** - Optimize query patterns with targeted indexes
4. **Remove redundant/denormalized data** - Store foreign key references instead of duplicated text fields
5. **Implement data partitioning** - For high-growth tables like `EFAIX_audit` and `EFAIX_quiz_responses`

---

## Current Schema Analysis

### Table Overview

Based on the Supabase screenshot and schema analysis, the following tables exist:

| Table Name | Description | Primary Key Type | Estimated Growth |
|------------|-------------|------------------|------------------|
| `EFAIX_users` | User accounts | text (Supabase Auth UID or legacy ID) | Low |
| `EFAIX_user_focus_topics` | User learning preferences | text (composite string) | Low |
| `EFAIX_sessions` | Authentication sessions | text (token) | Medium |
| `EFAIX_classes` | Class definitions | text (ID string) | Low |
| `EFAIX_class_teachers` | Class-teacher relationships | text (composite string) | Low |
| `EFAIX_class_students` | Class-student relationships | text (composite string) | Low |
| `EFAIX_tests` | Generated tests/quizzes | text (ID string) | Medium |
| `EFAIX_assignments` | Test assignments to students | text (ID string) | Medium |
| `EFAIX_quiz_sessions` | Quiz session state | text (ID string) | High |
| `EFAIX_quiz_responses` | Individual question responses | text (ID string) | Very High |
| `EFAIX_audit` | Audit log entries | text (ID string) | Very High |
| `EFAIX_test_requests` | Student test requests | text (ID string) | Low |
| `EFAIX_config` | System configuration | integer | Static (1 row) |
| `EFAIX_generation_jobs` | Quiz generation queue | text (ID string) | Medium |
| `EFAIX_generation_job_files` | Files for generation jobs | text (composite string) | Medium |

**Note:** In production, `EFAIX_users.id` is typically the Supabase Auth `uid` (a UUID string). However, some legacy/dev rows may use non-UUID IDs (e.g. `usr_...`). Any UUID migration must account for this, or the cast will fail.

---

## Optimization Recommendations

### 1. Replace JSONB Column in `EFAIX_quiz_sessions`

**Current State:**
```sql
create table if not exists public.EFAIX_quiz_sessions (
  ...
  state_json jsonb  -- Stores entire session state as JSON
);
```

**Problem:**
- JSONB columns consume more storage than equivalent columnar data
- Queries against JSON fields are slower and cannot leverage standard indexes
- The schema loses type safety and data validation
- Updates to partial JSON require read-modify-write cycles

**Recommendation:**
Normalize `state_json` into explicit columns. Based on the code analysis in `supabase_store.py`, the JSON typically contains:

```sql
-- Proposed new columns for EFAIX_quiz_sessions
ALTER TABLE public.EFAIX_quiz_sessions
ADD COLUMN limit_count integer NOT NULL DEFAULT 10,
ADD COLUMN answered_count integer NOT NULL DEFAULT 0,
ADD COLUMN expires_at timestamptz,
ADD COLUMN current_question_position text;

-- Remove state_json after migration
-- ALTER TABLE public.EFAIX_quiz_sessions DROP COLUMN state_json;
```

**Benefits:**
- ~30-50% storage reduction for quiz sessions
- Faster queries using indexed columns
- Type safety at the database level
- Atomic updates without read-modify-write

**Migration Strategy:**
1. Add new columns with defaults
2. Migrate data from `state_json` to new columns
3. Update application code to use new columns
4. Remove `state_json` column

---

### 2. Use Integer/Enum Types Instead of Text for Categorical Fields

**Current State:**
Several columns use `text` for fields with limited possible values:

```sql
-- EFAIX_users
role text NOT NULL CHECK (role IN ('admin','teacher','student'))

-- EFAIX_tests  
kind text NOT NULL  -- 'practice', 'exam', etc.
status text NOT NULL  -- 'processing', 'ready', 'failed', etc.

-- EFAIX_generation_jobs
status text NOT NULL CHECK (status IN ('queued','running','done','failed'))
```

**Recommendation:**
Create PostgreSQL ENUM types or use smallint with application-level mapping:

```sql
-- Option A: Native ENUM types (preferred for readability)
CREATE TYPE user_role AS ENUM ('admin', 'teacher', 'student');
CREATE TYPE test_kind AS ENUM ('practice', 'exam', 'assignment');
CREATE TYPE test_status AS ENUM ('processing', 'ready', 'failed', 'cancelled');
CREATE TYPE job_status AS ENUM ('queued', 'running', 'done', 'failed');

-- Alter tables to use ENUMs
ALTER TABLE public.EFAIX_users 
ALTER COLUMN role TYPE user_role USING role::user_role;

-- Option B: Use smallint with application mapping (more flexible)
-- 0 = student, 1 = teacher, 2 = admin
ALTER TABLE public.EFAIX_users 
ADD COLUMN role_id smallint DEFAULT 0,
ADD CONSTRAINT valid_role_id CHECK (role_id BETWEEN 0 AND 2);
```

**Benefits:**
- Text column: 1-8 bytes per value + 1-byte length prefix
- Enum/smallint: 2-4 bytes per value
- Faster comparisons (integer vs string comparison)
- Index efficiency improvement

**Estimated Savings:**
For a table with 10,000 quiz sessions:
- Current: ~150KB for status/kind columns
- Optimized: ~40KB for status/kind columns
- **~73% reduction in these columns**

---

### 3. Use Proper UUID Type Instead of Text

**Current State:**
IDs are stored as `text`. Many production IDs are UUID strings (Supabase Auth `uid`), but some legacy/dev IDs are not valid UUIDs (e.g. `usr_...`). This means a direct `id::uuid` cast will fail unless you first eliminate or migrate non-UUID rows.

```sql
id text primary key,  -- Stores UUID as text
user_id text not null references public.EFAIX_users(id),
```

**Recommendation:**
Use PostgreSQL's native `uuid` type:

```sql
-- For new tables
CREATE TABLE example (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES EFAIX_users(id)
);

-- For existing tables (requires migration)
-- ⚠️ Only safe if every existing id is a valid UUID string.
ALTER TABLE public.EFAIX_users
ALTER COLUMN id TYPE uuid USING id::uuid;
```

**Benefits:**
- Text UUID: 36 bytes (including hyphens)
- Native UUID: 16 bytes
- **55% storage reduction for UUID columns**
- Faster comparisons and index lookups
- Built-in UUID generation functions

**Practical note for EFAIX:** today the system uses a mix of Supabase Auth UIDs (UUID strings) and legacy/dev IDs. If you want native UUIDs, the safest approach is a staged migration (add parallel uuid columns, backfill only for UUID-shaped rows, migrate foreign keys gradually). Otherwise, keeping `text` IDs is a reasonable trade-off for simplicity.

---

### 4. Remove Denormalized/Redundant Data

**Current State:**
Several tables store redundant data that duplicates information from related tables:

```sql
-- EFAIX_tests stores owner_name (redundant with EFAIX_users.full_name)
owner_id text NOT NULL REFERENCES EFAIX_users(id),
owner_name text NOT NULL,

-- EFAIX_assignments stores denormalized names
class_id text NOT NULL REFERENCES EFAIX_classes(id),
class_name text NOT NULL,  -- Redundant with EFAIX_classes.name
student_id text NOT NULL REFERENCES EFAIX_users(id),
student_name text NOT NULL,  -- Redundant with EFAIX_users.full_name

-- EFAIX_test_requests
student_id text NOT NULL REFERENCES EFAIX_users(id),
student_name text NOT NULL,  -- Redundant
```

**Recommendation:**
Remove denormalized columns and use JOINs in queries:

```sql
-- Remove redundant columns
ALTER TABLE public.EFAIX_tests DROP COLUMN owner_name;
ALTER TABLE public.EFAIX_assignments DROP COLUMN class_name;
ALTER TABLE public.EFAIX_assignments DROP COLUMN student_name;
ALTER TABLE public.EFAIX_test_requests DROP COLUMN student_name;

-- Example query using JOIN instead
SELECT 
  t.id, t.title, t.status, u.full_name as owner_name
FROM EFAIX_tests t
JOIN EFAIX_users u ON t.owner_id = u.id;
```

**Benefits:**
- Reduced storage (~30-50 bytes per row for name fields)
- Data consistency (no stale names if user updates profile)
- Simpler update logic

**Trade-off:**
- Slightly more complex queries (JOIN required)
- Minor query performance impact (mitigated by proper indexing)

**Alternative Approach (if query simplicity is critical):**
Use PostgreSQL views to present denormalized data without storing it:

```sql
CREATE VIEW v_assignments AS
SELECT 
  a.id, a.test_id, a.class_id, a.student_id, a.status, a.due_date,
  c.name as class_name,
  u.full_name as student_name
FROM EFAIX_assignments a
JOIN EFAIX_classes c ON a.class_id = c.id
JOIN EFAIX_users u ON a.student_id = u.id;
```

---

### 5. Add Strategic Indexes

**Current State:**
Existing indexes cover basic foreign key relationships but miss some common query patterns:

```sql
-- Existing indexes (from schema.sql)
CREATE INDEX EFAIX_sessions_user_idx ON EFAIX_sessions(user_id);
CREATE INDEX EFAIX_tests_owner_idx ON EFAIX_tests(owner_id);
-- etc.
```

**Recommended Additional Indexes:**

```sql
-- For filtering tests by status (common in list views)
CREATE INDEX EFAIX_tests_status_idx ON EFAIX_tests(status);
CREATE INDEX EFAIX_tests_status_created_idx ON EFAIX_tests(status, created_at DESC);

-- For filtering assignments by status and due date
CREATE INDEX EFAIX_assignments_status_idx ON EFAIX_assignments(status);
CREATE INDEX EFAIX_assignments_due_date_idx ON EFAIX_assignments(due_date) 
WHERE due_date IS NOT NULL;

-- For quiz session lookups
CREATE INDEX EFAIX_quiz_sessions_status_idx ON EFAIX_quiz_sessions(status);
CREATE INDEX EFAIX_quiz_sessions_user_test_idx ON EFAIX_quiz_sessions(user_id, test_id);

-- For audit log time-range queries
CREATE INDEX EFAIX_audit_action_ts_idx ON EFAIX_audit(action, ts DESC);

-- For generation job status monitoring
CREATE INDEX EFAIX_generation_jobs_test_idx ON EFAIX_generation_jobs(test_id);
```

**Benefits:**
- Faster query execution for common filters
- Reduced table scans
- Better performance under load

---

### 6. Implement Table Partitioning for High-Growth Tables

**Target Tables:**
- `EFAIX_audit` (audit logs grow continuously)
- `EFAIX_quiz_responses` (every question answer creates a row)

**Recommendation:**
Use PostgreSQL native range partitioning by time:

```sql
-- Convert EFAIX_audit to partitioned table
CREATE TABLE public.EFAIX_audit_partitioned (
  id text NOT NULL,
  ts timestamptz NOT NULL DEFAULT now(),
  actor_id text REFERENCES public.EFAIX_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  details_text text NOT NULL DEFAULT '',
  PRIMARY KEY (id, ts)
) PARTITION BY RANGE (ts);

-- Create monthly partitions
CREATE TABLE EFAIX_audit_2025_01 PARTITION OF EFAIX_audit_partitioned
FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');

CREATE TABLE EFAIX_audit_2025_02 PARTITION OF EFAIX_audit_partitioned
FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');

-- Automate partition creation with pg_partman extension or cron job
```

**Benefits:**
- Efficient data archival (drop old partitions)
- Faster queries on recent data
- Parallel query execution across partitions
- Easier maintenance (vacuum per partition)

---

### 7. Optimize Text Column Lengths

**Current State:**
All text columns use unlimited `text` type:

```sql
full_name text not null,
email text not null,
error text,
last_log text,
```

**Recommendation:**
For columns with known maximum lengths, consider using `varchar(n)`:

```sql
-- User fields
full_name varchar(200) NOT NULL,
email varchar(320) NOT NULL,  -- RFC 5321 max email length

-- Short codes/identifiers
kind varchar(30) NOT NULL,
status varchar(30) NOT NULL,

-- For truly variable-length content, keep text
error text,  -- Error messages can be long
details_text text,  -- Audit details variable
```

**Benefits:**
- Minor storage optimization (PostgreSQL stores text efficiently already)
- Self-documenting schema (indicates expected lengths)
- Input validation at DB level

**Note:** PostgreSQL handles `text` and `varchar` similarly, so this is primarily for documentation and validation rather than storage optimization.

---

### 8. Audit Log Optimization

**Current State:**
```sql
CREATE TABLE public.EFAIX_audit (
  id text PRIMARY KEY,
  ts timestamptz NOT NULL DEFAULT now(),
  actor_id text REFERENCES public.EFAIX_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  details_text text NOT NULL DEFAULT ''
);
```

**Issues:**
- `details_text` stores JSON as text (not queryable, wastes bytes on text encoding)
- No archival strategy for old records

**Recommendation:**
1. Split structured details into columns where patterns are known:

```sql
ALTER TABLE public.EFAIX_audit
ADD COLUMN target_type varchar(30),  -- 'test', 'user', 'class', etc.
ADD COLUMN target_id text,
ADD COLUMN metadata jsonb;  -- For truly dynamic attributes only
```

2. Implement data retention policy:

```sql
-- Delete audit logs older than 90 days
DELETE FROM EFAIX_audit WHERE ts < now() - interval '90 days';

-- Or archive to separate table
INSERT INTO EFAIX_audit_archive
SELECT * FROM EFAIX_audit WHERE ts < now() - interval '90 days';
DELETE FROM EFAIX_audit WHERE ts < now() - interval '90 days';
```

---

## Summary of Estimated Savings

| Optimization | Estimated Savings | Effort |
|--------------|-------------------|--------|
| Replace `state_json` with columns | 30-50% on quiz_sessions | Medium |
| Use UUID type instead of text | 55% on all ID columns | High |
| Use ENUM/smallint for categorical | 73% on status columns | Low |
| Remove denormalized names | 30-50 bytes/row | Medium |
| Add strategic indexes | Query time reduction | Low |
| Table partitioning | Maintenance efficiency | Medium |

---

## Implementation Priority

### Phase 1 (Quick Wins - Low Risk)
1. Add new indexes for common query patterns
2. Convert status/kind columns to ENUM types
3. Implement audit log retention policy

### Phase 2 (Medium Effort - Medium Risk)
4. Normalize `state_json` to explicit columns
5. Remove denormalized name columns (requires JOIN changes)
6. Optimize text column lengths

### Phase 3 (High Effort - Requires Careful Migration)
7. Convert text IDs to native UUID type
8. Implement table partitioning for high-growth tables

---

## Schema Migration Scripts

### Phase 1: Add Indexes and ENUMs

```sql
-- Create ENUM types
CREATE TYPE user_role AS ENUM ('admin', 'teacher', 'student');
CREATE TYPE test_kind AS ENUM ('practice', 'exam', 'assignment', 'practice_rerun');
CREATE TYPE test_status AS ENUM ('processing', 'ready', 'failed', 'cancelled');
CREATE TYPE quiz_session_status AS ENUM ('in_progress', 'completed', 'expired');
CREATE TYPE job_status AS ENUM ('queued', 'running', 'done', 'failed');
CREATE TYPE assignment_status AS ENUM ('not_started', 'in_progress', 'completed', 'late');
CREATE TYPE test_request_status AS ENUM ('open', 'approved', 'rejected');

-- Add new indexes
CREATE INDEX IF NOT EXISTS EFAIX_tests_status_created_idx 
ON EFAIX_tests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS EFAIX_assignments_status_idx 
ON EFAIX_assignments(status);

CREATE INDEX IF NOT EXISTS EFAIX_quiz_sessions_user_test_idx 
ON EFAIX_quiz_sessions(user_id, test_id);

CREATE INDEX IF NOT EXISTS EFAIX_audit_action_ts_idx 
ON EFAIX_audit(action, ts DESC);

CREATE INDEX IF NOT EXISTS EFAIX_generation_jobs_test_idx 
ON EFAIX_generation_jobs(test_id);
```

### Phase 2: Normalize Quiz Sessions

```sql
-- Add explicit columns to replace state_json
ALTER TABLE public.EFAIX_quiz_sessions
ADD COLUMN limit_count integer NOT NULL DEFAULT 10,
ADD COLUMN answered_count integer NOT NULL DEFAULT 0,
ADD COLUMN expires_at timestamptz,
ADD COLUMN current_question_position text;

-- Migrate data from state_json (run before removing column)
-- Note: question_count is an existing column in EFAIX_quiz_sessions (see schema.sql line 127)
UPDATE public.EFAIX_quiz_sessions
SET 
  -- EFAIX stores `limit` in the session JSON; if missing, fall back to a sane default.
  limit_count = COALESCE((state_json->>'limit')::integer, 10),
  -- In legacy rows, `question_count` is currently used as "answered count" (not the limit).
  answered_count = COALESCE((state_json->>'answered')::integer, question_count, 0),
  -- `expiresAt` is not always present; derive from started_at + time_limit_seconds when possible.
  expires_at = CASE
    WHEN state_json->>'expiresAt' IS NOT NULL
      THEN (state_json->>'expiresAt')::timestamptz
    WHEN started_at IS NOT NULL AND time_limit_seconds IS NOT NULL
      THEN started_at + (time_limit_seconds || ' seconds')::interval
    ELSE NULL
  END,
  -- The current question position lives at state_json.current.position in the runtime store.
  current_question_position = state_json->'current'->>'position'
WHERE state_json IS NOT NULL;

-- After verifying migration, remove state_json
-- ALTER TABLE public.EFAIX_quiz_sessions DROP COLUMN state_json;
```

---

## Conclusion

The current schema is well-designed for initial development but has opportunities for optimization as the system scales. The primary recommendations focus on:

1. **Eliminating JSON storage** where structured columns would suffice
2. **Using appropriate data types** for IDs and categorical values
3. **Adding indexes** for common query patterns
4. **Removing redundant data** that can be derived through JOINs
5. **Implementing partitioning** for high-growth tables

These changes would reduce storage requirements by an estimated 30-50% and significantly improve query performance, especially for list views and reports.

---

## References

- Current schema: `backend/supabase/schema.sql`
- Data access patterns: `backend/server/supabase_store.py`
- PostgreSQL ENUM Types: https://www.postgresql.org/docs/current/datatype-enum.html
- PostgreSQL UUID Type: https://www.postgresql.org/docs/current/datatype-uuid.html
- PostgreSQL Partitioning: https://www.postgresql.org/docs/current/ddl-partitioning.html
