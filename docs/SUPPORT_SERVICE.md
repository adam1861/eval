# Support Service & In-App Help Feature

This document describes the Support Service feature implementation for EFAIX, providing users with in-app help and issue reporting capabilities.

## Overview

The Support Service feature adds a comprehensive help and support system to EFAIX that enables:

1. **Support Page** - A dedicated page for reporting issues and getting help
2. **Floating Help Button** - Persistent access to support from anywhere in the app
3. **Error Detection** - Automatic error capture with support integration
4. **Diagnostics Capture** - Safe collection of diagnostic information for troubleshooting

## Features Implemented

### 1. Support Page (`/[role]/support`)

A full-featured support page accessible to all user roles (student, teacher, admin) with:

#### Issue Reporting Form
- **Category Selection**: Bug, Account, Quiz Generation, Payments, UX, Other
- **Severity Levels**: Low, Medium, High
- **Summary Field**: Brief description of the issue (required)
- **Steps to Reproduce**: Optional but encouraged
- **Expected vs Actual Behavior**: What should happen vs what actually happened
- **Additional Details**: Any other relevant information

#### Diagnostics Panel
- Automatically captures diagnostic information including:
  - User role and route
  - Browser and device info
  - Screen size
  - App version and environment
  - Last network requests (sanitized)
  - Error information (if applicable)
- Expandable to view captured diagnostics
- Copy button for easy sharing

#### System Status & Troubleshooting
- Check system status button
- Clear cache and reload functionality
- Common issues checklist

### 2. Floating Help Button

A persistent floating button in the bottom-right corner that:
- Shows on all authenticated pages
- Displays a red alert indicator when errors are detected
- Expands to show quick help options
- Provides quick access to:
  - Report an Issue
  - Ask EFAIXBot (for students)
  - Navigate to support page

### 3. Error Detection & Integration

#### Enhanced ErrorBoundary
- Captures error information for diagnostics
- Records errors using the diagnostics utility
- Provides "Report Issue" button that pre-fills support form
- Stores error context in sessionStorage for cross-page persistence

#### Global Error Handlers
- Listens for `window.onerror` events
- Captures `unhandledrejection` events
- Records errors for later reporting

### 4. Diagnostics Capture System

A comprehensive diagnostics utility (`src/utils/diagnostics.ts`) that:

#### Data Captured
- Timestamp (UTC)
- User role
- Current route and URL (sanitized)
- App version and environment
- Browser and device information
- Screen size
- Last 10 user actions
- Last 20 network requests (endpoints, methods, status codes)
- Error information (name, message, sanitized stack)

#### Data NOT Captured
- Passwords or tokens
- Full request/response bodies
- Sensitive query parameters (automatically redacted)
- Authorization headers (automatically removed)

#### Sanitization
- Bearer tokens are replaced with `[REDACTED]`
- Sensitive query parameters are scrubbed
- Stack traces are truncated to 3000 characters
- Error messages are sanitized for tokens and keys

## Backend API Endpoints

### `POST /api/support/ticket`
Submit a support ticket with diagnostics.

**Request Body:**
```json
{
  "category": "Bug",
  "severity": "medium",
  "summary": "Issue description",
  "steps": "Steps to reproduce",
  "expected": "Expected behavior",
  "actual": "Actual behavior",
  "details": "Additional details",
  "diagnostics": { /* auto-captured diagnostics */ }
}
```

**Response:**
```json
{
  "ok": true,
  "ticket_id": "tkt_abc123",
  "sent_to": "support@example.com"
}
```

**Features:**
- Rate limiting (10 tickets per hour per user)
- Server-side sanitization (defense in depth)
- Audit logging
- Email formatting (ready for integration with SendGrid/SES)

### `GET /api/support/health`
Get support service status and user's rate limit.

**Response:**
```json
{
  "status": "ok",
  "email_configured": true,
  "rate_limit_remaining": 8,
  "rate_limit_window_seconds": 3600
}
```

### `GET /api/support/tickets` (Admin only)
List recent support tickets for admin triage.

## Navigation Integration

Support is accessible from the left navigation menu for all roles:

- **Student**: Dashboard > ... > Support
- **Teacher**: Dashboard > ... > Support
- **Admin**: Dashboard > ... > Support

The floating help button is available on all authenticated pages for quick access.

## Files Changed

### Frontend

| File | Description |
|------|-------------|
| `src/App.tsx` | Added SupportProvider and FloatingHelpButton |
| `src/routes/AppRouter.tsx` | Added support routes for all roles |
| `src/pages/shared/SupportPage.tsx` | New support page component |
| `src/components/FloatingHelpButton.tsx` | New floating help button |
| `src/components/ErrorBoundary.tsx` | Enhanced with support integration |
| `src/components/Shell.tsx` | Added Support navigation item |
| `src/hooks/useSupportContext.tsx` | New support context provider |
| `src/utils/diagnostics.ts` | New diagnostics capture utilities |
| `src/pages/student/StudentLayout.tsx` | Added support route handling |
| `src/pages/teacher/TeacherLayout.tsx` | Added support route handling |
| `src/pages/admin/AdminLayout.tsx` | Added support route handling |

### Backend

| File | Description |
|------|-------------|
| `server/main.py` | Added support ticket endpoints |

## Environment Variables

### Backend
| Variable | Description | Default |
|----------|-------------|---------|
| `EFAIX_SUPPORT_EMAIL` | Email address to send tickets to | (none - logs only) |
| `EFAIX_SUPPORT_SALT` | Salt for hashing user IDs | `EFAIX-support-salt` |

### Frontend
| Variable | Description | Default |
|----------|-------------|---------|
| `VITE_APP_VERSION` | App version for diagnostics | `dev` |

## Future Enhancements

The following features are designed but not yet implemented:

1. **Email Integration**: Integrate with SendGrid, AWS SES, or Postmark for actual email sending
2. **Support Chatbot**: AI-powered chatbot for navigation help and troubleshooting
3. **Ticket Dashboard**: Admin panel for viewing and managing support tickets
4. **Knowledge Base**: Searchable help articles and FAQs
5. **Screenshot Attachment**: Allow users to attach screenshots to tickets

## Security Considerations

1. **Data Sanitization**: All diagnostic data is sanitized both client-side and server-side
2. **Rate Limiting**: Users are limited to 10 tickets per hour to prevent abuse
3. **No Sensitive Data**: Passwords, tokens, and sensitive query params are never captured
4. **Audit Logging**: All ticket submissions are logged for accountability
5. **Role-Based Access**: Ticket listing is restricted to admin users

## Usage Examples

### Reporting an Issue Manually
1. Click "Support" in the left navigation menu
2. Select the issue category
3. Choose severity level
4. Fill in the summary and details
5. Click "Send to Support"

### Reporting an Error After a Crash
1. When an error occurs, the ErrorBoundary shows "Something went wrong"
2. Click "Report Issue" button
3. The support form opens with error details pre-filled
4. Add any additional context
5. Submit the ticket

### Using the Floating Help Button
1. Click the floating help icon in the bottom-right corner
2. Choose "Report an Issue" for the support form
3. Or use quick links for other help options
