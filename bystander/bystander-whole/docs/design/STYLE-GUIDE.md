# Witness Visual Style Guide

> **STATUS: HISTORICAL REFERENCE — BEING REPLACED**
>
> This style guide was an initial draft. A new design foundation is being created from UX principles and threat model. This document remains as reference for the original implementation.

**Version:** 1.0
**Last updated:** 2026-02-02
**Status:** Historical — superseded by new design foundation (in progress)

---

## 1. Design Principles

### First Principles

1. **Serious, not scary.** We deal with high-stakes situations but our design should feel like a trusted tool, not an emergency alarm. Calm confidence, not panic.

2. **Premium signals trust.** Cheap design implies cheap security. Every pixel should reinforce that this is a professional tool built by people who care about details.

3. **Dark = focused.** Dark interfaces reduce distraction, work better in low light (protests at night, traffic stops), and convey the gravity of the content.

4. **Red = recording/action.** Red is universally understood as "active" or "important." We use it sparingly and purposefully.

5. **Restraint over decoration.** Every element must earn its place. If it doesn't serve the user under stress, it doesn't belong.

### Design Values (D2 Decision)

From our UX decisions:
- **Calm**: Not alarming or aggressive
- **Premium**: High-quality, trustworthy, worth paying for
- **Elegant**: Refined, not cluttered or cheap

---

## 2. Color System

### Primary Palette

| Name | Hex | RGB | Usage |
|------|-----|-----|-------|
| **Background** | `#0A0A0A` | 10, 10, 10 | Primary app background |
| **Surface** | `#1A1A1A` | 26, 26, 26 | Cards, elevated surfaces |
| **Surface Elevated** | `#262626` | 38, 38, 38 | Modal backgrounds, input fields |
| **Border** | `#333333` | 51, 51, 51 | Subtle dividers, borders |

### Text Colors

| Name | Hex | Opacity | Usage |
|------|-----|---------|-------|
| **Text Primary** | `#F5F5F4` | 100% | Headlines, primary content |
| **Text Secondary** | `#A3A3A3` | 100% | Descriptions, metadata |
| **Text Tertiary** | `#737373` | 100% | Hints, disabled states |
| **Text Inverse** | `#0A0A0A` | 100% | Text on light backgrounds |

### Accent Colors

| Name | Hex | Usage |
|------|-----|-------|
| **Witness Red** | `#DC2626` | Recording indicator, primary CTAs, alerts |
| **Witness Red Light** | `#EF4444` | Hover states, highlights |
| **Witness Red Dark** | `#B91C1C` | Pressed states |
| **Witness Red Glow** | `#DC262640` | Glow effects (40% opacity) |

### Status Colors

| Name | Hex | Usage |
|------|-----|-------|
| **Status Ready** | `#22C55E` | Ready state, synced, success |
| **Status Warning** | `#F59E0B` | Offline, pending, attention needed |
| **Status Error** | `#DC2626` | Errors (same as Witness Red) |
| **Status Info** | `#3B82F6` | Informational states |

### Gradients

```css
/* Hero glow effect */
.witness-glow {
  background: radial-gradient(
    ellipse 600px 400px at center,
    rgba(220, 38, 38, 0.15) 0%,
    transparent 70%
  );
}

/* Surface gradient */
.surface-gradient {
  background: linear-gradient(
    180deg,
    #1A1A1A 0%,
    #0A0A0A 100%
  );
}
```

---

## 3. Typography

### Typeface Pairing

| Role | Typeface | Fallback | Weight |
|------|----------|----------|--------|
| **Display** | Newsreader | Georgia, serif | 500, 600 |
| **Body** | DM Sans | -apple-system, system-ui, sans-serif | 400, 500, 600 |
| **Mono** | JetBrains Mono | SF Mono, monospace | 400 |

### Type Scale

| Name | Size | Line Height | Weight | Usage |
|------|------|-------------|--------|-------|
| **Display Large** | 48px | 1.1 | Newsreader 600 | Hero headlines |
| **Display** | 36px | 1.2 | Newsreader 500 | Section headers |
| **Headline** | 24px | 1.3 | DM Sans 600 | Card titles, screen headers |
| **Title** | 20px | 1.4 | DM Sans 500 | Subsections |
| **Body Large** | 18px | 1.5 | DM Sans 400 | Lead paragraphs |
| **Body** | 16px | 1.5 | DM Sans 400 | Primary content |
| **Body Small** | 14px | 1.5 | DM Sans 400 | Secondary content |
| **Caption** | 12px | 1.4 | DM Sans 500 | Labels, metadata |
| **Overline** | 11px | 1.3 | DM Sans 600 | Category labels (uppercase) |

### Mobile Type Scale

| Name | Size | Usage |
|------|------|-------|
| **Display** | 28px | Screen titles |
| **Headline** | 20px | Section headers |
| **Title** | 18px | Card titles |
| **Body** | 16px | Primary content (minimum) |
| **Caption** | 13px | Metadata |

### Typography Rules

1. **Minimum body text: 16px** — Readable under stress
2. **No thin weights** — Must be visible in bright sunlight
3. **High contrast** — Always meet WCAG AAA (7:1 ratio)
4. **Newsreader for trust** — Serif conveys authority, use for headlines
5. **DM Sans for clarity** — Sans-serif for UI, instructions, actions

---

## 4. Iconography

### Icon Style

- **Style**: Outlined, 1.5px stroke weight
- **Size**: 24px base, 20px compact, 32px feature
- **Corners**: 2px radius on corners
- **Color**: Inherit from parent (usually Text Primary or Secondary)

### Core Icons

| Icon | Name | Usage |
|------|------|-------|
| ● | Record | Large filled circle for record button |
| ■ | Stop | Rounded square for stop button |
| ▶ | Play | Playback controls |
| 📱 | Device | Local storage indicator |
| ☁ | Cloud | Cloud sync indicator |
| ✓ | Check | Success, completed, synced |
| ⏳ | Pending | Upload in progress |
| ⚠ | Warning | Attention needed |
| 👤 | Person | Contact, user |
| 🔒 | Lock | Security, encryption |
| ⚙ | Settings | Settings, preferences |
| 📁 | Folder | Library, files |

### Icon Library Recommendation

Use **Lucide Icons** (MIT license, consistent style):
- `circle` for record
- `square` for stop
- `play` for playback
- `smartphone` for device
- `cloud` for cloud
- `check` for success
- `loader` for pending
- `alert-triangle` for warning
- `user` for contacts
- `lock` for security
- `settings` for settings
- `folder` for library

### Custom Icons

Create custom versions for:
1. **Witness Logo Mark** — Stylized "W" or abstract eye/witness symbol
2. **Recording Active** — Pulsing red dot with glow
3. **Secured Badge** — Lock + check combination
4. **Emergency Alert** — Distinct from standard alert

---

## 5. Components

### Buttons

#### Primary Button (CTA)
```
Background: Witness Red (#DC2626)
Text: White (#FFFFFF)
Padding: 16px 32px
Border Radius: 8px
Font: DM Sans 500, 16px
Shadow: 0 4px 14px rgba(220, 38, 38, 0.25)

Hover: Witness Red Light (#EF4444)
Pressed: Witness Red Dark (#B91C1C)
Disabled: #404040 bg, #737373 text
```

#### Secondary Button
```
Background: Transparent
Border: 1px solid #333333
Text: Text Primary (#F5F5F4)
Padding: 16px 32px
Border Radius: 8px

Hover: Background #1A1A1A
Pressed: Background #262626
```

#### Ghost Button
```
Background: Transparent
Text: Text Secondary (#A3A3A3)
Padding: 12px 16px

Hover: Text Primary, underline
```

### Record Button (Special)

```
Size: 140dp (mobile), 120px (desktop)
Background: Witness Red (#DC2626)
Border: 4px solid rgba(255, 255, 255, 0.1)
Shadow: 0 0 40px rgba(220, 38, 38, 0.4)
Border Radius: 50%

Recording State:
- Inner square icon (stop)
- Pulsing glow animation
- Background: darker red (#991B1B)

Hold Progress Ring:
- 4px stroke
- Color: White 30% opacity base, White 100% progress
- Clockwise fill animation
```

### Cards

```
Background: Surface (#1A1A1A)
Border: 1px solid Border (#333333)
Border Radius: 12px
Padding: 20px
Shadow: none (flat design)

Hover: Border color #404040
Selected: Border color Witness Red
```

### Input Fields

```
Background: Surface Elevated (#262626)
Border: 1px solid Border (#333333)
Border Radius: 8px
Padding: 14px 16px
Text: Text Primary
Placeholder: Text Tertiary

Focus: Border color Witness Red
Error: Border color #DC2626, helper text red
```

### Status Indicators

#### Sync Status Pill
```
Background: Surface (#1A1A1A)
Border Radius: 20px
Padding: 6px 12px
Font: Caption (12px)

States:
- Synced: Green dot + "Synced"
- Syncing: Animated loader + "Syncing..."
- Offline: Yellow dot + "Offline"
- Error: Red dot + "Failed"
```

#### Recording Indicator
```
Size: 12px dot
Color: Witness Red
Animation: Pulse (0.8s, ease-in-out, infinite)
  - Opacity: 1 → 0.3 → 1
```

---

## 6. Spacing System

### Base Unit: 4px

| Token | Value | Usage |
|-------|-------|-------|
| `space-1` | 4px | Tight spacing, icon gaps |
| `space-2` | 8px | Related elements |
| `space-3` | 12px | Component internal padding |
| `space-4` | 16px | Standard padding |
| `space-5` | 20px | Card padding |
| `space-6` | 24px | Section gaps |
| `space-8` | 32px | Major section breaks |
| `space-10` | 40px | Screen edge padding (mobile) |
| `space-12` | 48px | Large gaps |
| `space-16` | 64px | Hero spacing |

### Touch Targets

- **Minimum**: 44px × 44px (Apple HIG)
- **Recommended**: 48px × 48px
- **Record Button**: 140dp minimum

---

## 7. Motion & Animation

### Principles

1. **Purposeful**: Animation communicates state change
2. **Quick**: Users are stressed, don't waste their time
3. **Subtle**: No bouncy, playful animations

### Timing

| Type | Duration | Easing |
|------|----------|--------|
| **Micro** | 100-150ms | ease-out |
| **Standard** | 200-300ms | ease-in-out |
| **Complex** | 300-500ms | ease-in-out |

### Key Animations

#### Recording Pulse
```css
@keyframes recording-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
/* Duration: 800ms, infinite */
```

#### Hold Progress
```css
/* Circular progress, 0 to 100% over 3000ms */
/* Linear easing for predictability */
```

#### Sync Indicator
```css
@keyframes sync-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
/* Duration: 1000ms, linear, infinite */
```

---

## 8. Platform Adaptations

### Android

- Use Material Design 3 components where appropriate
- Adapt colors to Material color slots
- Navigation: Bottom navigation bar
- Use system font (Roboto) as body fallback

### iOS

- Use SF Pro as system font fallback
- Navigation: Tab bar at bottom
- Follow iOS safe area guidelines
- Use SF Symbols for system icons where appropriate

### Web

- Full design system applies
- Add hover states
- Keyboard navigation support
- Responsive breakpoints: 640px, 768px, 1024px, 1280px

---

## 9. Accessibility

### Color Contrast

All text meets WCAG AAA (7:1):
- Primary text on background: 15.8:1 ✓
- Secondary text on background: 7.5:1 ✓
- Red on background: 5.2:1 (AA for large text)

### Focus States

- Visible focus ring: 2px solid white, 2px offset
- High contrast mode: Invert colors option

### Motion

- Respect `prefers-reduced-motion`
- Provide static alternatives for all animations
- Recording indicator: also use solid red background (not just animation)

---

## 10. Asset Specifications

### App Icon

| Platform | Size | Notes |
|----------|------|-------|
| iOS | 1024×1024 | No transparency, rounded by system |
| Android | 512×512 | Adaptive icon (foreground + background) |
| Web Favicon | 32×32, 192×192, 512×512 | PNG, include manifest |

### Icon Design

- Symbol: Abstract "W" or eye/witness mark
- Background: Witness Red (#DC2626)
- Foreground: White
- Style: Simple, recognizable at small sizes

### Splash Screen

- Background: #0A0A0A
- Logo: Centered, white
- No tagline (too small to read)

---

## 11. Do's and Don'ts

### Do

- ✓ Use generous whitespace
- ✓ Keep UI minimal during recording
- ✓ Use red sparingly (recording, primary CTA)
- ✓ Test in bright sunlight conditions
- ✓ Provide haptic feedback for key actions
- ✓ Make status visible without reading

### Don't

- ✗ Use light backgrounds (except modals)
- ✗ Add decorative elements
- ✗ Use thin font weights
- ✗ Animate everything
- ✗ Use gradients on interactive elements
- ✗ Hide critical status behind menus

---

## 12. Implementation Checklist

### Android (Current Priority)

- [ ] Update `colors.xml` with full palette
- [ ] Create `themes.xml` with dark theme
- [ ] Implement custom record button drawable
- [ ] Add Lucide icons dependency
- [ ] Create status indicator components
- [ ] Implement typography styles

### iOS (Future)

- [ ] Create color asset catalog
- [ ] Configure custom fonts
- [ ] Build component library in SwiftUI
- [ ] Implement recording button animation

### Web Viewer (Future)

- [ ] Tailwind config with design tokens
- [ ] Component library in React
- [ ] Storybook documentation

---

*This style guide is a living document. Update as the product evolves.*
