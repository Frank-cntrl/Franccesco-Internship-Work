# Web Viewer UX Specification

**Task:** #50
**Created:** 2026-02-03
**Status:** Draft - Awaiting Review
**References:**
- Design System: `docs/design/witness-design-system.md`
- Architecture: `docs/architecture/048-web-viewer-auth-design.md`

---

## Overview

Mobile-first, responsive web viewer for trusted contacts to view shared videos. Dark theme, minimal cognitive load.

---

## User Flows

### Flow 1: First-Time Share Claiming

```
Share Link (SMS/Signal) → Landing Page → Register → Verify Email → Claim Share → View Videos
```

### Flow 2: Returning User

```
Share Link → Landing Page → Login → Claim Share → View Videos
```

### Flow 3: Direct Access (Already Claimed)

```
Bookmarked URL → Login (if needed) → Video List → Play Video
```

---

## Screen Specifications

### 1. Share Link Landing

**URL:** `view.witness.app/share/{token}#{inbox_key}`

**Purpose:** Entry point from share link. Extract key from fragment, guide to auth.

```
┌─────────────────────────────────────────┐
│  [Witness Logo]                         │
│                                         │
│         Someone shared                  │
│       video evidence with you           │
│                                         │
│    Sign in to view the shared videos.   │
│    Your connection is encrypted.        │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │         Sign In                 │   │
│   └─────────────────────────────────┘   │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Create Account            │   │
│   └─────────────────────────────────┘   │
│                                         │
│         ─────────────────────           │
│                                         │
│   What is Witness?                      │
│   [Expandable FAQ section]              │
│                                         │
└─────────────────────────────────────────┘
```

**Behavior:**
- Extract `inbox_key` from URL fragment (never sent to server)
- Store key in sessionStorage (encrypted with session-specific key)
- "Sign In" → Login screen with `?next=/share/{token}`
- "Create Account" → Registration screen with `?next=/share/{token}`

**States:**
- Normal: As shown
- Invalid/expired token: "This link is no longer valid. Ask the person who shared it to send a new link."

---

### 2. Registration Screen

**URL:** `view.witness.app/register?next=/share/{token}`

```
┌─────────────────────────────────────────┐
│  ← Back                                 │
│                                         │
│          Create Account                 │
│                                         │
│   Email                                 │
│   ┌─────────────────────────────────┐   │
│   │ you@example.com                 │   │
│   └─────────────────────────────────┘   │
│                                         │
│   Password                              │
│   ┌─────────────────────────────────┐   │
│   │ ••••••••          [Show/Hide]   │   │
│   └─────────────────────────────────┘   │
│   At least 8 characters                 │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Create Account            │   │
│   └─────────────────────────────────┘   │
│                                         │
│   By creating an account, you agree     │
│   to our Terms of Service and           │
│   Privacy Policy.                       │
│                                         │
│   Already have an account? Sign in      │
│                                         │
└─────────────────────────────────────────┘
```

**Validation:**
- Email: Valid format, show error on blur
- Password: Min 8 chars, show strength indicator

**Errors (inline):**
- "Please enter a valid email address"
- "Password must be at least 8 characters"
- "An account with this email already exists. Sign in instead?"

**Success:** → Email Verification screen

---

### 3. Login Screen

**URL:** `view.witness.app/login?next=/share/{token}`

```
┌─────────────────────────────────────────┐
│  ← Back                                 │
│                                         │
│            Sign In                      │
│                                         │
│   Email                                 │
│   ┌─────────────────────────────────┐   │
│   │ you@example.com                 │   │
│   └─────────────────────────────────┘   │
│                                         │
│   Password                              │
│   ┌─────────────────────────────────┐   │
│   │ ••••••••          [Show/Hide]   │   │
│   └─────────────────────────────────┘   │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │          Sign In                │   │
│   └─────────────────────────────────┘   │
│                                         │
│           Forgot password?              │
│                                         │
│   Don't have an account? Create one     │
│                                         │
└─────────────────────────────────────────┘
```

**Errors (below button):**
- "Invalid email or password" (generic for security)
- "Please verify your email first. Resend verification?"
- Rate limited: "Too many attempts. Try again in X minutes."

**Success with ?next:** → Redirect to next URL, then auto-claim share

---

### 4. Email Verification Screen

**URL:** `view.witness.app/verify-email`

```
┌─────────────────────────────────────────┐
│                                         │
│           [Email Icon]                  │
│                                         │
│        Check your email                 │
│                                         │
│   We sent a verification link to:       │
│   you@example.com                       │
│                                         │
│   Click the link in the email to        │
│   verify your account.                  │
│                                         │
│   ─────────────────────────────────     │
│                                         │
│   Didn't receive it?                    │
│   • Check your spam folder              │
│   • Make sure you entered the           │
│     correct email                       │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │    Resend verification email    │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

**After clicking email link:** Auto-login and redirect to original share URL.

---

### 5. Forgot Password Screen

**URL:** `view.witness.app/forgot-password`

```
┌─────────────────────────────────────────┐
│  ← Back                                 │
│                                         │
│        Reset Password                   │
│                                         │
│   Enter your email and we'll send       │
│   you a link to reset your password.    │
│                                         │
│   Email                                 │
│   ┌─────────────────────────────────┐   │
│   │ you@example.com                 │   │
│   └─────────────────────────────────┘   │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Send Reset Link           │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

**After submit (always show, even if email not found):**

```
┌─────────────────────────────────────────┐
│                                         │
│           [Email Icon]                  │
│                                         │
│        Check your email                 │
│                                         │
│   If an account exists for              │
│   you@example.com, we sent a            │
│   password reset link.                  │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Back to Sign In           │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

---

### 6. Reset Password Screen

**URL:** `view.witness.app/reset-password?token={token}`

```
┌─────────────────────────────────────────┐
│                                         │
│       Create New Password               │
│                                         │
│   New Password                          │
│   ┌─────────────────────────────────┐   │
│   │ ••••••••          [Show/Hide]   │   │
│   └─────────────────────────────────┘   │
│   At least 8 characters                 │
│                                         │
│   Confirm Password                      │
│   ┌─────────────────────────────────┐   │
│   │ ••••••••          [Show/Hide]   │   │
│   └─────────────────────────────────┘   │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Reset Password            │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

**Errors:**
- "Passwords don't match"
- "Link expired. Request a new reset link."

**Success:** → Login screen with "Password updated. Sign in with your new password."

---

### 7. Shares List (Main View)

**URL:** `view.witness.app/shares`

```
┌─────────────────────────────────────────┐
│  Witness                    [Account ▼] │
├─────────────────────────────────────────┤
│                                         │
│         Shared With You                 │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  [Avatar]  Alice Smith            │  │
│  │            3 videos • Shared today│  │
│  │                              [→]  │  │
│  └───────────────────────────────────┘  │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  [Avatar]  Mom                    │  │
│  │            7 videos • Jan 15      │  │
│  │                              [→]  │  │
│  └───────────────────────────────────┘  │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  [Avatar]  John D.                │  │
│  │            1 video • Dec 3        │  │
│  │                              [→]  │  │
│  └───────────────────────────────────┘  │
│                                         │
└─────────────────────────────────────────┘
```

**Empty State:**

```
┌─────────────────────────────────────────┐
│                                         │
│          [Empty folder icon]            │
│                                         │
│      No videos shared with you          │
│                                         │
│   When someone shares videos with       │
│   you, they'll appear here.             │
│                                         │
└─────────────────────────────────────────┘
```

**Account Menu:**
- Sign out
- (Future: Account settings)

---

### 8. Sharer Detail (Video List)

**URL:** `view.witness.app/shares/{inbox_id}`

```
┌─────────────────────────────────────────┐
│  ← Back                  [Account ▼]    │
├─────────────────────────────────────────┤
│                                         │
│        Videos from Alice                │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  ┌─────────────┐                  │  │
│  │  │  [Thumb]    │  Today, 2:34 PM  │  │
│  │  │   [▶]       │  1:27 duration   │  │
│  │  └─────────────┘                  │  │
│  └───────────────────────────────────┘  │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  ┌─────────────┐                  │  │
│  │  │  [Thumb]    │  Today, 1:15 PM  │  │
│  │  │   [▶]       │  3:42 duration   │  │
│  │  └─────────────┘                  │  │
│  └───────────────────────────────────┘  │
│                                         │
│  ┌───────────────────────────────────┐  │
│  │  ┌─────────────┐                  │  │
│  │  │  [Thumb]    │  Yesterday       │  │
│  │  │   [▶]       │  0:45 duration   │  │
│  │  └─────────────┘                  │  │
│  └───────────────────────────────────┘  │
│                                         │
└─────────────────────────────────────────┘
```

**Notes:**
- Sharer display name from decrypted video metadata (not server)
- Thumbnails: Generate from first frame client-side, or show placeholder
- Duration: From video metadata

---

### 9. Video Player

**URL:** `view.witness.app/shares/{inbox_id}/video/{video_id}`

```
┌─────────────────────────────────────────┐
│  ← Back                                 │
├─────────────────────────────────────────┤
│                                         │
│  ┌───────────────────────────────────┐  │
│  │                                   │  │
│  │                                   │  │
│  │                                   │  │
│  │           [Video Area]            │  │
│  │                                   │  │
│  │                                   │  │
│  │                                   │  │
│  │     [▶]              [⛶]         │  │
│  │  ───●────────────────────  1:27  │  │
│  └───────────────────────────────────┘  │
│                                         │
│   Today, 2:34 PM                        │
│   Duration: 1 minute 27 seconds         │
│                                         │
└─────────────────────────────────────────┘
```

**Loading State (while decrypting):**

```
┌───────────────────────────────────────┐
│                                       │
│         [Decryption spinner]          │
│                                       │
│        Decrypting video...            │
│        ████████░░░░░░░░  47%          │
│                                       │
└───────────────────────────────────────┘
```

**Controls:**
- Play/Pause: Click video or button
- Seek: Drag progress bar
- Fullscreen: Button or double-tap
- Volume: Show on hover (desktop)

---

### 10. Error States

#### Network Error

```
┌─────────────────────────────────────────┐
│                                         │
│           [Wifi-off icon]               │
│                                         │
│        Connection problem               │
│                                         │
│   Couldn't load the video. Check your   │
│   internet connection and try again.    │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │           Try Again             │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

#### Video Unavailable (Revoked)

```
┌─────────────────────────────────────────┐
│                                         │
│           [Lock icon]                   │
│                                         │
│       Video no longer available         │
│                                         │
│   The person who shared this video      │
│   has removed your access.              │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │       Back to Videos            │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

#### Wrong Email for Share

```
┌─────────────────────────────────────────┐
│                                         │
│           [Alert icon]                  │
│                                         │
│      This share is for someone else     │
│                                         │
│   This video was shared with a          │
│   different email address.              │
│                                         │
│   Signed in as: you@example.com         │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │    Sign in with different       │   │
│   │         account                 │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

#### Session Expired

```
┌─────────────────────────────────────────┐
│                                         │
│           [Clock icon]                  │
│                                         │
│        Session expired                  │
│                                         │
│   For your security, please sign        │
│   in again.                             │
│                                         │
│   ┌─────────────────────────────────┐   │
│   │          Sign In                │   │
│   └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

---

## Responsive Breakpoints

| Breakpoint | Width | Layout Changes |
|------------|-------|----------------|
| Mobile | <768px | Single column, full-width cards, bottom sticky controls |
| Tablet | 768-1024px | Cards with margin, larger tap targets, side-by-side optional |
| Desktop | >1024px | Centered content (max-width 600px for auth, 800px for video list), header nav |

---

## Component Inventory

| Component | Usage |
|-----------|-------|
| Logo | Header, landing page |
| Button (Primary) | CTAs: Sign In, Create Account, Submit |
| Button (Secondary) | Back, Cancel, alternative actions |
| Button (Text) | Links: Forgot password, Sign in instead |
| Text Input | Email, password |
| Password Input | Password with show/hide toggle |
| Card | Share cards, video cards |
| Avatar | Sharer initials (no photos stored) |
| Spinner | Loading states |
| Progress Bar | Video decryption progress |
| Video Player | HTML5 video with custom controls |
| Empty State | No videos message |
| Error State | Network, auth, access errors |

---

## Accessibility Requirements

- All interactive elements focusable via Tab
- Visible focus indicators (2px Witness Red outline)
- Form labels associated with inputs
- Error messages announced to screen readers
- Video player keyboard controls (space for play/pause, arrows for seek)
- Color contrast: 4.5:1 minimum
- Respect `prefers-reduced-motion`

---

## Security UX Notes

- Never show which email was used to claim a share (privacy)
- Password reset always says "if account exists" (no enumeration)
- Session timeout: 15 min idle → re-auth required
- Clear keys from memory on sign out
- Show "encrypted connection" indicator on landing

---

## Success Criteria

- [x] All screens specified with wireframes
- [x] All states documented (loading, empty, error)
- [x] Responsive breakpoints defined
- [x] Component inventory complete
- [x] Accessibility requirements documented
- [ ] Reviewed and approved by the team

---

## Definition of Done

Wireframes complete, approved, ready to hand off to #55 Web Viewer Frontend implementation.
