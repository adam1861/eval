# Configurable Ticket Limits and Frequency Feature

## Overview

This feature allows superadmins to configure:
1. The maximum number of support tickets a user can submit within a time period
2. The renewal frequency/period (daily, weekly, or monthly)

Tickets reset at the start of each period and do not accumulate.

## User Guide

### For Superadmins

1. Navigate to the "Support Tickets" page in the superadmin dashboard
2. Click the "Settings" button in the top-right corner
3. In the settings modal:
   - Adjust the "Ticket Limit per User" value (between 1 and 1000)
   - Select the "Renewal Frequency" (Per Day, Per Week, or Per Month)
4. Click "Save Changes"

The new settings will take effect immediately for all users.

### For Users

Users will see their remaining ticket count in the Support page header. The count is displayed as: "X tickets remaining"

## Technical Implementation

### Database Schema

**Table**: `EFAIX_config`

**Columns**:
- `support_ticket_limit` (integer, NOT NULL, default: 10) - Maximum tickets per period
- `support_ticket_period` (enum, NOT NULL, default: 'daily') - Renewal period ('daily', 'weekly', 'monthly')
- `ticket_reset_tracking` (jsonb, NOT NULL, default: '{}') - Reserved for future use

**Enum Type**: `support_ticket_period`
- Values: 'daily', 'weekly', 'monthly'

### Backend

**File**: `backend/server/support_service.py`

**Changes**:
- `get_rate_limit_max()` - Fetches limit from database with 60-second caching
- `get_rate_limit_period()` - Fetches renewal period from database with caching
- `_get_period_start(period)` - Calculates start timestamp for current period:
  - **daily**: Midnight UTC of current day
  - **weekly**: Monday midnight UTC of current week
  - **monthly**: 1st day midnight UTC of current month
- `_get_user_ticket_count_in_period(user_id, period_start)` - Queries database for tickets created since period start
- `check_rate_limit(user_id)` - Checks if user has tickets remaining in current period
- `get_rate_limit_remaining(user_id)` - Returns remaining tickets for current period
- `get_ticket_limit_config()` - Returns current configuration (superadmin only)
- `update_ticket_limit_config(user_role, new_limit, new_period)` - Updates ticket limit and/or period (superadmin only)

**Important**: The implementation now queries the database directly instead of using in-memory state, ensuring accurate period-based limits across server restarts.

**API Endpoints**:

#### GET /api/support/config
Returns current ticket limit configuration.

**Authentication**: Required (superadmin only)

**Response**:
```json
{
  "support_ticket_limit": 10,
  "support_ticket_period": "daily",
  "rate_limit_window_hours": 1
}
```

#### PUT /api/support/config
Updates ticket limit configuration.

**Authentication**: Required (superadmin only)

**Request Body**:
```json
{
  "support_ticket_limit": 20,
  "support_ticket_period": "weekly"
}
```

Note: `support_ticket_period` is optional. If omitted, only the limit is updated.

**Response**:
```json
{
  "support_ticket_limit": 20,
  "support_ticket_period": "weekly",
  "rate_limit_window_hours": 1
}
```

**Validation**:
- Limit must be an integer between 1 and 1000
- Period must be one of: 'daily', 'weekly', 'monthly'
- Returns 400 error if validation fails
- Returns 403 error if user is not a superadmin

### Frontend

**File**: `EFAIX_interface/src/pages/superadmin/SupportTicketsPage.tsx`

**Changes**:
- Added Settings button in header
- Added modal dialog for editing ticket limit and renewal frequency
- Added frequency dropdown with options: Per Day, Per Week, Per Month
- Added state management for config loading and saving
- Input validation (1-1000 for limit)
- Dynamic period display in UI
- Success/error toast notifications

## Security

- Only users with `role: "superadmin"` can view or modify the ticket limit and frequency
- Input validation on both frontend and backend
- Audit logging when configuration is changed
- Cache invalidation ensures immediate effect after update

## Period-Based Rate Limiting

The system now uses **period-based rate limiting** instead of rolling windows:

### How it works:
1. **Daily**: Tickets reset at midnight UTC every day
   - Example: User gets 5 tickets at 00:00 UTC, can use them throughout the day
   - At 00:00 UTC next day, limit resets to 5 (previous unused tickets don't carry over)

2. **Weekly**: Tickets reset every Monday at midnight UTC
   - Example: User gets 10 tickets on Monday, can use them throughout the week
   - Next Monday at 00:00 UTC, limit resets to 10

3. **Monthly**: Tickets reset on the 1st of each month at midnight UTC
   - Example: User gets 20 tickets on the 1st, can use them throughout the month
   - On the 1st of next month at 00:00 UTC, limit resets to 20

### Key Differences from Rolling Window:
- ❌ OLD: Rolling 1-hour window (if you submit 5 tickets at 2pm, you can submit 5 more after 3pm)
- ✅ NEW: Fixed periods (if you submit 5 tickets on Monday, you get 5 more next Monday, not accumulating)
- Tickets DO NOT accumulate across periods
- More predictable and easier to understand for users

## Migration

To apply this feature to an existing database, run the migration scripts:

```bash
# Add ticket limit column (if not already applied)
psql -f backend/supabase/schema.sql

# Add ticket period/frequency column (new)
psql -f backend/supabase/schema.sql
```

Or apply via Supabase dashboard SQL editor.

Both migrations are safe to run multiple times.

## Rate Limiting

The rate limit is enforced per user based on the configured period:
- Default limit: 10 tickets per day
- Default period: daily (midnight UTC reset)
- Both limit and period are configurable via the UI

When a user exceeds the limit, they receive a 429 (Too Many Requests) error with message: "Too many support tickets. Please wait before submitting another."

## Caching

The ticket limit and period are cached for 60 seconds to reduce database queries. When settings are updated:
1. Cache is immediately invalidated
2. Next request fetches the new settings from database
3. New settings are cached for 60 seconds

## Testing

### Manual Testing Steps

1. **Database Setup**:
   - Apply both migration scripts
   - Verify `support_ticket_limit` column exists with default value 10
   - Verify `support_ticket_period` column exists with default value 'daily'

2. **Backend Testing**:
   - Start the backend server
   - Make a GET request to `/api/support/config` as a superadmin
   - Verify response contains:
     ```json
     {
       "support_ticket_limit": 10,
       "support_ticket_period": "daily",
       "rate_limit_window_hours": 1
     }
     ```
   - Make a PUT request to update both settings:
     ```json
     {
       "support_ticket_limit": 5,
       "support_ticket_period": "weekly"
     }
     ```
   - Verify response confirms the update
   - Make another GET request to confirm the changes persisted

3. **Frontend Testing**:
   - Login as a superadmin
   - Navigate to Support Tickets page
   - Click "Settings" button
   - Verify modal shows:
     - Current limit (e.g., 10)
     - Current period (e.g., "Per Day")
   - Change limit to 5
   - Change period to "Per Week"
   - Click "Save Changes"
   - Verify success toast appears
   - Refresh page and reopen settings
   - Verify limit is now 5 and period is "Per Week"

4. **Rate Limiting Testing (Daily)**:
   - Set period to "daily" and limit to 2
   - Login as a regular user
   - Navigate to Support page
   - Note the "X tickets remaining" count (should be 2)
   - Submit a ticket
   - Verify count decreases to 1
   - Submit another ticket
   - Verify count decreases to 0
   - Try to submit a third ticket
   - Verify 429 error is shown
   - Wait until next day (or manually test by changing system time)
   - Verify count resets to 2

5. **Rate Limiting Testing (Weekly)**:
   - Set period to "weekly" and limit to 5
   - Submit tickets throughout the week
   - Verify the limit doesn't reset until next Monday at midnight UTC
   - Verify unused tickets don't accumulate

6. **Rate Limiting Testing (Monthly)**:
   - Set period to "monthly" and limit to 10
   - Submit tickets throughout the month
   - Verify the limit doesn't reset until 1st of next month at midnight UTC
   - Verify unused tickets don't accumulate

7. **Superadmin vs User Testing**:
   - Verify count decreases
   - Continue submitting until limit is reached
   - Verify 429 error is shown

5. **Superadmin vs User Testing**:
   - Login as non-superadmin
   - Try to access `/api/support/config`
   - Verify 403 Forbidden error
   - Try to update config
   - Verify 403 Forbidden error

### Automated Testing

Currently, no automated tests are included. Consider adding:
- Unit tests for `get_rate_limit_max()` method
- Integration tests for API endpoints
- E2E tests for the settings modal

## Troubleshooting

### Issue: "Support service not available" error

**Cause**: Backend is not configured with Supabase

**Solution**: Ensure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in `.env` file

### Issue: Settings button doesn't appear

**Cause**: User is not a superadmin

**Solution**: Verify user role in database: `SELECT role FROM EFAIX_users WHERE email = 'your@email.com'`

### Issue: Limit changes don't take effect immediately

**Cause**: Cache hasn't expired yet

**Solution**: Wait up to 60 seconds, or restart the backend server to clear cache

### Issue: Migration fails with "column already exists"

**Cause**: Migration was already applied

**Solution**: This is expected - the migration uses `IF NOT EXISTS` and is safe to re-run
