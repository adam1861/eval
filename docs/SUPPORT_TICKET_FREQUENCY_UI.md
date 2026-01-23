# Support Ticket Frequency Settings - UI Guide

## Overview

This document describes the UI changes for the support ticket frequency settings feature.

## Location

**Page**: Support Tickets (Superadmin Dashboard)
**Path**: `/superadmin/support-tickets`
**Access**: Superadmin only

## UI Components

### 1. Settings Button

Located in the top-right corner of the Support Tickets page header, next to the page title.

```
┌─────────────────────────────────────────────────────┐
│  Support Tickets                    [⚙️ Settings]   │
│  Manage and respond to user support requests        │
└─────────────────────────────────────────────────────┘
```

### 2. Settings Modal

Clicking the "Settings" button opens a modal dialog with the configuration options.

```
┌────────────────────────────────────────────────────────┐
│  Support Settings                               [✕]    │
│  Configure support ticket limits                       │
├────────────────────────────────────────────────────────┤
│                                                         │
│  Ticket Limit per User                                 │
│  Maximum number of tickets a user can submit per day   │
│  ┌─────────────────────────────────────────────────┐  │
│  │ 5                                               │  │
│  └─────────────────────────────────────────────────┘  │
│  Current limit: 10 tickets per day                     │
│                                                         │
│  Renewal Frequency                                     │
│  How often the ticket limit resets (does not accumulate)│
│  ┌─────────────────────────────────────────────────┐  │
│  │ Per Day        ▼                                │  │
│  │ Per Week                                         │  │
│  │ Per Month                                        │  │
│  └─────────────────────────────────────────────────┘  │
│                                                         │
├────────────────────────────────────────────────────────┤
│                            [Cancel] [💾 Save Changes]  │
└────────────────────────────────────────────────────────┘
```

### 3. Settings Modal - Detailed States

#### State 1: Daily Period Selected

```
Ticket Limit per User
Maximum number of tickets a user can submit per day
┌─────────────────────────────────────────────────┐
│ 10                                              │
└─────────────────────────────────────────────────┘
Current limit: 10 tickets per day

Renewal Frequency
How often the ticket limit resets (does not accumulate)
┌─────────────────────────────────────────────────┐
│ Per Day        ▼                                │
└─────────────────────────────────────────────────┘
```

#### State 2: Weekly Period Selected

```
Ticket Limit per User
Maximum number of tickets a user can submit per week
┌─────────────────────────────────────────────────┐
│ 20                                              │
└─────────────────────────────────────────────────┘
Current limit: 10 tickets per day

Renewal Frequency
How often the ticket limit resets (does not accumulate)
┌─────────────────────────────────────────────────┐
│ Per Week       ▼                                │
└─────────────────────────────────────────────────┘
```

#### State 3: Monthly Period Selected

```
Ticket Limit per User
Maximum number of tickets a user can submit per month
┌─────────────────────────────────────────────────┐
│ 50                                              │
└─────────────────────────────────────────────────┘
Current limit: 10 tickets per day

Renewal Frequency
How often the ticket limit resets (does not accumulate)
┌─────────────────────────────────────────────────┐
│ Per Month      ▼                                │
└─────────────────────────────────────────────────┘
```

### 4. Dropdown Options

When clicking the frequency dropdown, users see three options:

```
┌─────────────────────────────────────────────────┐
│ Per Day                                         │
├─────────────────────────────────────────────────┤
│ Per Week                                        │
├─────────────────────────────────────────────────┤
│ Per Month                                       │
└─────────────────────────────────────────────────┘
```

### 5. Success Toast Notification

After saving changes, a toast notification appears:

```
┌────────────────────────────────────────────┐
│ ✓ Ticket settings updated successfully     │
└────────────────────────────────────────────┘
```

### 6. Error Toast Notification

If validation fails or there's an error:

```
┌────────────────────────────────────────────┐
│ ✕ Ticket limit must be between 1 and 1000 │
└────────────────────────────────────────────┘
```

## User Flows

### Flow 1: Change Ticket Limit Only

1. Superadmin clicks "Settings" button
2. Modal opens with current settings
3. Superadmin changes limit from 10 to 15
4. Superadmin clicks "Save Changes"
5. Success toast appears
6. Modal closes
7. New limit takes effect immediately

### Flow 2: Change Frequency Only

1. Superadmin clicks "Settings" button
2. Modal opens with current settings
3. Superadmin selects "Per Week" from dropdown
4. Notice the description updates to "per week"
5. Superadmin clicks "Save Changes"
6. Success toast appears
7. Modal closes
8. New frequency takes effect immediately

### Flow 3: Change Both Limit and Frequency

1. Superadmin clicks "Settings" button
2. Modal opens with current settings
3. Superadmin changes limit from 10 to 25
4. Superadmin selects "Per Month" from dropdown
5. Notice the description updates to "per month"
6. Superadmin clicks "Save Changes"
7. Success toast appears
8. Modal closes
9. Both changes take effect immediately

### Flow 4: Cancel Without Saving

1. Superadmin clicks "Settings" button
2. Modal opens with current settings
3. Superadmin makes changes
4. Superadmin clicks "Cancel" or the X button
5. Modal closes without saving
6. Settings remain unchanged

## Dynamic UI Text

The UI dynamically updates text based on the selected frequency:

### Description Text
- **Daily**: "Maximum number of tickets a user can submit per day"
- **Weekly**: "Maximum number of tickets a user can submit per week"
- **Monthly**: "Maximum number of tickets a user can submit per month"

### Current Limit Display
- **Daily**: "Current limit: X tickets per day"
- **Weekly**: "Current limit: X tickets per week"
- **Monthly**: "Current limit: X tickets per month"

## Validation

### Input Validation

**Ticket Limit Field**:
- Must be a number
- Minimum: 1
- Maximum: 1000
- Displays error toast if out of range

**Frequency Dropdown**:
- Must select one of: Per Day, Per Week, Per Month
- Cannot be empty

### Button States

**Save Button**:
- Enabled: When form is valid
- Disabled (with spinner): While saving
- Text changes to "Saving..." during save operation

## Accessibility

- All form fields have proper labels
- Modal can be closed with Escape key
- Focus is trapped within modal when open
- Dropdown is keyboard navigable
- Success/error messages are announced to screen readers

## Responsive Design

The modal adapts to different screen sizes:

- **Desktop**: Modal is centered, max-width 500px
- **Tablet**: Modal takes 90% of screen width
- **Mobile**: Modal takes full screen width with padding

## Color Scheme

Following the existing EFAIX design system:

- **Primary Blue**: #4169E1 (buttons, interactive elements)
- **Text Primary**: #0F172A (headings, labels)
- **Text Secondary**: #64748B (descriptions)
- **Text Tertiary**: #9CA3AF (helper text)
- **Border**: #E2E8F0 (input borders)
- **Background**: White with glass effect

## Icons

- **Settings Button**: ⚙️ (Settings icon)
- **Close Button**: ✕ (X Circle icon)
- **Save Button**: 💾 (Save icon)
- **Success Toast**: ✓ (Check icon)
- **Error Toast**: ✕ (X icon)

## Implementation Notes

### Frontend File
`EFAIX_interface/src/pages/superadmin/SupportTicketsPage.tsx`

### Key Components
- Settings button with icon
- Modal dialog with form
- Number input for ticket limit
- Dropdown select for frequency
- Save/Cancel buttons
- Toast notifications

### State Management
- `config` - Current configuration from API
- `editingLimit` - Local state for limit input
- `editingPeriod` - Local state for period dropdown
- `savingConfig` - Loading state for save operation
- `showConfigModal` - Modal visibility state

### API Integration
- GET `/api/support/config` - Fetch current settings
- PUT `/api/support/config` - Save new settings

## Testing Checklist

- [ ] Settings button appears for superadmin
- [ ] Settings button does not appear for non-superadmin
- [ ] Clicking Settings opens modal
- [ ] Modal displays current settings correctly
- [ ] Ticket limit input accepts valid numbers (1-1000)
- [ ] Ticket limit input rejects invalid values
- [ ] Frequency dropdown shows all three options
- [ ] Selecting frequency updates description text
- [ ] Current limit display updates with period
- [ ] Save button triggers API call
- [ ] Success toast appears on successful save
- [ ] Error toast appears on failed save
- [ ] Cancel button closes modal without saving
- [ ] X button closes modal without saving
- [ ] Settings persist after page refresh
- [ ] Modal is keyboard accessible
- [ ] Modal works on mobile devices
