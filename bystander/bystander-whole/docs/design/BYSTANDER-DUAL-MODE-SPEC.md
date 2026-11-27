# Bystander Dual-Mode Brand Specification

**Version:** 1.0
**Date:** March 20, 2026
**Status:** Foundation Document

This specification defines how the Bystander brand expresses itself across two distinct visual modes: the dark app (product) and the light marketing materials (institutional communications). This is a bridge document for designers and developers working in either context while maintaining on-brand consistency.

---

## 1. The Two Modes

Bystander operates in two separate visual identities, each optimized for its context:

### App Mode (Dark) — Documentary Realism
The product itself. A camera app designed for use under stress, in low light, during high-stakes moments.

**Philosophy:**
- Documentary realism over polish
- Quiet, almost monochrome until recording starts
- Color only conveys state (red = recording, amber = uploading, green = secured)
- Minimal visual noise to preserve viewfinder clarity
- Information hierarchy prioritizes what users need to see under stress
- No branding flourish; every pixel serves safety

**Technical:** Dark theme only. No light mode variant.

### Marketing Mode (Light) — Institutional Trust
External communications. Clean, editorial, warm. Designed for trust-building with institutional audiences, print, web marketing, and partnerships.

**Philosophy:**
- Warm editorial aesthetic (off-white backgrounds, generous spacing)
- Serif typography for authority and editorial credibility
- Color adds richness to reinforce institutional positioning
- Professional, approachable tone
- Wordmark and logo treated as design elements, not just functional marks
- Print-ready, accessible, institutional

**Technical:** Light theme. Warm neutrals and serif treatments throughout.

---

## 2. Color Token Mapping

### Complete Color Palette

All colors in both modes with their intended purposes:

| Purpose | App Mode (Dark) | Marketing Mode (Light) | Semantic Use |
|---------|-----------------|----------------------|--------------|
| **Background** | `#0C0A09` | `#FFFFFF` | Primary surface for all content |
| **Surface/Card** | `#1C1917` | `#F6F3EE` (warm cream) | Elevated containers, cards |
| **Elevated** | `#292524` | n/a | Higher elevation in dark; not needed in light |
| **Primary Text** | `#FAFAF9` (near-white) | `#0C0A09` (near-black) | Headlines, primary content |
| **Secondary Text** | `#A8A29E` (warm gray) | `#57534E` (medium brown) | Supporting text, captions |
| **Tertiary Text** | `#78716C` (dim gray) | `#78716C` (dim gray) | Hints, metadata, disabled states |
| **Border Primary** | `#44403C` | `#D6D3D1` (light gray) | Dividers, strokes, outlines |
| **Border Subtle** | `#292524` | `#F6F3EE` (tinted bg) | Subtle separators, minimal dividers |
| **Recording / Danger** | `#EF4444` ✓ SHARED | `#DC2626` (darker variant) ✓ SHARED | Active recording, destructive actions |
| **Recording Glow** | `rgba(239,68,68,0.35)` | n/a | Glow effect, warning context |
| **Warning / In-Transit** | `#F59E0B` ✓ SHARED | `#F59E0B` ✓ SHARED | Uploading, caution, attention |
| **Warning Tint** | `rgba(245,158,11,0.15)` | n/a | Background highlight in dark mode |
| **Secured / Success** | `#10B981` ✓ SHARED | `#10B981` ✓ SHARED | Uploaded, evidence secured, success |
| **Secured Tint** | `rgba(16,185,129,0.15)` | n/a | Background highlight in dark mode |
| **Brand Accent** | `#14B8A6` (teal, inactive) | n/a | Eye mark at rest, secondary emphasis (not primary) |
| **Brand Accent Dim** | `rgba(20,184,166,0.15)` | n/a | Tint/background use of accent |

#### Signal Colors (Shared Across Both Modes)
These are **identical** in both modes. Do not adjust by mode:
- **Recording:** `#EF4444` (bright red)
- **Recording Dark:** `#DC2626` (darker variant for emphasis)
- **Recording Glow:** `rgba(239,68,68,0.35)` (app only)
- **Warning/In-Transit:** `#F59E0B` (amber)
- **Secured/Success:** `#10B981` (green)

---

## 3. Typography Mapping

### Font Stack (Identical in Both Modes)

```
Serif (Display):  Literata (variable, 300-700wt)
Sans (UI):        DM Sans (variable, 300-700wt)
Mono (Technical): JetBrains Mono (monospace, for codes and timestamps)
```

### Scale & Weight Comparison

| Purpose | App Mode | Marketing Mode | Usage |
|---------|----------|-----------------|-------|
| **Display / Hero** | Literata, 50pt–22pt, 400–600wt | Literata, 22pt–14pt, 400–600wt | Headlines, assertions (e.g., "Evidence Secured") |
| **Headline / Section** | DM Sans, 18pt, 600wt | Literata, 14pt, 600wt | Section titles, emphasis |
| **Body / Primary** | DM Sans, 16pt–14pt, 400wt | DM Sans, 10.5pt–10pt, 400wt | Main content, descriptions |
| **UI Label** | DM Sans, 13pt–11pt, 500–600wt | DM Sans, 8pt–7pt, 600–700wt uppercase | Buttons, tags, caps text |
| **Secondary** | DM Sans, 13pt–11pt, 400wt | DM Sans, 10pt, 400wt | Supporting detail |
| **Tertiary / Meta** | DM Sans, 11pt–10pt, 400wt | DM Sans, 9.5pt–9pt, 400wt | Timestamps, sizes, hints |
| **Monospace / Code** | JetBrains Mono, 11pt, 400wt | JetBrains Mono, 9.5pt–9pt, 400wt | Recovery codes, technical text |

#### Design Philosophy

**App Mode:**
- Sans-serif dominates for clarity under stress
- Serif used sparingly for full-screen states and emphasis
- Large sizes for readability in mobile, hand-held context
- Line height generous (1.5–1.6) for comfort during intense use

**Marketing Mode:**
- Serif (Literata) carries editorial authority
- San-serif (DM Sans) handles UI and supporting text
- Smaller scale suitable for print and desktop reading
- Professional, print-ready hierarchy

---

## 4. Signal Colors: Shared Usage

### Recording — Red (#EF4444)

**App Mode:**
- Full-width top bar, pulsing white dot + "REC" + monospace timer
- Record button: red ring with pulsing glow, white stop square
- Phone border: turns red
- Glow effect: `rgba(239,68,68,0.35)` for visual stress

**Marketing Mode:**
- Section labels: "RECORD · SHARE · PROVE · PROTECT" (8pt, 700wt, uppercase)
- Evidence callout: left border accent (2.5px solid)
- Emphasis in body copy: never as background, only as accent

### Warning — Amber (#F59E0B)

**App Mode:**
- Upload progress bar: full-width amber track with determinate progress
- "Not recording" badge below upload bar (redundant safety signal)
- Status dot: pulsing amber while uploading
- Tinted background: `rgba(245,158,11,0.15)` for attention

**Marketing Mode:**
- Not used (light mode favors green for positive states, red for destructive)

### Secured — Green (#10B981)

**App Mode:**
- Top bar: green bar + shield icon + "Video secured"
- Status dot: solid green (not pulsing) — evidence is safe
- One-shot pulse animation on transition
- Tinted background: `rgba(16,185,129,0.15)`

**Marketing Mode:**
- Call-to-action accents (rare, but available for trust building)
- Legal/security section highlights

---

## 5. Component Mapping

### Record Button

**App Mode:**
- Size: 96dp (130px display)
- **Ready State:** White ring + red filled circle (standard record button affordance)
- **Recording State:** Red ring (pulsing glow) + white stop square. Hold 1 second to stop. During hold: white ring fills clockwise. Haptic feedback (light tap → accelerating ticks → strong thud)
- Always returns to Ready immediately after stop (upload status shown in top bar only)

**Marketing Mode:**
- N/A (no app controls in marketing materials)
- Logo/mark can show as "record button" in wireframes

### Status Badges

**App Mode:**
- Position: Right-side of video rows in library
- **Green dot:** Secured (solid)
- **Amber pulsing dot:** Uploading
- **Gray dot + triangle:** Failed/error state
- Size: 8dp circle

**Marketing Mode:**
- N/A (no status system in marketing, focus on finished/secured state)

### Cards/Containers

**App Mode:**
- Background: `#1C1917` (surface)
- Border: 1px `#44403C` (primary border) or `#292524` (subtle)
- Padding: 12px (0.12in equivalent)
- No rounded corners (hard edges for documentary realism)

**Marketing Mode:**
- Background: `#F6F3EE` (warm cream)
- Border: 1px `#D6D3D1` (light gray, subtle)
- Padding: 0.14in (grid-based, print-oriented)
- Corners: 4–6px radius (editorial softness)

### Typography Examples

**App Mode — Idle Recording State:**
```
"Witness" (display font, 50% opacity, documentary scale)
"Record", "Videos", "Settings" (DM Sans, 11pt, 600wt, nav)
```

**Marketing Mode — Hero Section:**
```
Headline: Literata, 22pt, 400wt
"Evidence that survives."
Subhead: DM Sans, 10.5pt, 400wt
"People are recording..."
```

---

## 6. Logo/Wordmark Usage

### Bystander.video Wordmark

#### App Mode
- **Position:** Top left in header (M1 screens)
- **Typeface:** Literata, 14pt, 600wt
- **Color:** `#FAFAF9` (near-white, primary text)
- **Background:** Always on dark (`#0C0A09` or `#1C1917`)
- **Size:** ~140px width at standard mobile scale
- **Spacing:** Left margin 0.65in, baseline-aligned with tagline

#### Marketing Mode (One-Pager)
- **Position:** Top left in header
- **Typeface:** Literata, 14pt, 600wt
- **Color:** `#0C0A09` (near-black, primary text)
- **Background:** Always on light (`#FFFFFF` or `#F6F3EE`)
- **Size:** ~140px width at print scale (8.5" page)
- **Spacing:** Consistent left margin 0.65in

### Eye Mark / Brand Icon

#### Exploration Phase
Multiple explorations exist in `bystander-logo-explorations.html`:
- Two-circle mark (outer ring = perimeter of awareness, inner dot = recording act)
- Phone + eye variants
- Wordmark + lockup configurations

#### Current Usage
- App icon: 120×120px (rounded app icon context)
- Header mark: 48dp red circle with white inner circle (quick record widget)
- Rendering: SVG preferred for scale independence

### Color Variants

**On Dark Background:**
- Wordmark: `#FAFAF9` (white)
- Eye/icon: `#FAFAF9` or signal color (red if recording)

**On Light Background:**
- Wordmark: `#0C0A09` (black)
- Eye/icon: `#0C0A09` or signal color (red for emphasis)

---

## 7. When to Use Which Mode

### Clear Rules

| Context | Mode | Justification |
|---------|------|---------------|
| **App product** | Dark | Designed for stress, low-light use, documentary realism |
| **Website** | Light | Institutional trust-building, accessible to general audience |
| **Email** | Light | Standard for business communication, readable in all clients |
| **Social media** | Light (default) | Platform backgrounds are white/light. Use dark mode only in Stories/dark-themed posts |
| **Print materials** | Light | Editorial aesthetic, warm tones, serif authority |
| **Presentations** | Light + Dark both available | Title slides light; content slides can adapt. Signal colors always consistent |
| **Dark mode OS** | Dark | Consistent with device, uses app palette |
| **Favicon** | Dark | App context, white ring + red dot on dark square |
| **One-pager / leave-behind** | Light | Marketing collateral, print-ready |
| **Quick-start widget** | Dark | App extension, consistent with home screen |

### Crossover Scenarios

**Screenshots of the app in marketing materials:**
- Use live screenshots (dark mode) — shows actual product
- Surround with light-mode text/borders to maintain marketing aesthetic
- Never desaturate or lighten the app UI

**Dark-themed website sections:**
- Only use app palette if section serves as "app preview"
- Keep body text light (`#FAFAF9`) on dark for accessibility
- Signal colors remain identical

---

## 8. CSS Custom Properties

### App Mode (Dark) — Drop-in CSS Block

```css
:root {
  /* Backgrounds */
  --bg-primary: #0C0A09;
  --bg-surface: #1C1917;
  --bg-elevated: #292524;

  /* Text */
  --text-primary: #FAFAF9;
  --text-secondary: #A8A29E;
  --text-tertiary: #78716C;
  --text-inverse: #0C0A09;

  /* Borders */
  --border: #44403C;
  --border-subtle: #292524;

  /* Signal Colors */
  --signal-recording: #EF4444;
  --signal-recording-dark: #DC2626;
  --signal-recording-glow: rgba(239, 68, 68, 0.35);
  --signal-warning: #F59E0B;
  --signal-warning-dim: rgba(245, 158, 11, 0.15);
  --signal-secured: #10B981;
  --signal-secured-dim: rgba(16, 185, 129, 0.15);

  /* Brand Accent (inactive) */
  --brand-accent: #14B8A6;
  --brand-accent-dim: rgba(20, 184, 166, 0.15);

  /* Typography */
  --font-serif: 'Literata', Georgia, serif;
  --font-sans: 'DM Sans', -apple-system, 'Helvetica Neue', sans-serif;
  --font-mono: 'JetBrains Mono', 'Courier New', monospace;

  /* Spacing (8px grid) */
  --space-1: 0.5rem;   /* 8px */
  --space-2: 1rem;     /* 16px */
  --space-3: 1.5rem;   /* 24px */
  --space-4: 2rem;     /* 32px */
}

/* Semantic Color Usage */
body {
  background: var(--bg-primary);
  color: var(--text-primary);
  font-family: var(--font-sans);
}

/* Interactive States */
a { color: var(--text-primary); }
a:hover { color: var(--text-secondary); }

button[data-state="recording"] {
  background: var(--signal-recording);
  box-shadow: 0 0 60px var(--signal-recording-glow);
}

button[data-state="uploading"] {
  border-color: var(--signal-warning);
}

button[data-state="secured"] {
  color: var(--signal-secured);
}
```

### Marketing Mode (Light) — Drop-in CSS Block

```css
:root {
  /* Backgrounds */
  --bg-primary: #FFFFFF;
  --bg-surface: #F6F3EE;

  /* Text */
  --text-primary: #0C0A09;
  --text-secondary: #57534E;
  --text-tertiary: #78716C;

  /* Borders */
  --border: #D6D3D1;
  --border-subtle: #F6F3EE;

  /* Signal Colors (Shared) */
  --signal-recording: #EF4444;
  --signal-recording-dark: #DC2626;
  --signal-warning: #F59E0B;
  --signal-secured: #10B981;

  /* Typography */
  --font-serif: 'Literata', Georgia, serif;
  --font-sans: 'DM Sans', -apple-system, 'Helvetica Neue', sans-serif;

  /* Spacing (print-oriented) */
  --mx: 0.65in;  /* Margin X (horizontal padding) */
  --my: 0.35in;  /* Margin Y (vertical padding) */
}

/* Semantic Color Usage */
body {
  background: var(--bg-primary);
  color: var(--text-primary);
  font-family: var(--font-sans);
}

/* Headings use serif */
h1, h2, h3 {
  font-family: var(--font-serif);
  color: var(--text-primary);
}

/* Supporting text */
p { color: var(--text-secondary); }
.meta { color: var(--text-tertiary); font-size: 0.875rem; }

/* Evidence callout box */
.evidence {
  background: var(--bg-surface);
  border-left: 2.5px solid var(--signal-recording);
}
```

### Using Both Modes in a Single Codebase

```css
/* Provide both palettes, activate by theme */

@media (prefers-color-scheme: dark) {
  :root {
    /* ... app dark mode variables ... */
  }
}

@media (prefers-color-scheme: light) {
  :root {
    /* ... marketing light mode variables ... */
  }
}

/* Or use explicit classes */
:root.app-mode {
  /* Dark palette */
}

:root.marketing-mode {
  /* Light palette */
}
```

---

## 9. Implementation Checklist

### For Designers

- [ ] Use correct palette in each mode (cross-reference color swatches)
- [ ] Verify text contrast in both modes (WCAG AA minimum: 4.5:1 body, 3:1 large)
- [ ] Signal colors never change (red/amber/green identical)
- [ ] Serif (Literata) for authority in marketing; sans (DM Sans) dominant in app
- [ ] No accent color in current app design (teal is reserved, not active)
- [ ] Wordmark scales responsively but maintains legibility at all sizes
- [ ] Print materials: use warm background (`#F6F3EE`), serif headers, generous padding

### For Developers

- [ ] Duplicate CSS property blocks for each mode
- [ ] Set `prefers-color-scheme` on `<html>` or use explicit data attributes
- [ ] Test signal colors in both modes for accessibility
- [ ] Monospace fonts for timestamps, recovery codes, technical text
- [ ] Responsive sizing: app scales for mobile; marketing scales for desktop + print
- [ ] No hard-coded colors — always use CSS variables
- [ ] Document mode context in component stories (Storybook, design system)

### For Brand Guidelines

- [ ] App = dark, documentary. Marketing = light, editorial.
- [ ] Signal colors are shared and immutable
- [ ] Typography system: Literata + DM Sans + JetBrains Mono
- [ ] Wordmark color: always opposite of background
- [ ] No spot color printing (RGB signal colors map well to CMYK)
- [ ] Favicon: app palette (dark square + white/red mark)

---

## 10. File References

### Source Documents
- **App Design Foundation:** `/mnt/design/witness-design-foundation.html`
- **Marketing One-Pager:** `/mnt/uploads/bystander-one-pager.html`
- **Logo Explorations:** `/mnt/design/bystander-logo-explorations.html`
- **M1 Screen Specs:** `/mnt/design/m1-screen-specs.md`
- **Color Comparison:** `/mnt/design/brand-color-comparison.html`
- **Typography Comparison:** `/mnt/design/typography-comparison.html`

### Generated Assets
- **App Screenshots:** `/mnt/design/screenshots/s*.png` (phone frames)
- **Color Swatches:** Embedded in HTML reference documents

---

## 11. Appendix: Design Decisions

### Why Two Modes?

1. **Safety vs. Authority:** App must be quiet and clear during stress. Marketing must be warm and persuasive for institutional trust.
2. **Context:** Mobile (dark, minimal) vs. Desktop/Print (editorial, rich).
3. **Brand Evolution:** App established dark-first (documentary). Marketing needed light-first (institutional).
4. **No Compromise:** Rather than awkward "both modes in one," each mode is 100% optimized for its purpose.

### Why No Light Mode in the App?

- Designed for use during high-stress encounters, often in low-light environments
- Light mode would wash out critical visual signals (red recording bar, green secured state)
- Dark mode reduces eye strain during extended recording
- Documented in m1-screen-specs.md: "Dark theme only, no light mode"

### Why No Accent Color (Yet)?

- Current design uses color only for states (red/amber/green)
- Teal accent is explored but deferred
- Keeps focus on signal colors, which carry meaning
- Accent color reserved for future brand evolution

### Signal Color Immutability

Recording (red), Warning (amber), and Secured (green) are shared identically across both modes because:
- Users develop muscle memory for these signals
- Color meaning must be consistent across all touchpoints
- Signal colors are semantic, not decorative
- WCAG accessibility requires these contrasts

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | March 20, 2026 | Initial foundation document. Extracted from design exploration files. Established dual-mode hierarchy, complete color token mapping, typography scale, CSS variables, and implementation checklist. |

---

**Document Owner:** Design System
**Last Updated:** March 20, 2026
**Next Review:** May 2026 (post-M2 launch)
