# Course Feature - UI Screenshots and Mockups

## Teacher Profile - Course Name Field

### Location: Settings → Profile Section

```
┌─────────────────────────────────────────────────────────────┐
│ Profile                                                      │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│ Full Name                                                    │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ John Smith                                               │ │
│ └─────────────────────────────────────────────────────────┘ │
│                                                              │
│ Email                                                        │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ teacher@school.com                          [Disabled]   │ │
│ └─────────────────────────────────────────────────────────┘ │
│ Email is managed by the administrator.                      │
│                                                              │
│ School / Institution          Country                       │
│ ┌────────────────────────┐  ┌────────────────────────────┐ │
│ │ Example High School    │  │ United States              │ │
│ └────────────────────────┘  └────────────────────────────┘ │
│                                                              │
│ Course Name                              [NEW FIELD]        │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ Advanced Mathematics                                     │ │
│ └─────────────────────────────────────────────────────────┘ │
│ This helps students identify the subject you teach.         │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Field Details:
- **Label**: Course Name
- **Placeholder**: "e.g., Mathematics, Physics, Computer Science"
- **Helper Text**: "This helps students identify the subject you teach."
- **Visibility**: Only shown when user role is "teacher"
- **Optional**: Teachers can leave it empty (defaults to "General")

---

## Student Assigned Tests - Course View (Default)

### View Mode: By Course

```
┌──────────────────────────────────────────────────────────────────┐
│ Assigned Tests                                                    │
│ View and take tests assigned by your teachers                    │
│                                      [17 active tests]            │
├──────────────────────────────────────────────────────────────────┤
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │ AI Focus for You                    No weak concepts yet   │   │
│ │ Based on recent mistakes and mastery.                      │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ [All] [Not Started] [In Progress] [Completed]                   │
│                                                                   │
│ [By Course] [List View]              🔍 Search assigned tests... │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │  📚    Advanced Mathematics             3 tests assigned   │   │
│ │        ┌────────┬─────────────┬──────────┐          →    │   │
│ │        │   2    │      1      │    0     │                │   │
│ │        │Not     │ In Progress │Completed │                │   │
│ │        │Started │             │          │                │   │
│ │        └────────┴─────────────┴──────────┘                │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │  📚    Physics                          5 tests assigned   │   │
│ │        ┌────────┬─────────────┬──────────┐          →    │   │
│ │        │   1    │      2      │    2     │                │   │
│ │        │Not     │ In Progress │Completed │                │   │
│ │        │Started │             │          │                │   │
│ │        └────────┴─────────────┴──────────┘                │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │  📚    Computer Science                 9 tests assigned   │   │
│ │        ┌────────┬─────────────┬──────────┐          →    │   │
│ │        │   4    │      3      │    2     │                │   │
│ │        │Not     │ In Progress │Completed │                │   │
│ │        │Started │             │          │                │   │
│ │        └────────┴─────────────┴──────────┘                │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### Course Card Features:
- **Gradient Icon**: Blue-to-purple gradient circle with book icon
- **Course Name**: Large, bold text
- **Test Count**: Subtitle showing number of tests
- **Statistics Grid**: Color-coded counts by status
  - Not Started: Blue (#4169E1)
  - In Progress: Orange (#F97316)
  - Completed: Green (#22C55E)
- **Chevron**: Right arrow indicating clickable
- **Hover Effect**: Card elevation increases on hover

---

## Student Assigned Tests - Course Detail View

### After clicking "Advanced Mathematics" course

```
┌──────────────────────────────────────────────────────────────────┐
│ Assigned Tests                                                    │
│ View and take tests assigned by your teachers                    │
├──────────────────────────────────────────────────────────────────┤
│                                                                   │
│ [All] [Not Started] [In Progress] [Completed]                   │
│                                                                   │
│ [← Back to Courses]                  🔍 Search assigned tests... │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │  📚  Advanced Mathematics              3 tests in this course │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │ Algebra Quiz Chapter 3                    [Not Started]    │   │
│ │ Practice problems for polynomial equations                 │   │
│ │                                                             │   │
│ │ Class: 10-A       Teacher: John Smith                      │   │
│ │ Questions: 15     Est. Time: 15 min                        │   │
│ │                                                             │   │
│ │ [Polynomials] [Equations] [Factoring]                      │   │
│ │                                                             │   │
│ │                                         [▶ Start Test]     │   │
│ │                                         Due: 2026-01-15    │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │ Calculus Derivatives Test              [In Progress]       │   │
│ │ Test covering derivative rules and applications            │   │
│ │                                                             │   │
│ │ Class: 10-A       Teacher: John Smith                      │   │
│ │ Questions: 20     Est. Time: 20 min                        │   │
│ │                                                             │   │
│ │ [Derivatives] [Limits] [Chain Rule]                        │   │
│ │                                                             │   │
│ │ Progress                                                    │   │
│ │ ██████████████░░░░░░░░░░░░░░░░░░░░░░░░░  35%              │   │
│ │                                                             │   │
│ │                                         [🎯 Continue]      │   │
│ │                                         Due: 2026-01-20    │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### Detail View Features:
- **Back Button**: Returns to course overview
- **Course Header**: Shows selected course and test count
- **Filtered Tests**: Only shows tests from selected course
- **Full Test Cards**: Complete test information with actions
- **Course Context**: Course field removed from cards (redundant)

---

## Student Assigned Tests - List View

### View Mode: List View

```
┌──────────────────────────────────────────────────────────────────┐
│ Assigned Tests                                                    │
│ View and take tests assigned by your teachers                    │
├──────────────────────────────────────────────────────────────────┤
│                                                                   │
│ [All] [Not Started] [In Progress] [Completed]                   │
│                                                                   │
│ [By Course] [List View]              🔍 Search assigned tests... │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │ Algebra Quiz Chapter 3                    [Not Started]    │   │
│ │ Practice problems for polynomial equations                 │   │
│ │                                                             │   │
│ │ Course: Advanced Mathematics                               │   │
│ │ Class: 10-A       Teacher: John Smith                      │   │
│ │ Questions: 15     Est. Time: 15 min                        │   │
│ │                                                             │   │
│ │ [Polynomials] [Equations] [Factoring]                      │   │
│ │                                                             │   │
│ │                                         [▶ Start Test]     │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
│ ┌───────────────────────────────────────────────────────────┐   │
│ │ Physics Lab: Motion                      [Not Started]     │   │
│ │ Kinematics and velocity concepts                           │   │
│ │                                                             │   │
│ │ Course: Physics                                            │   │
│ │ Class: 10-B       Teacher: Jane Doe                        │   │
│ │ Questions: 10     Est. Time: 10 min                        │   │
│ │                                                             │   │
│ │ [Kinematics] [Velocity] [Acceleration]                     │   │
│ │                                                             │   │
│ │                                         [▶ Start Test]     │   │
│ └───────────────────────────────────────────────────────────┘   │
│                                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### List View Features:
- **Flat List**: All tests in one list (traditional view)
- **Course Field Visible**: Shows course name in each card
- **Course Highlighted**: Course name styled in blue for emphasis
- **Same Filtering**: Status filters and search work as before
- **No Grouping**: Tests ordered by date/status, not grouped

---

## Color Palette

### Status Colors:
- **Not Started**: Blue (#4169E1)
- **In Progress**: Orange (#F97316)
- **Completed**: Green (#22C55E)

### Course Card Gradient:
- **From**: Royal Blue (#4169E1)
- **To**: Purple (#7C3AED)

### Text Colors:
- **Primary**: Default text color
- **Secondary**: Gray (#9CA3AF)
- **Accent**: Blue (#4169E1)

---

## Responsive Behavior

### Desktop (>1024px):
- Course cards show full width with side-by-side statistics
- View toggle buttons inline with filters
- Test cards show all metadata in grid layout

### Tablet (768px - 1024px):
- Course cards stack statistics vertically
- Filters and search remain on same row
- Test cards adjust grid to 2 columns

### Mobile (<768px):
- Course cards show compact statistics
- View toggle buttons stack below filters
- Test cards single column layout
- Back button becomes full width

---

## Animations

### Course Cards:
- **Entrance**: Fade in with slight upward motion (staggered 0.1s)
- **Hover**: Scale up slightly + shadow increase
- **Click**: Quick scale down then navigate

### View Toggle:
- **Button Switch**: Smooth background color transition
- **Icon Rotation**: Subtle icon animation on switch

### Course Detail:
- **Header**: Slide in from right
- **Tests**: Fade in sequence

---

## Accessibility

### Keyboard Navigation:
- Tab through course cards
- Enter/Space to select course
- Escape to go back to course overview

### Screen Reader:
- Course cards announce: "Course: [Name], [X] tests, [Y] not started, [Z] in progress, [W] completed"
- View toggle announces current view mode
- Back button clearly labeled

### Focus Indicators:
- Clear focus rings on all interactive elements
- High contrast for visibility

---

## Error Handling

### No Courses Scenario:
If no teacher has set a course name:
- All tests grouped under "General" course
- Single course card displayed
- Encourages teachers to set course names

### Empty Course:
If a course has no tests (due to filters):
- Shows empty state message
- Suggests changing filters or adding tests

### Failed Load:
- Toast error notification
- Retry button available
- Graceful degradation to cached data
