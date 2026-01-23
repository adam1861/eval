# UI Changes Summary: Remove Retry Buttons & Add Generation Failed Error Display

## Overview
This PR removes all "Retry" buttons from failed test/quiz generation states and replaces them with a structured error display component that integrates with the support system.

## Key Changes

### 1. New Component: `GenerationFailedCard`
Created a reusable component to display generation failures with:
- **Title**: "Generation failed"
- **Error Message**: Exact backend error (no paraphrasing)
- **Optional Details**: Test ID, Job ID, Timestamp
- **CTA Button**: "Report to Support"

The component:
- Integrates with existing `useSupport` hook
- Prefills support form with comprehensive diagnostics
- Available in both normal and compact modes
- Automatically captures: role, route, testId, jobId, status, error, network logs

### 2. Teacher "My Tests" View (`TeacherTests.tsx`)

**BEFORE:**
```tsx
{test.status === "failed" && (
  <Button variant="secondary" size="sm" onClick={() => showToast("Retry upload in Quiz Studio", "info")}>
    Retry
  </Button>
)}
```

**AFTER:**
```tsx
// Retry button removed completely
// Error column now shows:
<GenerationFailedCard
  error={test.error || "Quiz generation failed"}
  testId={test.id}
  timestamp={test.createdAt}
  status={test.rawStatus}
  compact
/>
```

### 3. Student Practice Quizzes (`Practice.tsx`)

**BEFORE:**
```tsx
{practice.status === "failed" && practice.error && (
  <div className="mt-2 text-sm text-[#EF4444] flex items-center gap-2">
    <AlertTriangle size={14} />
    <span>{practice.error}</span>
  </div>
)}
// ...
{practice.status === "failed" && (
  <Button variant="secondary" icon={Sparkles} onClick={() => openRetryFailedPractice(practice)}>
    Retry
  </Button>
)}
```

**AFTER:**
```tsx
{practice.status === "failed" && (
  <div className="mt-2">
    <GenerationFailedCard
      error={practice.error || "Quiz generation failed"}
      testId={practice.id}
      compact
    />
  </div>
)}
// Retry button removed
```

### 4. Admin Tests List (`AdminTests.tsx`)

**BEFORE:**
```tsx
{test.error && (
  <Button
    variant="secondary"
    size="sm"
    disabled={rerunLoading === test.id}
    onClick={(e) => {
      e.stopPropagation();
      setRerunTarget(test);
      setShowRerunModal(true);
    }}
  >
    {rerunLoading === test.id ? "Re-running..." : "Re-run"}
  </Button>
)}
```

**AFTER:**
```tsx
{test.error && (
  <GenerationFailedCard
    error={test.error}
    testId={test.id}
    status={test.status}
    compact
  />
)}
// Re-run button removed
// Re-run modal removed
```

### 5. Student Assigned Tests (`AssignedTests.tsx`)

**BEFORE:**
```tsx
{test.ready === false && (
  <p className="text-xs text-[#F97316] text-center">
    {test.error || "Quiz not ready yet."}
  </p>
)}
```

**AFTER:**
```tsx
{test.ready === false && test.error && (
  <GenerationFailedCard
    error={test.error}
    testId={test.testId}
    compact
  />
)}
```

## Visual Changes

### Compact Mode (used in tables and cards)
```
┌─────────────────────────────────────────────────────┐
│ ⚠️ Generation failed                                │
│                                                      │
│ Rewriter API error: 429 {"message":"We're           │
│ experiencing high traffic right now! Please...      │
│                                                      │
│ [ Report to Support ]                               │
└─────────────────────────────────────────────────────┘
```

### Normal Mode (used in larger contexts)
```
┌──────────────────────────────────────────────────────────┐
│  ⚠️  Generation failed                                   │
│                                                           │
│     Rewriter API error: 429 {"message":"We're            │
│     experiencing high traffic right now! Please try      │
│     again soon.","type":"too_many_requests_error",...}   │
│                                                           │
│     Test ID: test_abc123                                 │
│     Job ID: job_xyz789                                   │
│     Time: 1/5/2026, 1:22:29 AM                          │
│                                                           │
│                              [ Report to Support ]       │
└──────────────────────────────────────────────────────────┘
```

## Support Integration

When users click "Report to Support", the component:

1. **Captures diagnostics** including:
   - User role, route, URL
   - Test ID, Job ID, Status
   - Exact error message
   - Last log entries (if available)
   - Recent network requests
   - Browser, device, screen size

2. **Prefills support form** with:
   - Subject: "Quiz Generation Failed - Test {testId}"
   - Category: "technical_issue"
   - Description: Full error report with diagnostics

3. **Opens support chatbot** automatically

## Benefits

✅ No more encouraging users to retry (reduces load and repeated failures)
✅ Clear, structured error display
✅ Easy error reporting with comprehensive diagnostics
✅ Consistent error handling across the platform
✅ Better visibility of error details
✅ Integration with existing support infrastructure

## Files Modified

1. `EFAIX_interface/src/components/GenerationFailedCard.tsx` (NEW)
2. `EFAIX_interface/src/components/teacher/TeacherTests.tsx`
3. `EFAIX_interface/src/components/student/Practice.tsx`
4. `EFAIX_interface/src/components/admin/AdminTests.tsx`
5. `EFAIX_interface/src/components/student/AssignedTests.tsx`

## Testing

✅ Build passes successfully
✅ TypeScript compilation successful
✅ All retry buttons removed
✅ GenerationFailedCard component created
✅ Support integration implemented
