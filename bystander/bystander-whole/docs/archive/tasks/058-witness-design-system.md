# Task #58: Witness Design System

**Type:** Design
**Priority:** P0
**Phase:** 1W (Watcher Loop)
**Status:** Done
**Parent Epic:** #43
**Owner:** Claude (TPM)

---

## Description

Establish a platform-neutral design system that ensures brand consistency across Android, iOS, and Web while allowing each platform to feel native within its ecosystem.

---

## Deliverables

### 1. Brand Guide (Shared Layer)

What makes it "Witness" regardless of platform:

- **Color palette** - Primary, secondary, accent, semantic colors (error, success, warning)
- **Dark theme** - Primary theme, with light variant
- **Typography choices** - Font families, scale, weights
- **Iconography style** - Icon family, sizing, stroke weights
- **Voice and tone** - How we communicate (direct, calm, empowering)
- **Logo usage** - Placement, sizing, clear space

### 2. Component Spec (Abstract)

Platform-agnostic component definitions:

- **Buttons** - Primary, secondary, text, icon buttons
- **Inputs** - Text fields, password fields, validation states
- **Cards** - Video cards, contact cards, share cards
- **Lists** - Video lists, contact lists, folder views
- **Player controls** - Play/pause, progress, fullscreen
- **Navigation** - How users move between screens
- **Empty states** - No videos, no contacts, no shares
- **Loading states** - Skeleton screens, spinners, progress
- **Error states** - Network errors, auth errors, playback errors

### 3. Platform Adaptation Notes

How to implement the brand while respecting platform conventions:

#### Android (Material Design)
- Navigation: Bottom nav or drawer
- FAB for primary actions where appropriate
- Material components styling
- System font (Roboto) or custom
- Gesture conventions

#### iOS (Human Interface Guidelines)
- Navigation: Tab bar, navigation controller
- SF Symbols for icons where appropriate
- System font (SF Pro) or custom
- iOS-specific gestures (swipe back, etc.)
- Safe area handling

#### Web (Responsive)
- Navigation: Responsive header/sidebar
- Mouse and touch support
- Keyboard accessibility
- Breakpoints: mobile (<768), tablet (768-1024), desktop (>1024)
- No platform-specific dependencies

### 4. Anti-patterns

What breaks the brand even if "native":
- Inconsistent color usage
- Mixing icon styles
- Different information hierarchy
- Inconsistent terminology
- Breaking core user flows

---

## Approach

1. **Audit current Android app** - Document existing patterns as starting point
2. **Extract and refine** - Identify what's brand vs what's Android-specific
3. **Define platform-neutral spec** - Abstract components and patterns
4. **Add platform adaptation notes** - How each platform implements
5. **Document gaps** - Where Android needs polish (track as Phase 2)

---

## Success Criteria

- [x] Brand guide complete with all visual elements defined
- [x] Component spec covers all UI elements in current app
- [x] Platform adaptation notes for Android, iOS, Web
- [x] Anti-patterns documented
- [ ] Reviewed and approved by the team

**Output:** `docs/design/witness-design-system.md`

---

## Definition of Done

Design system documented, reviewed, ready to guide #50 (Web UX), #38 (iOS), and future Android polish.

---

## Dependencies

- **Blocked by:** None (can start immediately)
- **Blocks:** #50 (Web UX Design)
- **Referenced by:** #38 (iOS feature parity)
