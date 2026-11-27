# BYSTANDER DESIGN SYSTEM
**Canonical Design Documentation**

**Version:** 1.0
**Last Updated:** 2026-03-20
**Status:** Active — Single source of truth
**Scope:** All platforms (iOS, Android, Web)

> This document consolidates all design specifications from the Witness-to-Bystander transition. It supersedes STYLE-GUIDE.md, witness-design-system.md, and all historical design documents. When in doubt, this document is authoritative.

---

## 1. BRAND OVERVIEW

### 1.1 Product Identity

**Name:** Bystander
**URL:** bystander.video
**Wordmark:** Lowercase "bystander" in sans-serif (Oswald-style, heavy weight)
**Tagline:** "Record · Share · Prove · Protect"

**Mission:** Help people capture and preserve the truth, so justice has a fair chance.

**Vision:** A world where truth can't be erased, and justice doesn't depend on who has power in the moment.

### 1.2 Brand Positioning

Bystander is the civic documentation tool for vulnerable communities. It turns a phone into a forensic documentation device that creates independent, verifiable evidence. The core promise: when you hit record, your footage is already safe.

**Key positioning:**
- Lead framing: Footage survival — "Your video uploads while you record. Not after."
- Secondary framing: Family alerting — trusted contacts know where you are in real time
- Differentiator: Cryptographic proof of origin and tamper detection (C2PA signing)

**Not:** A traditional security app. Not surveillance. Not anti-institutional framing.
**Is:** An accountability tool. Evidence preservation. A third-party witness.

### 1.3 Aesthetic Direction: Documentary Realism

The design philosophy is **Documentary Realism**. Almost no color until you press record. The interface is serious, premium, and sparse — like a professional video documentation tool.

**Core aesthetic principles:**
- Premium over cheap (every pixel reinforces trust)
- Calm over alarming (serious but not panic-inducing)
- Restrained over decorative (only what serves under stress)
- Dark by default (focused, works in low light, conveys gravity)
- Red only for action (recording, destructive, urgent)

**Brand accent color (#14B8A6 teal) appears in marketing materials ONLY.** It does NOT appear in the app. The app has no accent color — only functional signal colors.

---

## 2. DESIGN PHILOSOPHY

### 2.1 Core Principles

1. **Color is never decorative.** If it has color, it has meaning. Every color conveys evidence state.

2. **No accent color in the app.** Only status/signal colors: red (recording/destructive), amber (in transit/caution), green (secured/safe).

3. **Color temperature = evidence state.** Recording = hot (red) → in transit = amber (warming) → secured = cool (green).

4. **Under stress, visual beats text.** Don't explain — show. Use color, motion, haptics over lengthy messages.

5. **No confirmation dialogs during recording.** Remove friction at the moment of capture.

6. **Monospace for anything the user must type or verify.** Recovery codes, PINs, timestamps, timers, technical data.

7. **User-facing text says "videos" not "recordings."** "Recording" describes the active capture state only. Otherwise, say "videos."

8. **Dark theme, always.** No light mode in the app. Marketing materials use light theme.

### 2.2 Safety-Critical Design Decisions

These are non-negotiable and must be implemented exactly as specified:

- **Recording red is #EF4444** (signal-recording). Not #DC2626 (signal-recording-dark, reserved for darker variants).
- **Stop button requires 1-second hold** to prevent accidental interruption during recording.
- **No auto-consent mechanisms.** Recovery code, PIN, permissions all require explicit user action.
- **Recording indicator remains visible** even if other UI minimizes. Red bar stays at top during capture.
- **"Not recording" badge appears on upload** as redundant safety signal (primary signal: absence of red).

---

## 3. COLOR SYSTEM

### 3.1 App Mode (Dark Theme) — Design Tokens

The app uses a warm stone palette (Tailwind Stone scale variants) with NO accent color.

#### Backgrounds
```css
--bg: #0C0A09;              /* Primary app background — near-black, warm undertone */
--surface: #1C1917;         /* Card/elevated surfaces — one step lighter */
--elevated: #292524;        /* Higher elevation (modals, dropdowns) */
```

#### Text Colors
```css
--text-1: #FAFAF9;          /* Primary text (near-white) — highest contrast */
--text-2: #A8A29E;          /* Secondary text — labels, descriptions */
--text-3: #78716C;          /* Tertiary text — disabled states, hints */
```

#### Borders & Dividers
```css
--border: #44403C;          /* Primary border — visible but subtle */
--border-subtle: #292524;   /* Subtle divider — uses elevated surface color */
```

#### Signal Colors (Functional Only)
```css
--rec: #EF4444;             /* RECORDING — destructive actions. Only during active capture. */
--rec-dark: #DC2626;        /* Darker recording variant — pressed state, secondary UI */
--rec-glow: rgba(239,68,68,0.35);  /* Recording glow effect — ambient light, pulsing effects */

--secured: #10B981;         /* Evidence secured (off-device) — success/confirmed state */
--secured-dim: rgba(16,185,129,0.15);  /* Subtle background tint for secure context */

--warning: #F59E0B;         /* In-transit / uploading / caution */
--warning-dim: rgba(245,158,11,0.15);  /* Subtle background tint for warning context */
```

### 3.2 Marketing Mode (Light Theme) — Tokens

Marketing materials (bystander-one-pager.html) use a clean, editorial light theme.

```css
/* Light theme — marketing only */
--primary: #0C0A09;         /* Primary text — dark charcoal */
--body: #57534E;            /* Body text — warm gray */
--tertiary: #78716C;        /* Tertiary — light gray */
--red: #DC2626;             /* Action red — recording/CTA */
--rule: #D6D3D1;            /* Divider — light stone */
--bg: #FFFFFF;              /* White background */
--warm: #F6F3EE;            /* Warm accent background — editorial use */
```

**Brand accent teal (#14B8A6)** appears in marketing materials for visual interest and brand recognition. It does NOT appear in the app.

### 3.3 Color Usage Rules

| Token | Usage | When to Use |
|-------|-------|------------|
| `--rec` (#EF4444) | Recording indicator, stop button, destructive actions | Only during active recording or on destructive CTAs |
| `--rec-dark` (#DC2626) | Darker recording variant | Pressed states, glow backgrounds, secondary recording UI |
| `--rec-glow` | Pulsing glow, ambient light effects | Recording state animations, red bar pulsing |
| `--secured` (#10B981) | Video secured, upload complete, success states | Status dots, completion badges, green confirmations |
| `--warning` (#F59E0B) | Upload in progress, caution, warning states | Progress bar during upload, amber badges, attention states |
| `--text-1`, `--text-2`, `--text-3` | All text hierarchy | Based on importance and contrast needs |

### 3.4 Light Mode Decision (Marketing vs. App)

**App:** Dark only. Dark theme is core to the product identity and supports users in low-light scenarios (police encounters, protests at night).

**Marketing:** Light theme. Clean, editorial, accessible for desktop reading. Uses teal accent for visual interest.

**Decision rationale:** Marketing aims to convince. App aims to function under stress. Different media, different tools.

---

## 4. TYPOGRAPHY

### 4.1 Typeface Selection

| Role | Typeface | Fallback | Usage |
|------|----------|----------|-------|
| **Display** | Literata | Georgia, serif | Headlines, titles, documentary tone. 16pt+ weight. Trust and authority. |
| **Body/UI** | DM Sans | -apple-system, system-ui, sans-serif | All body text, buttons, UI. Clean and readable. Modern. |
| **Monospace** | JetBrains Mono | SF Mono, Fira Code, monospace | Recovery codes, PINs, timestamps, technical text. Anything user must type or verify. |

### 4.2 Type Scale

| Style | Size | Weight | Line Height | Usage |
|-------|------|--------|-------------|-------|
| **Display Large** | 48px / 3rem | Literata 500-600 | 1.1 | Hero headlines (onboarding, marketing) |
| **Display** | 36px / 2.25rem | Literata 400 | 1.2 | Section headers, screen titles |
| **Headline** | 24px / 1.5rem | DM Sans 600 | 1.3 | Card titles, screen headers |
| **Title** | 20px / 1.25rem | DM Sans 500 | 1.4 | Subsections, labels |
| **Body Large** | 18px / 1.125rem | DM Sans 400 | 1.5 | Lead paragraphs, important context |
| **Body** | 16px / 1rem | DM Sans 400 | 1.5 | Primary content — **MINIMUM for mobile readability** |
| **Body Small** | 14px / 0.875rem | DM Sans 400 | 1.5 | Secondary content, metadata |
| **Caption** | 12px / 0.75rem | DM Sans 500 | 1.4 | Labels, timestamps, hints |
| **Overline** | 11px / 0.6875rem | DM Sans 600 | 1.3 | Category labels (UPPERCASE), section headers |
| **Mono** | 14px / 0.875rem | JetBrains Mono 400 | 1.5 | Recovery codes, PINs, technical text |
| **Mono Small** | 12px / 0.75rem | JetBrains Mono 400 | 1.4 | Timestamps, codes in tight UI |

### 4.3 Typography Rules

1. **Minimum body text: 16px.** Readable under stress, in bright sunlight, on shaky hands.
2. **No thin weights (<400).** Must be visible under adverse conditions.
3. **High contrast always.** Meet WCAG AAA (7:1 ratio minimum) on all text.
4. **Literata for trust.** Serif headlines convey authority and seriousness.
5. **DM Sans for clarity.** Sans-serif for instructions, actions, UI.
6. **Monospace for verification.** If user must read or type it, use monospace.
7. **Line height 1.5+ for body.** Generous line spacing improves readability.
8. **No decorative styling.** No all-caps body text. Caps for labels/overlines only.

---

## 5. SPACING & LAYOUT

### 5.1 Spacing System

Base unit: **4px** (divisible by all platforms)

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | 4px | Tight spacing, icon gaps, minor separations |
| `--space-2` | 8px | Related elements, small gaps |
| `--space-3` | 12px | Component internal padding |
| `--space-4` | 16px | Standard padding, default gaps |
| `--space-5` | 20px | Card padding, form spacing |
| `--space-6` | 24px | Section gaps, screen edges |
| `--space-8` | 32px | Major spacing, section breaks |
| `--space-10` | 40px | Screen edge padding (mobile) |
| `--space-12` | 48px | Large gaps, major section separators |
| `--space-16` | 64px | Hero spacing, full-screen sections |

### 5.2 Touch Targets

**Mobile:**
- Minimum: 44px × 44px (Apple HIG)
- Standard: 48px × 48px
- Large (record button): 96dp / 130px minimum
- Dense UI (tabs): 48px height minimum

**Desktop:**
- Minimum: 32px × 32px
- Standard: 40px × 40px
- Hover states required

**Record Button (special):** 96dp / 130px diameter on mobile. Always centered, always tappable.

### 5.3 Responsive Breakpoints

| Breakpoint | Width | Layout | Notes |
|-----------|-------|--------|-------|
| Mobile | <768px | Single column, bottom nav, full-bleed | Primary target (iOS/Android) |
| Tablet | 768-1024px | Two columns optional, side nav possible | Secondary target |
| Desktop | >1024px | Sidebar + content, max-width containers | Web viewer, admin portals |

### 5.4 Safe Areas & Notches

**iOS:**
- Safe area insets for notch/Dynamic Island
- Home indicator space at bottom (44px minimum)
- Navigation bar spacing above tab bar

**Android:**
- Status bar (24dp)
- Gesture navigation bar (48dp bottom)
- Respect system gesture areas (edge swipe)

---

## 6. COMPONENTS

### 6.1 Buttons

#### Primary Button
```
Background: --text-1 (#FAFAF9) — near-white, inverted from background
Text: --text-inverse (#0C0A09) — dark on light
Padding: 12px 24px (space-3 space-6)
Height: 48px minimum
Border radius: 8px (--radius-md)
Font: DM Sans 500, 16px
States:
  - Default: Solid
  - Hover: Slight opacity change or background shift
  - Pressed: Darker shade or scale
  - Disabled: 50% opacity
  - Loading: Spinner inside or after text
```

**When to use:** Primary calls to action (Sign in, Record, Submit, Confirm).

#### Secondary Button
```
Background: transparent
Border: 1px solid --border (#44403C)
Text: --text-1 (#FAFAF9)
Padding: 12px 24px (space-3 space-6)
Height: 48px minimum
Border radius: 8px
States:
  - Default: Border visible
  - Hover: Background --elevated (#292524)
  - Pressed: Border --border-subtle
  - Disabled: 50% opacity
```

**When to use:** Secondary actions (Cancel, Back, Skip).

#### Text Button / Ghost Button
```
Background: transparent
Text: --text-2 (#A8A29E) or --text-1 for links
Padding: 8px 12px (space-2 space-3)
Border: none
Font: DM Sans 400, 16px
States:
  - Default: Text color
  - Hover: Underline, --text-1
  - Pressed: Darker shade
  - Disabled: 50% opacity
```

**When to use:** Tertiary actions, links (Forgot password, Learn more, Dismiss).

#### Danger Button
```
Background: transparent
Border: 1px solid rgba(239,68,68,0.3) [--rec at 30% opacity]
Text: --rec (#EF4444)
Padding: 12px 24px (space-3 space-6)
Height: 48px minimum
Border radius: 8px
States:
  - Hover: Background rgba(239,68,68,0.1)
  - Pressed: Border --rec solid
  - Disabled: 50% opacity
```

**When to use:** Destructive actions (Delete, Revoke, Sign out).

### 6.2 Record Button (Special Component)

**Safety-critical component.** Implement exactly as shown.

#### States

**Ready (Idle)**
```
Size: 96dp / 130px diameter
Background: --rec (#EF4444)
Border: 4px solid rgba(255,255,255,0.08)
Glow: Subtle radial shadow
Content: White filled circle (standard record icon)
Tap target: Full button size
Animation: None
Haptic feedback: None until tap
Behavior: Tappable to start recording
```

**Recording**
```
Background: --rec-dark (#DC2626)
Border: 4px pulsing glow (--rec-glow)
Content: White square (stop icon)
Animation:
  - Pulsing glow effect (0.8s, ease-in-out, infinite)
  - Glow expands and contracts
Haptic feedback:
  - Light tap on start
  - Accelerating ticks during hold
  - Strong thud on completion (1-second hold)
Hold interaction:
  - White ring fills clockwise over 1 second
  - Early release: ring resets, recording continues
  - Full hold (1s): recording stops
```

**Uploading**
```
Background: --elevated (#292524)
Border: 4px solid --border (#44403C)
Progress ring:
  - Circular progress indicator around button
  - --secured color (#10B981) for progress arc
  - Background track: --border
Content: Filled or animated state indicator
Behavior: Tappable to return to ready (upload continues in background)
```

**Secured**
```
Background: Pulsing one-shot animation (--secured color)
Border: 4px solid --secured
Content: Checkmark icon
Duration: Pulse for ~1 second, then fade
Behavior: Returns to ready after animation
```

### 6.3 Input Fields

#### Text Input
```
Background: --elevated (#292524)
Border: 1px solid --border (#44403C)
Border radius: 8px (--radius-md)
Padding: 12px 16px (space-3 space-4)
Height: 48px
Font: DM Sans 400, 16px
Label: Above field, Caption style
Placeholder: --text-3 (#78716C)
States:
  - Default: Visible border
  - Focused: Border --text-primary, no outline change
  - Error: Border --rec (#EF4444), helper text --rec
  - Disabled: 50% opacity
  - Filled: --text-primary color
```

**Rules:**
- Always 48px minimum height (touch target)
- Label always visible (not as placeholder)
- Error text below field, 12px Caption style
- Show/hide button for password inputs

#### PIN Input
```
Special rendering for PIN entry screens:
- Dots only (no text visible)
- Each digit represented as filled dot
- Size depends on PIN length (4-6 dots)
- Focus indicator: Underline on active dot
- Input via platform-native PIN keypad
- Monospace font for entry verification
```

### 6.4 Cards

#### Video Card
```
Background: --surface (#1C1917)
Border: 1px solid --border-subtle (#292524)
Border radius: 12px (--radius-lg)
Padding: 12px
Shadow: None (flat design)
Content: Thumbnail (top), metadata (bottom)
States:
  - Default: As above
  - Hover: Border --border (#44403C)
  - Pressed: Background --elevated
  - Selected: Border --text-primary
```

#### Contact Card
```
Same as video card
Content: Avatar/initials (left), name + status (right)
Status badge:
  - Connected: --secured dot + text
  - Pending: --warning dot + text
```

#### Status Pill
```
Background: --surface (#1C1917)
Border radius: 20px (--radius-pill)
Padding: 6px 12px
Font: Caption (12px)
Content: Status dot + text
States:
  - Secured: --secured color
  - Uploading: --warning color (pulsing)
  - Local only: --border color
```

### 6.5 Navigation

#### Bottom Navigation (Mobile)
```
Background: --bg (#0C0A09) with glass effect (frosted)
Height: 64px + safe area
Items: 3 tabs (Videos, Record, Settings)
Active state: --text-1 color + icon filled
Inactive state: --text-3 color
Icon size: 24px
Spacing: Equal distribution
Behavior: Sticky at bottom, visible unless modal/fullscreen
```

#### Top Bar (Recording State)
```
Background: Full-width solid color (varies by state)
Height: 44px
Content: State indicator + timer (Recording), progress + badge (Uploading), message (Secured)
Font: Monospace for timer, Caption for labels
Behavior: Always visible during recording
```

### 6.6 Empty States

```
Icon: 64px, --text-3 color
Title: Display style, --text-1
Description: Body Small, --text-2
Action button: Primary (optional)
Alignment: Center screen, vertically centered
Layout: Flex column, centered
```

**Examples:**
- "No videos yet" (library empty)
- "No contacts yet" (contacts empty)
- "No shared videos" (contact-side when nothing shared)

### 6.7 Error States

```
Icon: Warning triangle or error symbol, --rec color
Title: Bold, --rec or --text-1
Message: Body style, --text-1
Helper text: Body Small, --text-2
Action: Retry button (secondary or primary)
Avoid: Blaming the user, vague errors
```

### 6.8 Loading States

```
Spinner: --rec or --text-3 color, 48px size
Skeleton: Animated shimmer on --surface
Progress bar:
  - Background: --border
  - Progress: --secured or --warning color
  - Height: 4px
  - Percentage: Caption style, monospace
```

---

## 7. RECORDING STATE SYSTEM (Safety-Critical)

**Source:** m1-screen-specs.md, Section 1. This state machine is safety-critical and must be implemented exactly as shown.

### 7.1 Four States

The recording state system uses **color temperature as the primary signal.** Each state is distinguishable in peripheral vision.

| State | Color | Visual | Meaning |
|-------|-------|--------|---------|
| **Idle** | Neutral | Viewfinder, white record button with red circle | Ready to record |
| **Recording** | Red | Full-width red bar pulsing, white stop square | Actively capturing |
| **Uploading** | Amber | Amber progress bar, "Not recording" badge | Data in transit |
| **Secured** | Green | Green bar + shield icon, "Video secured" badge | Evidence safe off-device |

### 7.2 State Transitions

#### Idle → Recording
- **Trigger:** User taps record button
- **Immediate:** Red bar appears at top with "REC" indicator + monospace timer
- **Record button:** Transforms to red ring + white stop square
- **Bottom nav:** Hidden (maximum viewfinder)
- **Phone border:** Turns red (ambient visual signal)
- **No confirmation dialog** — just start recording

#### Recording → Uploading
- **Trigger:** User holds stop button 1 second OR app backgrounds (auto-finalize)
- **Immediate:** Red bar → amber progress bar
- **"Not recording" badge:** Appears below upload bar (redundant safety signal)
- **Record button:** Returns to Ready (white ring + red circle) immediately
- **Bottom nav:** Reappears
- **Critical:** Red must disappear completely. User must know they stopped recording.

#### Uploading → Secured
- **Trigger:** Last chunk confirmed by server
- **Immediate:** Amber bar → green bar + shield icon
- **Message:** "Video secured"
- **Animation:** One-shot pulse (500ms)
- **Record button:** Remains in Ready state

#### Secured → Idle
- **Trigger:** ~5 seconds after secured state
- **Animation:** Green bar fades out
- **Record button:** Remains Ready
- **Returns to clean idle state**

### 7.3 Stop Button Interaction

**Hold interaction (safety-critical):**

1. **Initial tap:** Light haptic tap, ring begins filling
2. **Holding:** White ring fills clockwise over 1 second, accelerating haptic ticks
3. **Full 1-second hold:** Strong haptic thud, recording stops
4. **Early release (<1s):** Ring resets, recording CONTINUES (no stop)

**Why:** Prevents accidental interruption during police encounter. Requires intentional action.

### 7.4 Safety-Critical Moment: Recording → Uploading

This is the most dangerous transition. The user MUST know they stopped recording.

**Primary signal:** Absence of red
**Secondary signal:** "Not recording" badge (redundant)
**Tertiary signal:** Record button returns to Ready

**Never:**
- Keep red bar visible during upload
- Show confirmation dialog
- Hide that recording stopped
- Use spinner without progress indication

### 7.5 Uploading Progress Indication

**Solution:** Amber upload bar with determinate progress track.

```
Progress = chunks_confirmed / chunks_total
Width of bar = visual representation of progress
No numeric counter — the bar filling IS the answer
No "seconds remaining" (upload speed varies)
No percentage (too precise, creates false confidence)
```

**During live recording:** Total keeps growing, progress may appear slow
**After stop:** Total fixed, bar marches to 100%

---

## 8. MOTION & ANIMATION

### 8.1 Timing & Easing

| Type | Duration | Easing | Usage |
|------|----------|--------|-------|
| **Micro** | 100-150ms | ease-out | Button feedback, icon changes, small transitions |
| **Standard** | 200-300ms | ease-in-out | State changes, tab switches, modal opens |
| **Complex** | 300-500ms | ease-in-out | Page transitions, hero animations |

**Easing functions:**
```css
--ease-out: cubic-bezier(0.0, 0.0, 0.2, 1);
--ease-in-out: cubic-bezier(0.4, 0.0, 0.2, 1);
```

### 8.2 Key Animations

#### Recording Pulse
```css
@keyframes recording-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
/* Duration: 800ms, infinite */
```
Used on: Recording indicator dot, red bar, record button glow

#### Record Button Glow
```css
@keyframes record-glow {
  0%, 100% {
    box-shadow: 0 0 40px rgba(239, 68, 68, 0.4);
  }
  50% {
    box-shadow: 0 0 80px rgba(239, 68, 68, 0.6);
  }
}
/* Duration: 1600ms, infinite */
```
Used on: Record button during recording

#### Hold Progress Ring
```css
/* Circular progress from 0 to 100% */
/* Duration: 1000ms, linear */
/* Clockwise rotation, white fill expanding */
```
Used on: Stop button during hold interaction

#### Upload Progress
```css
/* Determinate progress bar animation */
/* Smooth width change based on upload progress */
/* No animated shimmer — solid color is primary signal */
```
Used on: Upload bar during uploading state

#### Secured Pulse
```css
@keyframes secured-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4);
  }
  50% {
    box-shadow: 0 0 0 30px rgba(16, 185, 129, 0);
  }
}
/* Duration: 500ms, one-shot */
```
Used on: Secured state animation

### 8.3 Accessibility & Reduced Motion

**Respect prefers-reduced-motion:**
```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

**Static alternatives:**
- Recording indicator: Use solid red background in addition to pulsing opacity
- Progress indicators: Always show position numerically (even if minimized)
- Glow effects: Provide consistent non-animated shadow as fallback

---

## 9. ICONOGRAPHY

### 9.1 Icon Style

**Characteristics:**
- Style: Outlined, clean strokes
- Stroke weight: 1.5-2px
- Corners: 2px rounded for soft look
- Size: 24px base (scale 20px for compact, 32px for feature)
- Color: Inherits from parent (usually --text-1 or --text-2)
- No fills except: record button, status indicators, recording dot

### 9.2 Core Icons

| Icon | Meaning | Usage | Style |
|------|---------|-------|-------|
| **Record circle** | Start recording | Record button (ready) | Filled red circle |
| **Stop square** | Stop recording | Record button (recording) | Outlined white square |
| **Play triangle** | Play video | Playback, thumbnails | Outlined white |
| **Phone** | Device, mobile | Device indicator, app icon | Outlined |
| **Cloud** | Cloud storage | Sync, upload indicator | Outlined |
| **Check** | Success, confirmed | Secured status, completed | Outlined |
| **Loader** | Loading, uploading | Progress, spinning animation | Outlined |
| **Alert triangle** | Warning, error | Upload failed, attention needed | Outlined |
| **Eye** | Witness, watching | Logo direction (optional) | Outlined |
| **Shield** | Protection, security | Secured badge, verification | Outlined or filled |
| **Gear** | Settings | Settings screen access | Outlined |
| **Folder** | Library, videos | Video list, collection | Outlined |
| **Lock** | Encryption, security | Secure state badge | Outlined or filled |
| **User** | Contact, person | Contact list, avatars | Outlined or circle |
| **Flag** | Mark, flag for notification | Flag button during recording | Outlined or filled |

### 9.3 Custom Icons

Create custom versions for:
1. **Bystander logo mark** — Eye icon (Direction 1 from logo explorations), pulsing red pupil
2. **Recording active indicator** — Pulsing red dot with glow
3. **Secured badge** — Lock + check combination
4. **Contact verification** — Shield + person combination
5. **GPS verification** — Location marker with verified checkmark

### 9.4 Icon Usage Rules

- **Recording UI only:** Record icon (filled red), stop icon (white square)
- **Status indicators:** Use colored dots (--rec, --warning, --secured) + optional icon
- **Navigation:** Use outlined icons in 24px
- **Feature icons:** Use 32px for prominent features
- **Consistency:** All icons from same library (Lucide or custom SVG)

---

## 10. PLATFORM ADAPTATIONS

### 10.1 iOS

**Framework:** SwiftUI or UIKit with custom styling

**Adaptations:**
- Use SF Pro as system font fallback (DM Sans as primary)
- Safe area insets for notch, Dynamic Island, home indicator
- Support landscape orientation
- Use iOS-native PIN keypad (numeric)
- Status bar styling: light content on dark background
- Navigation: Tab bar at bottom with custom styling
- Gestures: Edge swipe for back, pull-to-refresh where applicable
- Haptic feedback: Use UIImpactFeedbackGenerator for haptics
- Audio: Mute switch and volume control behavior

**Platform-specific notes:**
- Recovery code grid: Use MonospaceDigit layout for 4-column alignment
- Record button: Scale down slightly for iPhone 12 mini
- Video player: Use native AVPlayer for reliability

### 10.2 Android

**Framework:** Jetpack Compose or Material Design 3

**Adaptations:**
- Material Design 3 component theming
- Roboto as system font fallback (DM Sans as primary)
- Status bar styling: dark icons on light background (adaptive)
- Navigation: Bottom navigation bar with 3 items
- Gestures: Back button (hardware or gesture), swipe from edge
- Haptic feedback: Use Vibrator API (light, medium, strong)
- Safe areas: Gesture navigation insets, system gesture exclusion zones

**Platform-specific notes:**
- colors.xml and dimens.xml already implemented (STYLE-IMPLEMENTATION.md)
- Drawable system for button backgrounds and animations
- Material theming for consistency with platform
- Support for tablets (landscape, side-by-side layouts)

### 10.3 Web

**Framework:** React, HTML5 Canvas for video player

**Adaptations:**
- Responsive design (mobile-first)
- CSS custom properties for theming
- Keyboard navigation: All interactive elements reachable via Tab
- Focus states: 2px solid outline with --rec or --text-1 color
- Hover states: Cursor change, subtle opacity/color shift
- Mobile: Avoid hover-only interactions
- Scroll: Smooth scrolling on long lists
- Video player: HTML5 video element with custom controls
- Animations: Use CSS transitions (prefers-reduced-motion support)

**Responsive breakpoints:**
```css
/* Mobile < 768px */
@media (max-width: 767px) {
  /* Single column layout, full-width elements */
}

/* Tablet 768px - 1023px */
@media (min-width: 768px) and (max-width: 1023px) {
  /* Two columns, larger touch targets */
}

/* Desktop >= 1024px */
@media (min-width: 1024px) {
  /* Sidebar layout, max-width containers */
}
```

---

## 11. ACCESSIBILITY

### 11.1 Color Contrast

All text must meet **WCAG AAA (7:1 minimum ratio):**

| Text | Background | Ratio | Status |
|------|-----------|-------|--------|
| --text-1 (#FAFAF9) | --bg (#0C0A09) | 15.8:1 | AAA ✓ |
| --text-2 (#A8A29E) | --bg (#0C0A09) | 7.5:1 | AAA ✓ |
| --text-3 (#78716C) | --bg (#0C0A09) | 5.1:1 | AA (not AAA) |
| --rec (#EF4444) | --bg (#0C0A09) | 5.2:1 | AA for large text |

**Rules:**
- Body text: Always --text-1 or --text-2 (AAA)
- Hints/disabled: Only if not critical to understanding
- Red (recording): Use adjacent white or dark backgrounds for context
- Status dots: Always pair with adjacent text or icon

### 11.2 Focus States

**Visible focus indicator (desktop):**
- Width: 2px solid outline
- Color: --rec (#EF4444) or --text-1 (#FAFAF9)
- Offset: 2px outside element boundary
- Style: No hidden focus (never use outline: none without replacement)

**Mobile:**
- Touch-friendly size: 44px × 44px minimum
- Active state: Background change or color shift
- Focus ring less necessary (no pointer hovering)

### 11.3 Motion & Animation

**Respect prefers-reduced-motion:**
- Disable all animations on devices with reduce motion enabled
- Use static fallbacks (solid colors, static icons)
- Maintain functionality without animation

**Pulsing animations:**
- Duration: 0.8-1.6 seconds (not jarring)
- Opacity: 1 → 0.3 → 1 (not complete fade)
- Avoid: Rapid flashing, strobe effects

### 11.4 Screen Reader Support

**Semantic HTML/XML:**
- Use proper heading hierarchy (h1 → h2 → h3)
- Label all inputs with associated labels
- Use alt text for all decorative icons

**ARIA attributes:**
- `aria-label` for icon buttons
- `aria-live="polite"` for status updates
- `aria-hidden="true"` for purely decorative elements
- `aria-describedby` for error messages

**Example:**
```html
<button aria-label="Start recording">
  <svg aria-hidden="true">...</svg>
</button>

<div role="alert" aria-live="polite">
  Recording in progress
</div>
```

### 11.5 Keyboard Navigation

**Mobile/Touch:**
- All controls reachable via touch
- Minimum 44px × 44px touch targets

**Desktop/Web:**
- Tab order follows logical flow (top-to-bottom, left-to-right)
- Can use modal focus trap (focus contained within modal)
- Escape key closes modals and overlays
- Enter key submits forms

### 11.6 Text Sizing & Readability

- Minimum 16px for body text (mobile)
- Line height 1.5+ for body
- Max line width 80-100 characters
- Sufficient contrast (7:1 minimum)
- Support user font size preferences (no absolute pixels where possible)

---

## 12. VOICE & TONE

*Detailed voice guide is created separately. This is a brief summary.*

### 12.1 Principles

| Context | Tone | Example |
|---------|------|---------|
| **Normal operation** | Calm, direct, clear | "Your video is ready" |
| **Error/problem** | Helpful, non-alarming, specific | "Upload paused — check your connection" |
| **Success/confirmation** | Brief, affirming | "Video secured" |
| **Emergency/urgent** | Urgent but calm, never panicked | "Recording to cloud — do not close app" |

### 12.2 Rules

- Use "you" not "the user"
- Active voice: "Video uploaded" not "Video has been uploaded"
- No jargon: "cloud" not "server", "contacts" not "recipients"
- No marketing speak in the app
- Error messages specific, not generic ("Upload paused" not "Error")
- No confirmation dialogs during recording
- Status shown via color first, text second

---

## 13. ANTI-PATTERNS

**What NOT to do:**

| Anti-pattern | Why | Instead |
|--------------|-----|---------|
| Using teal accent in app | Breaks "no accent color" rule | Only in marketing |
| Light theme in app | Not dark-first | Dark theme, always |
| Mixing icon styles | Visual inconsistency | One icon library |
| Confirmation dialogs during recording | Friction at critical moment | Just start/stop |
| Blue as primary CTA | Wrong brand color | Use white/light text button |
| Auto-confirm sensitive actions | Safety issue | Require explicit user action |
| Hiding recording indicator | Safety issue | Red bar always visible |
| Animated spinners for progress | Imprecise | Determinate progress bars |
| All-caps body text | Hard to read | All-caps labels/overlines only |
| Disabled buttons without explanation | Confusing | Show why disabled inline |
| Auto-playing video with sound | Jarring | Muted or user-initiated |

---

## 14. RESPONSIVE DESIGN CHECKLIST

### 14.1 Mobile (Primary Target)

- [ ] Touch targets: 44px minimum
- [ ] Record button: 96dp (140px on 2x display)
- [ ] Body text: 16px minimum
- [ ] Column layout: Single column at <768px
- [ ] Navigation: Bottom tab bar
- [ ] Modals: Full-width or 90vw, centered
- [ ] Inputs: Full-width or max-width 400px
- [ ] Viewfinder: Full-bleed camera (no letterboxing)
- [ ] Safe areas: Notch, home indicator, gesture zones
- [ ] Landscape: Support rotation, preserve state

### 14.2 Tablet (768px-1024px)

- [ ] Two-column layout optional
- [ ] Larger touch targets (48px+)
- [ ] Side-by-side content possible
- [ ] Landscape primary orientation
- [ ] Keyboard/mouse support
- [ ] Wider modals (600px max-width)

### 14.3 Desktop Web (>1024px)

- [ ] Sidebar + content layout
- [ ] Max-width 1200px containers
- [ ] Hover states on interactive elements
- [ ] Keyboard navigation fully supported
- [ ] Focus indicators visible
- [ ] Mouse cursor changes appropriate
- [ ] Desktop-specific features (if any)

---

## 15. MIGRATION NOTES (Witness → Bystander)

### 15.1 Name Changes

| Old | New | Note |
|-----|-----|------|
| Witness | Bystander | Product rename across all materials |
| witness.app | bystander.video | New domain |
| "Witness" (title) | "bystander" (lowercase) | Brand wordmark change |

### 15.2 Design System Changes

**What stayed the same:**
- Dark theme with warm stone palette
- Signal colors (red, amber, green)
- Typography (Literata, DM Sans, JetBrains Mono)
- Spacing system (4px base)
- Component structure (buttons, cards, inputs)
- Safety-critical state machine

**What changed:**
- Recording red: #EF4444 (was #DC2626 in old STYLE-GUIDE.md)
- #DC2626 is now --rec-dark (darker variant)
- Removed accent colors (blue, teal) from app
- Teal #14B8A6 reserved for marketing only
- Clarified "no light mode in app" (marketing uses light theme)
- Simplified color vocabulary (fewer tokens, clearer usage)

**What's archived:**
- STYLE-GUIDE.md (historical, superseded)
- witness-design-system.md (historical, superseded)
- All "Witness" branded materials (except internal references)
- Android style implementation (v1.0 completed, in app/src/main/res/)

### 15.3 Implementation Status

| Component | iOS | Android | Web | Status |
|-----------|-----|---------|-----|--------|
| Colors | ✓ | ✓ | ✓ | Complete |
| Typography | ✓ | ✓ | ✓ | Complete |
| Buttons | ✓ | ✓ | ✓ | Complete |
| Record button | ✓ | ✓ | ✓ | Complete |
| Input fields | ✓ | ✓ | ✓ | Complete |
| Cards | ✓ | ✓ | ✓ | Complete |
| State machine | ✓ | ✓ | ✓ | Complete |
| Navigation | ✓ | ✓ | ✓ | Complete |
| Animations | Partial | Partial | ✓ | In progress |
| Responsive | ✓ | ✓ | ✓ | Complete |
| Accessibility | Partial | Partial | ✓ | In progress |

---

## 16. DESIGN TOKENS REFERENCE

### 16.1 CSS Custom Properties

```css
:root {
  /* Backgrounds */
  --bg: #0C0A09;
  --surface: #1C1917;
  --elevated: #292524;

  /* Text */
  --text-1: #FAFAF9;
  --text-2: #A8A29E;
  --text-3: #78716C;

  /* Borders */
  --border: #44403C;
  --border-subtle: #292524;

  /* Signal Colors */
  --rec: #EF4444;
  --rec-dark: #DC2626;
  --rec-glow: rgba(239, 68, 68, 0.35);
  --secured: #10B981;
  --secured-dim: rgba(16, 185, 129, 0.15);
  --warning: #F59E0B;
  --warning-dim: rgba(245, 158, 11, 0.15);

  /* Fonts */
  --font-display: 'Literata', Georgia, serif;
  --font-body: 'DM Sans', system-ui, -apple-system, sans-serif;
  --font-mono: 'JetBrains Mono', 'SF Mono', monospace;

  /* Spacing (4px base) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
  --space-16: 64px;

  /* Radius */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-pill: 9999px;

  /* Timing */
  --duration-micro: 100ms;
  --duration-standard: 200ms;
  --duration-complex: 400ms;
  --ease-out: cubic-bezier(0.0, 0.0, 0.2, 1);
  --ease-in-out: cubic-bezier(0.4, 0.0, 0.2, 1);
}
```

### 16.2 Android Resource Values

See `/app/src/main/res/values/` for complete Android implementation:
- `colors.xml` — All color tokens
- `dimens.xml` — All spacing and sizing tokens
- `themes.xml` — Theme configuration
- `styles.xml` — Typography and component styles
- `widget_styles.xml` — Widget-specific styles

### 16.3 iOS Implementation

SwiftUI Color assets and Font configuration in XCAssets:
- Color set: All tokens defined in Asset Catalog
- Typography: Custom Font descriptors for Literata, DM Sans
- Spacing: Size constants in common files or extension

---

## 17. APPROVAL & VERSIONING

**Document Status:** Active
**Last Updated:** 2026-03-20
**Version:** 1.0
**Supersedes:** STYLE-GUIDE.md, witness-design-system.md, all historical design docs

**Maintenance:**
- Update when design decisions change
- Version bump for breaking changes
- Minor updates for clarifications
- Migration notes for major changes
- Always document "why" not just "what"

**Change Control:**
- Designer approval for visual changes
- Engineering sign-off for implementation
- Product sign-off for user-facing changes
- Accessibility audit before major releases

---

## 18. RESOURCES & REFERENCES

**Source Documents:**
- [m1-screen-specs.md](./m1-screen-specs.md) — Screen specifications and state machine (authoritative)
- [witness-design-foundation.html](./witness-design-foundation.html) — Design foundation interactive reference
- [bystander-one-pager.html](../uploads/bystander-one-pager.html) — Marketing positioning and light theme
- [STYLE-IMPLEMENTATION.md](./STYLE-IMPLEMENTATION.md) — Android implementation status
- [050-web-viewer-ux-spec.md](./050-web-viewer-ux-spec.md) — Web viewer specifications
- [product-brief.md](../uploads/product-brief.md) — Product positioning and strategy

**Font Resources:**
- Literata: https://fonts.google.com/specimen/Literata (open source)
- DM Sans: https://fonts.google.com/specimen/DM+Sans (open source)
- JetBrains Mono: https://www.jetbrains.com/lp/mono/ (open source)

**Icon Libraries:**
- Lucide Icons: https://lucide.dev/ (MIT license, recommended)
- Custom SVG icons: In `/design/icons/`

**Platform Guidelines:**
- [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) — iOS/macOS
- [Material Design 3](https://m3.material.io/) — Android
- [Web Content Accessibility Guidelines 2.1](https://www.w3.org/WAI/WCAG21/quickref/) — Web (WCAG AAA)

---

## 19. FREQUENTLY ASKED QUESTIONS

**Q: Can we use the teal accent color (#14B8A6) in the app?**
A: No. Teal is reserved for marketing materials only. The app has no accent color — only functional signal colors (red, amber, green).

**Q: Should we implement a light mode for the app?**
A: No. The app is dark-only. Light theme is for marketing materials and web viewer. Dark theme is core to the product identity.

**Q: Can we use a different recording color?**
A: No. Recording red is #EF4444 (not #DC2626). #DC2626 is reserved for --rec-dark (darker variants).

**Q: What if the user has reduced motion enabled?**
A: Disable animations, provide static fallbacks, maintain all functionality without animation. Test with `prefers-reduced-motion: reduce`.

**Q: Can we show a confirmation dialog before deleting a video?**
A: Yes, but NOT during recording. During recording, remove all confirmation dialogs — they create friction at the critical moment.

**Q: What's the minimum body text size?**
A: 16px (1rem). Non-negotiable for readability under stress and in bright sunlight.

**Q: Why is there no accent color in the app?**
A: "Color is never decorative — if it has color, it has meaning." Every color conveys evidence state. Accent colors create visual noise and distract from signal.

**Q: Can we use a different font?**
A: No. Literata (display), DM Sans (body), JetBrains Mono (technical) are specified. System fallbacks are allowed.

---

*End of Bystander Design System v1.0*

**Next Steps:**
1. Review and approve this document
2. Implement any remaining components in each platform
3. Conduct accessibility audit (WCAG AAA compliance)
4. Create Storybook/component catalog for developers
5. Maintain this document as the single source of truth
