# Task #58: Android UX Audit for Design System

**Completed:** 2026-02-03
**Status:** Done - Audit phase complete, ready to synthesize into design system

---

## Summary

The Witness Android app uses a **dark-first, premium design system** with:
- Consistent color palette (Witness Red `#DC2626`, dark backgrounds, light text)
- Comprehensive typography scale (serif for headlines, sans-serif for body)
- Systematic spacing based on 4dp unit
- Material Design 3 components with custom styling
- Bottom navigation for main app structure

---

## 1. Color Palette

### Core Brand Colors
| Name | Hex | Usage |
|------|-----|-------|
| **Witness Red** | `#DC2626` | Primary CTAs, recording state, alerts |
| Red Light | `#EF4444` | Hover/light variant |
| Red Dark | `#B91C1C` | Pressed state |
| Accent Blue | `#3B82F6` | Secondary accents, links |
| Success Green | `#22C55E` | Sync confirmed, ready states |
| Warning Amber | `#F59E0B` | Caution, emergency states |

### Dark Theme Foundation
| Name | Hex | Usage |
|------|-----|-------|
| **Background** | `#0A0A0A` | Primary screen background |
| Surface Dark | `#1A1A1A` | Elevated surfaces, cards |
| Surface Elevated | `#262626` | Higher elevation, inputs |
| Border | `#333333` | Subtle dividers, strokes |

### Text Colors (on dark)
| Name | Hex | Usage |
|------|-----|-------|
| Primary | `#F5F5F4` | Main text, headlines |
| Secondary | `#A3A3A3` | Supporting text, labels |
| Tertiary | `#737373` | Disabled, hints, metadata |

---

## 2. Typography Scale

### Typefaces
- **Display/Headlines:** Serif (Newsreader) - Trust and authority
- **Body/UI:** Sans-serif (DM Sans) - Clarity and interface
- **Monospace:** System - Technical data, timestamps

### Scale
| Name | Size | Weight | Use |
|------|------|--------|-----|
| Display Large | 28sp | 600 | Hero headlines |
| Display | 24sp | 500 | Section headers |
| Headline | 20sp | 600 | Card titles, screen headers |
| Title | 18sp | 500 | Subsections |
| Body Large | 18sp | 400 | Lead paragraphs |
| Body | 16sp | 400 | Primary content |
| Body Small | 14sp | 400 | Secondary content |
| Caption | 13sp | 500 | Labels, metadata |
| Overline | 11sp | 600 | Category labels (uppercase) |
| Button | 16sp | 500 | Button text |

---

## 3. Spacing System

**Base Unit:** 4dp

| Token | Value | Usage |
|-------|-------|-------|
| space_2 | 8dp | Icon gap, related items |
| space_3 | 12dp | Component padding |
| space_4 | 16dp | Standard padding |
| space_5 | 20dp | Card padding |
| space_6 | 24dp | Screen edges, sections |
| space_8 | 32dp | Large spacing |

### Touch Targets
- Minimum: 44dp
- Standard: 48dp
- Large: 56dp

### Corner Radius
- Small: 4dp
- Medium: 8dp (buttons, inputs)
- Large: 12dp (cards)
- Pill: 20dp

---

## 4. Component Inventory

### Buttons
| Type | Background | Border | Height |
|------|------------|--------|--------|
| Primary | `#DC2626` | None | 48-56dp |
| Secondary | Transparent | 1dp `#333333` | 48dp |
| Text/Borderless | None | None | 48dp |

### Input Fields
- Background: `#262626`
- Border: 1dp `#333333` (default), `#DC2626` (focused)
- Corner radius: 8dp
- Height: 48dp

### Cards
- Background: `#1A1A1A`
- Border: 1dp `#333333`
- Corner radius: 12dp
- Padding: 20dp

### Record Button (Hero)
- Size: 140dp diameter
- Background: `#DC2626`
- Border: 4dp white at 10% opacity
- Glow: Radial gradient red

---

## 5. Navigation Pattern

**Type:** Bottom Navigation (Material Design 3)

| Item | Icon | Label |
|------|------|-------|
| Record | Camera | Record |
| Library | Collection | Library |
| Settings | Gear | Settings |

- Background: `#0A0A0A`
- Inactive: `#737373`
- Active: `#F5F5F4` (Record uses `#DC2626`)
- Height: 56dp

---

## 6. State Patterns

### Loading
- ProgressBar, indeterminate
- Color: `#DC2626`
- Size: 48dp, centered

### Empty States
- Centered vertical layout
- Icon (optional) + Title + Description
- Title: Headline style
- Description: BodySmall, secondary color

### Error States
- Red text (`#DC2626`)
- Below form fields
- BodySmall typography

### Success States
- Green checkmark icon
- Green text (`#22C55E`)

### Warning States
- Amber background (`#1AFFB300`)
- Amber border (`#33FFB300`)

---

## 7. Icon System

- Custom Material Design 3-inspired SVG icons
- Sizes: 20dp (compact), 24dp (base), 32dp (feature), 48dp (large)
- Tint: Primary text color default, contextual for status

---

## 8. Gaps & Inconsistencies

### Inconsistencies Found
1. Button styling variance (some custom drawables, some Material)
2. Text color sometimes hardcoded vs. referencing resources
3. Elevation scale not clearly established
4. Icon tinting approach inconsistent
5. Dialog styling not consistently applied

### Gaps for Design System
1. No skeleton loading states
2. No animation library/tokens
3. No high-contrast/accessibility variants
4. Limited micro-interactions defined
5. No responsive grid for tablets
6. No component documentation

---

## 9. Recommendations for Design System (#58)

### Priority 1: Standardization
- Create unified button component spec
- Define consistent input field styling
- Establish standard card/container styles

### Priority 2: Platform Extension
- Document as Living Guide (exportable tokens)
- Create iOS equivalent (HIG-aligned)
- Define web component library

### Priority 3: Accessibility
- Add high-contrast color variants
- Define animation/motion preferences
- Improve color contrast ratios

---

## File References

**Key Resource Files:**
- Colors: `app/src/main/res/values/colors.xml`
- Typography: `app/src/main/res/values/styles.xml`
- Themes: `app/src/main/res/values/themes.xml`
- Dimensions: `app/src/main/res/values/dimens.xml`
- Drawables: `app/src/main/res/drawable/` (37 files)
