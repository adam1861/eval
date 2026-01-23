# Course Organization Feature - Visual Mockups

This document shows what the Course Organization feature looks like when properly configured.

## 1. Practice Page (Before Organizing)

**URL**: `/student/practice`

```
╔══════════════════════════════════════════════════════════════╗
║  Dashboard  Assigned Tests  [Practice]  Reports  ...    Logout║
╠══════════════════════════════════════════════════════════════╣
║                                                                ║
║          Practice Studio                                       ║
║          Upload your own materials and build a focused         ║
║          practice session.                                     ║
║                                                                ║
║   [📤 Create Practice Quiz]    [📚 Organize by Course]         ║
║                                                                ║
╟────────────────────────────────────────────────────────────────╢
║  AI Focus for You                                              ║
║  Practice the concepts you need most.                          ║
║                                                                ║
║  [Loops] [Functions] [Arrays]                                  ║
╟────────────────────────────────────────────────────────────────╢
║  🔍 Search practice quizzes...                                 ║
╟────────────────────────────────────────────────────────────────╢
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Calculus Practice    ✅ Ready                         │   ║
║  │  20 questions  Created: 2026-01-02T21:17:20.499522+00  │   ║
║  │                                                        │   ║
║  │  [▶ Start Practice]  [⬇ Download PDF]  [Delete]       │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Physics Quiz         ✅ Ready                         │   ║
║  │  15 questions  Created: 2026-01-01T10:30:15.123456+00  │   ║
║  │                                                        │   ║
║  │  [▶ Start Practice]  [⬇ Download PDF]  [Delete]       │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Key Feature**: The "Organize by Course" button is the gateway to the new feature!

---

## 2. Courses Page (List View)

**URL**: `/student/practice/courses`

**Accessed by**: Clicking "Organize by Course" button

```
╔══════════════════════════════════════════════════════════════╗
║  Dashboard  Assigned Tests  [Practice]  Reports  ...    Logout║
╠══════════════════════════════════════════════════════════════╣
║                                                                ║
║          My Courses                                            ║
║          Organize your practice quizzes by creating courses    ║
║          for different subjects.                               ║
║                                                                ║
║          [➕ Create Course]                                     ║
║                                                                ║
╟────────────────────────────────────────────────────────────────╢
║                                                                ║
║  ┌─────────────────┐  ┌─────────────────┐  ┌────────────────┐║
║  │ 📚              │  │ 📚              │  │ 📚             │║
║  │ Mathematics     │  │ Physics         │  │ Programming    │║
║  │                 │  │                 │  │                │║
║  │ Created:        │  │ Created:        │  │ Created:       │║
║  │ Jan 10, 2026    │  │ Jan 09, 2026    │  │ Jan 08, 2026   │║
║  │                 │  │                 │  │                │║
║  │ [Open Course]   │  │ [Open Course]   │  │ [Open Course]  │║
║  │ [✏️] [🗑️]       │  │ [✏️] [🗑️]       │  │ [✏️] [🗑️]      │║
║  └─────────────────┘  └─────────────────┘  └────────────────┘║
║                                                                ║
║  ┌─────────────────┐  ┌─────────────────┐                     ║
║  │ 📚              │  │ 📚              │                     ║
║  │ Chemistry       │  │ Biology         │                     ║
║  │                 │  │                 │                     ║
║  │ Created:        │  │ Created:        │                     ║
║  │ Jan 07, 2026    │  │ Jan 06, 2026    │                     ║
║  │                 │  │                 │                     ║
║  │ [Open Course]   │  │ [Open Course]   │                     ║
║  │ [✏️] [🗑️]       │  │ [✏️] [🗑️]       │                     ║
║  └─────────────────┘  └─────────────────┘                     ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Grid layout (3 columns on desktop, 2 on tablet, 1 on mobile)
- Gradient icons (blue to purple)
- Edit and Delete buttons on each course
- "Open Course" button navigates to course detail

---

## 3. Create Course Modal

**Triggered by**: Clicking "Create Course" button

```
╔══════════════════════════════════════════════════════════════╗
║                        [X]                                     ║
║                                                                ║
║     Create New Course                                          ║
║     ─────────────────                                          ║
║                                                                ║
║     Give your course a meaningful name to help organize        ║
║     your practice quizzes.                                     ║
║                                                                ║
║     Course Name *                                              ║
║     ┌────────────────────────────────────────────────────┐    ║
║     │ e.g., Calculus I, Data Structures, Physics 101    │    ║
║     └────────────────────────────────────────────────────┘    ║
║     0/200 characters                                           ║
║                                                                ║
║                                                                ║
║                              [Cancel]  [Create Course]         ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Character counter (0-200)
- Auto-focus on input field
- Validation: Name required, max 200 chars
- Toast notification on success/error

---

## 4. Empty State (No Courses Yet)

**When**: First time accessing Courses page

```
╔══════════════════════════════════════════════════════════════╗
║  Dashboard  Assigned Tests  [Practice]  Reports  ...    Logout║
╠══════════════════════════════════════════════════════════════╣
║                                                                ║
║          My Courses                                            ║
║          Organize your practice quizzes by creating courses    ║
║          for different subjects.                               ║
║                                                                ║
║          [➕ Create Course]                                     ║
║                                                                ║
╟────────────────────────────────────────────────────────────────╢
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │                                                        │   ║
║  │                       📚                               │   ║
║  │                                                        │   ║
║  │              No courses yet                            │   ║
║  │                                                        │   ║
║  │    Create your first course to start organizing       │   ║
║  │    your practice quizzes by subject or topic.          │   ║
║  │                                                        │   ║
║  │         [➕ Create Your First Course]                   │   ║
║  │                                                        │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Centered empty state with icon
- Clear call-to-action
- Friendly, encouraging message

---

## 5. Course Detail Page

**URL**: `/student/practice/courses/[uuid]`

**Accessed by**: Clicking "Open Course" on any course card

```
╔══════════════════════════════════════════════════════════════╗
║  Dashboard  Assigned Tests  [Practice]  Reports  ...    Logout║
╠══════════════════════════════════════════════════════════════╣
║                                                                ║
║          Mathematics                                           ║
║          Create and manage practice quizzes for Mathematics.   ║
║                                                                ║
║   [📤 Create Practice Quiz]    [📚 Back to Courses]            ║
║                                                                ║
╟────────────────────────────────────────────────────────────────╢
║  AI Focus for You                                              ║
║  Practice the concepts you need most.                          ║
║                                                                ║
║  [Derivatives] [Integrals] [Limits]                            ║
╟────────────────────────────────────────────────────────────────╢
║  🔍 Search practice quizzes...                                 ║
╟────────────────────────────────────────────────────────────────╢
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Calculus Ch1-3    ✅ Ready                            │   ║
║  │  20 questions  Created: 2026-01-10T15:22:10.499522+00  │   ║
║  │                                                        │   ║
║  │  [▶ Start Practice]  [⬇ Download PDF]  [Delete]       │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Derivatives Quiz  ✅ Ready                            │   ║
║  │  15 questions  Created: 2026-01-08T10:15:30.123456+00  │   ║
║  │                                                        │   ║
║  │  [▶ Start Practice]  [⬇ Download PDF]  [Delete]       │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Integrals Practice  🔄 Processing                     │   ║
║  │  25 questions  Created: 2026-01-10T16:00:00.000000+00  │   ║
║  │                                                        │   ║
║  │  Quiz not ready yet. Please check back soon.          │   ║
║  │  [Processing...] [Delete]                             │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
╟────────────────────────────────────────────────────────────────╢
║  Recent Practice Sessions                        [Refresh]     ║
║                                                                ║
║  ┌────────────────────────────────────────────────────────┐   ║
║  │  Calculus Ch1-3                              85%       │   ║
║  │  20 questions - 15 mins                   Jan 10, 2026 │   ║
║  │                                                        │   ║
║  │  [Derivatives ✓] [Limits ✓] [Integrals ✗]             │   ║
║  │  [Retry weak concepts]                                 │   ║
║  └────────────────────────────────────────────────────────┘   ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Key Features**:
- Shows only quizzes in THIS course
- Course name in hero section
- "Create Practice Quiz" button creates quiz IN this course
- Search bar filters within course
- Practice history for this course
- All features from main practice page, but scoped to course

---

## 6. Loading States

**While fetching courses**:

```
╔══════════════════════════════════════════════════════════════╗
║                                                                ║
║  ┌─────────────────┐  ┌─────────────────┐  ┌────────────────┐║
║  │ ▮▮▮▮▮▮▮▮        │  │ ▮▮▮▮▮▮▮▮        │  │ ▮▮▮▮▮▮▮▮       │║
║  │ ▮▮▮▮            │  │ ▮▮▮▮            │  │ ▮▮▮▮           │║
║  │                 │  │                 │  │                │║
║  │ (animating...)  │  │ (animating...)  │  │ (animating...)  │║
║  └─────────────────┘  └─────────────────┘  └────────────────┘║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Skeleton loading cards
- Smooth pulsing animation
- Maintains layout structure

---

## 7. Edit Course Modal

**Triggered by**: Clicking edit (✏️) button on course card

```
╔══════════════════════════════════════════════════════════════╗
║                        [X]                                     ║
║                                                                ║
║     Edit Course                                                ║
║     ────────────                                               ║
║                                                                ║
║     Update the course name.                                    ║
║                                                                ║
║     Course Name *                                              ║
║     ┌────────────────────────────────────────────────────┐    ║
║     │ Mathematics                                        │    ║
║     └────────────────────────────────────────────────────┘    ║
║     11/200 characters                                          ║
║                                                                ║
║                                                                ║
║                              [Cancel]  [Save Changes]          ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Pre-filled with current course name
- Same validation as create
- Toast notification on success

---

## 8. Delete Confirmation

**Triggered by**: Clicking delete (🗑️) button on course card

```
╔══════════════════════════════════════════════════════════════╗
║                                                                ║
║     Browser native confirm dialog:                             ║
║                                                                ║
║     Delete "Mathematics"?                                      ║
║     Quizzes in this course will not be deleted.                ║
║                                                                ║
║                                  [Cancel]  [OK]                ║
║                                                                ║
╚══════════════════════════════════════════════════════════════╝
```

**Features**:
- Native browser confirmation
- Clear message about quiz preservation
- Course removed from list on confirmation

---

## 9. Toast Notifications

**Success (Green)**:
```
┌────────────────────────────────┐
│ ✅ Course created successfully │
└────────────────────────────────┘
```

**Error (Red)**:
```
┌────────────────────────────────┐
│ ❌ Failed to create course     │
└────────────────────────────────┘
```

**Features**:
- Auto-dismiss after 3 seconds
- Positioned at top-right of screen
- Slide-in animation
- Color-coded by type

---

## 10. Responsive Design

**Desktop (1200px+)**:
- 3-column grid for course cards
- Full navigation bar
- Side-by-side buttons

**Tablet (768px - 1199px)**:
- 2-column grid for course cards
- Compact navigation
- Stacked buttons on some views

**Mobile (< 768px)**:
- 1-column layout (full width cards)
- Hamburger menu navigation
- Full-width buttons
- Touch-friendly spacing

---

## 11. Animations

**Card Entrance**:
- Fade in from bottom (opacity 0 → 1)
- Slide up (y: 20px → 0)
- Staggered delay (0.05s per card)

**Hover Effects**:
- Cards: Subtle lift and shadow
- Buttons: Color brightness increase
- Icons: Scale up slightly

**Loading**:
- Skeleton cards: Pulsing shimmer effect
- Processing status: Rotating spinner icon

---

## Color Palette

**Primary Blue**: `#4169E1` (Royal Blue)
**Secondary Purple**: `#7C3AED` (Purple)
**Success Green**: `#22C55E` (Emerald)
**Warning Orange**: `#F97316` (Orange)
**Error Red**: `#EF4444` (Red)
**Text Primary**: `#0F172A` (Slate)
**Text Secondary**: `#9CA3AF` (Gray)
**Background**: `#FFFFFF` (White)
**Glass Effect**: `#E3EBFF` with transparency

**Gradients**:
- Course icon: `from-[#4169E1] to-[#7C3AED]` (blue to purple)
- Backgrounds: Soft purple tints

---

## Accessibility

**Keyboard Navigation**:
- Tab through all interactive elements
- Enter to activate buttons
- Escape to close modals

**Screen Readers**:
- ARIA labels on all buttons
- Role attributes on custom components
- Alt text on icons (via lucide-react)

**Focus States**:
- Visible focus rings on all focusable elements
- High contrast focus indicators
- Skip to content links (future enhancement)

---

## Summary

The Course Organization feature provides:

✅ **Clean, Modern UI** - Consistent with EFAIX design system
✅ **Responsive Design** - Works on all devices
✅ **Smooth Animations** - Polished user experience
✅ **Clear Navigation** - Intuitive flow between pages
✅ **Loading States** - Never shows blank screens
✅ **Error Handling** - Helpful error messages
✅ **Accessibility** - Keyboard and screen reader support

All that's needed is to enable RLS on the database and the feature will be fully functional!
