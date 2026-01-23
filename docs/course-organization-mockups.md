# Course Organization - UI Mockups

## 1. Courses List Page (Empty State)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│  ╔═══════════════════════════════════════════════════════════════════╗     │
│  ║                         My Courses                                 ║     │
│  ║  Organize your practice quizzes by creating courses for           ║     │
│  ║  different subjects.                                               ║     │
│  ║                                                                    ║     │
│  ║  [+ Create Course]                                                 ║     │
│  ╚═══════════════════════════════════════════════════════════════════╝     │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │                                                                   │       │
│  │                          ┌───────┐                                │       │
│  │                          │  📚   │                                │       │
│  │                          └───────┘                                │       │
│  │                                                                   │       │
│  │                    No courses yet                                 │       │
│  │                                                                   │       │
│  │    Create your first course to start organizing your             │       │
│  │    practice quizzes by subject or topic.                         │       │
│  │                                                                   │       │
│  │              [Create Your First Course]                           │       │
│  │                                                                   │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 2. Courses List Page (With Courses)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│  ╔═══════════════════════════════════════════════════════════════════╗     │
│  ║                         My Courses                                 ║     │
│  ║  Organize your practice quizzes by creating courses for           ║     │
│  ║  different subjects.                                               ║     │
│  ║                                                                    ║     │
│  ║  [+ Create Course]                                                 ║     │
│  ╚═══════════════════════════════════════════════════════════════════╝     │
│                                                                             │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐         │
│  │ 📘 Calculus I     │  │ 💻 Data Struct.  │  │ ⚡ Physics 101    │         │
│  │                  │  │                  │  │                  │         │
│  │ Created: Jan 5   │  │ Created: Jan 3   │  │ Created: Jan 1   │         │
│  │                  │  │                  │  │                  │         │
│  │ [Open Course]    │  │ [Open Course]    │  │ [Open Course]    │         │
│  │ [✏️][🗑️]          │  │ [✏️][🗑️]          │  │ [✏️][🗑️]          │         │
│  └──────────────────┘  └──────────────────┘  └──────────────────┘         │
│                                                                             │
│  ┌──────────────────┐  ┌──────────────────┐                               │
│  │ 🧪 Chemistry      │  │ 📊 Statistics    │                               │
│  │                  │  │                  │                               │
│  │ Created: Dec 28  │  │ Created: Dec 25  │                               │
│  │                  │  │                  │                               │
│  │ [Open Course]    │  │ [Open Course]    │                               │
│  │ [✏️][🗑️]          │  │ [✏️][🗑️]          │                               │
│  └──────────────────┘  └──────────────────┘                               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 3. Create Course Modal

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│                     ┌──────────────────────────────┐                        │
│                     │  Create New Course            │                        │
│                     │                              │                        │
│                     │  Give your course a meaningful│                        │
│                     │  name to help organize your  │                        │
│                     │  practice quizzes.           │                        │
│                     │                              │                        │
│                     │  Course Name *               │                        │
│                     │  ┌─────────────────────────┐ │                        │
│                     │  │ e.g., Calculus I, Data  │ │                        │
│                     │  │ Structures, Physics 101 │ │                        │
│                     │  └─────────────────────────┘ │                        │
│                     │  0/200 characters            │                        │
│                     │                              │                        │
│                     │  [Cancel] [Create Course]    │                        │
│                     └──────────────────────────────┘                        │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 4. Course Detail Page

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│  ╔═══════════════════════════════════════════════════════════════════╗     │
│  ║                      Data Structures                               ║     │
│  ║  Create and manage practice quizzes for Data Structures.          ║     │
│  ║                                                                    ║     │
│  ║  [↑ Create Practice Quiz]  [📚 Organize by Course]                ║     │
│  ╚═══════════════════════════════════════════════════════════════════╝     │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ AI Focus for You                               No weak concepts  │       │
│  │ Practice the concepts you need most.                             │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
│  ┌─────────────────────────────────────────────────────┐                   │
│  │ 🔍 Search practice quizzes...                        │                   │
│  └─────────────────────────────────────────────────────┘                   │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ Arrays and Linked Lists Practice          ✓ Ready               │       │
│  │                                                                  │       │
│  │ 20 questions  •  Created: 2026-01-07T21:17:20.499522+00:00     │       │
│  │                                                                  │       │
│  │ [▶ Start Practice] [⬇ Download PDF] [Delete]                   │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ Binary Trees Quiz                          ✓ Ready               │       │
│  │                                                                  │       │
│  │ 15 questions  •  Created: 2026-01-06T18:45:32.123456+00:00     │       │
│  │                                                                  │       │
│  │ [▶ Start Practice] [⬇ Download PDF] [Delete]                   │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ Hash Tables Practice                       ⚠ Processing...       │       │
│  │                                                                  │       │
│  │ 10 questions  •  Created: 2026-01-07T22:03:11.789012+00:00     │       │
│  │                                                                  │       │
│  │ Quiz not ready yet. Please check back soon.                     │       │
│  │                                                                  │       │
│  │ [Delete]                                                         │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ Recent Practice Sessions                           [Refresh]     │       │
│  │                                                                  │       │
│  │ No completed practice sessions yet.                              │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 5. Main Practice Studio (Updated)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│  ╔═══════════════════════════════════════════════════════════════════╗     │
│  ║                      Practice Studio                               ║     │
│  ║  Upload your own materials and build a focused practice session.  ║     │
│  ║                                                                    ║     │
│  ║  [↑ Create Practice Quiz]  [📚 Organize by Course]  ← NEW!        ║     │
│  ╚═══════════════════════════════════════════════════════════════════╝     │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────┐       │
│  │ AI Focus for You                               [Linear Algebra]  │       │
│  │ Practice the concepts you need most.           [Derivatives]     │       │
│  │                                                [Integrals]       │       │
│  └─────────────────────────────────────────────────────────────────┘       │
│                                                                             │
│  ┌─────────────────────────────────────────────────────┐                   │
│  │ 🔍 Search practice quizzes...                        │                   │
│  └─────────────────────────────────────────────────────┘                   │
│                                                                             │
│  [All practice quizzes shown here, regardless of course]                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Color Key

- 📘 Blue Book = Blue-Purple Gradient Icon
- 💻 Laptop = Tech/CS course
- ⚡ Lightning = Physics/Energy course
- 🧪 Test Tube = Chemistry course
- 📊 Chart = Statistics/Math course
- ✓ Checkmark = Ready status (green)
- ⚠ Warning = Processing status (orange)
- ❌ X = Failed status (red)

## Interaction States

### Buttons
```
Normal:    [Create Course]
Hover:     [Create Course] ← slightly elevated
Pressed:   [Create Course] ← slightly depressed
Disabled:  [Create Course] ← grayed out
Loading:   [● Creating...] ← spinner animation
```

### Cards
```
Normal:    ┌──────────────┐
           │ Course Name  │
           └──────────────┘

Hover:     ┌──────────────┐ ← shadow increases
           │ Course Name  │
           └──────────────┘

Selected:  ┌══════════════┐ ← border highlight
           ║ Course Name  ║
           └══════════════┘
```

### Input Fields
```
Empty:     ┌─────────────────────────┐
           │ placeholder text...     │
           └─────────────────────────┘

Focused:   ┌─────────────────────────┐ ← blue border
           │▊text being typed        │
           └─────────────────────────┘

Error:     ┌─────────────────────────┐ ← red border
           │ invalid input           │
           └─────────────────────────┘
           ⚠ Error message here
```

## Animation Sequences

### Card Load Animation
```
Frame 1:   [opacity: 0%, y: 20px]
Frame 2:   [opacity: 50%, y: 10px]  (50ms delay)
Frame 3:   [opacity: 100%, y: 0px]  (100ms delay)
```

### Modal Open Animation
```
Background: fade from transparent to semi-opaque
Modal:      scale from 95% to 100% + fade in
```

### Toast Notification
```
Slide in from top-right
Display for 3 seconds
Fade out and slide up
```
