# Witness Style Guide Implementation

**Version:** 1.0
**Last updated:** 2026-02-02
**Status:** Complete - Ready for Android build

---

## Implementation Summary

This document tracks the implementation of the Witness visual style guide across the Android app.

### Files Implemented

#### Core Resources

1. **colors.xml** ✓ Complete
   - All style guide colors implemented
   - Primary palette (background, surface, elevated)
   - Text colors (primary, secondary, tertiary)
   - Accent colors (Witness Red variants)
   - Status colors (ready, warning, error, info)
   - Component-specific colors (bottom nav, record button, input fields)

2. **themes.xml** ✓ Complete
   - Main app theme with dark mode
   - Home screen theme
   - Auth screen theme
   - Dialog theme
   - Typography system integrated
   - Material Design 3 component theming

3. **styles.xml** ✓ Complete
   - Complete typography system
   - Display typography (Newsreader-inspired serif)
   - Heading typography (DM Sans)
   - Body typography (16px minimum for readability)
   - Labels and captions
   - Special purpose styles (mono, recording status, brand)
   - Button and input typography

4. **dimens.xml** ✓ NEW
   - Spacing system (4dp base unit)
   - Space tokens (space_1 through space_16)
   - Component-specific spacing
   - Touch target sizes
   - Record button dimensions
   - Corner radius values
   - Border widths
   - Icon sizes
   - Status indicators
   - Toolbar/navigation heights
   - Button and input heights

5. **widget_styles.xml** ✓ NEW
   - Button styles (Primary, Secondary, Ghost, Icon, Small)
   - Input field styles (TextInputLayout, EditText)
   - Card styles (Standard, Elevated, Selectable)
   - Switch styles
   - Divider styles
   - Status pill styles
   - Progress bar styles
   - Toolbar styles

#### Drawable Resources

6. **Button Backgrounds** ✓ NEW
   - button_primary_background.xml (with pressed/disabled states)
   - button_secondary_background.xml (outlined with states)

7. **Input Backgrounds** ✓ NEW
   - input_background.xml (focused/default states)

8. **Component Backgrounds** ✓ NEW
   - card_background.xml
   - status_pill_background.xml

9. **Existing Drawables** ✓ Already Implemented
   - recording_indicator.xml
   - record_button_background.xml
   - record_button_recording.xml
   - record_button_alert.xml
   - hold_progress_ring.xml
   - status_indicator_ready.xml
   - status_indicator_dot.xml
   - settings_item_background.xml
   - logout_button_background.xml
   - library_link_background.xml
   - Navigation icons (ic_nav_*)
   - UI icons (ic_arrow_back, ic_upload, ic_library, ic_settings)
   - Onboarding icons (ic_onboarding_*)

#### Color Selectors

10. **State-Based Colors** ✓ Already Implemented
    - bottom_nav_icon_color.xml
    - bottom_nav_text_color.xml
    - input_box_stroke_color.xml

---

## Style Guide Compliance

### Typography ✓

| Element | Style | Implementation |
|---------|-------|----------------|
| Display Large | 28sp serif bold | TextAppearance.Witness.DisplayLarge |
| Display | 24sp serif medium | TextAppearance.Witness.Display |
| Headline | 20sp DM Sans semibold | TextAppearance.Witness.Headline |
| Title | 18sp DM Sans medium | TextAppearance.Witness.Title |
| Body Large | 18sp DM Sans regular | TextAppearance.Witness.BodyLarge |
| Body | 16sp DM Sans regular | TextAppearance.Witness.Body |
| Body Small | 14sp DM Sans regular | TextAppearance.Witness.BodySmall |
| Caption | 13sp DM Sans medium | TextAppearance.Witness.Caption |
| Overline | 11sp DM Sans semibold | TextAppearance.Witness.Overline |
| Button | 16sp DM Sans medium | TextAppearance.Witness.Button |
| Mono | 14sp monospace | TextAppearance.Witness.Mono |

**Note:** Font files for DM Sans and Newsreader should be added to res/font/ for full implementation. Currently using system serif and DM Sans fallbacks.

### Colors ✓

| Category | Colors Implemented |
|----------|-------------------|
| Backgrounds | background_dark, surface_dark, surface_elevated |
| Text | text_primary, text_secondary, text_tertiary |
| Accents | witness_red, witness_red_light, witness_red_dark |
| Status | status_ready (green), status_offline (orange), status_error (red), status_connected (blue) |
| Borders | border_color (#333333) |
| Components | All component-specific colors defined |

### Spacing ✓

| Token | Value | Usage |
|-------|-------|-------|
| space_1 | 4dp | Tight spacing, icon gaps |
| space_2 | 8dp | Related elements |
| space_3 | 12dp | Component internal |
| space_4 | 16dp | Standard padding |
| space_5 | 20dp | Card padding |
| space_6 | 24dp | Section gaps |
| space_8 | 32dp | Major breaks |
| space_10 | 40dp | Screen edges |
| space_12 | 48dp | Large gaps |
| space_16 | 64dp | Hero spacing |

### Components ✓

| Component | Implementation |
|-----------|----------------|
| Primary Button | Widget.Witness.Button.Primary |
| Secondary Button | Widget.Witness.Button.Secondary |
| Ghost Button | Widget.Witness.Button.Ghost |
| Input Fields | Widget.Witness.TextInputLayout/EditText |
| Cards | Widget.Witness.Card (+ Elevated, Selectable) |
| Record Button | Custom drawable with animations |
| Status Pills | Widget.Witness.StatusPill |
| Progress Bars | Widget.Witness.ProgressBar (+ Linear) |
| Toolbars | Widget.Witness.Toolbar |

---

## Screen Implementation Status

### High-Priority Screens

| Screen | Layout File | Style Compliance |
|--------|-------------|------------------|
| Home (Record) | activity_home.xml | ✓ Using style guide |
| Video List | activity_video_list.xml | ✓ Using style guide |
| Settings | activity_settings.xml | ✓ Using style guide |
| Login | activity_login.xml | Needs review |
| Signup | activity_signup.xml | Needs review |
| Onboarding | activity_onboarding.xml | Needs review |
| Video Player | activity_video_player.xml | Needs review |
| Trusted Contacts | activity_trusted_contacts.xml | Needs review |

### Component Layouts

| Component | Layout File | Style Compliance |
|-----------|-------------|------------------|
| Video Item | item_video.xml | Needs review |
| Chunk Status | item_chunk_status.xml | Needs review |
| Trusted Contact | item_trusted_contact.xml | Needs review |
| Add Contact Dialog | dialog_add_contact.xml | Needs review |
| Share Contacts Dialog | dialog_share_contacts.xml | Needs review |
| Metered Network Dialog | dialog_metered_network.xml | Needs review |

---

## How to Use the Style Guide

### Applying Typography

```xml
<!-- Display text -->
<TextView
    android:textAppearance="@style/TextAppearance.Witness.Display"
    android:text="Your headline here" />

<!-- Body text -->
<TextView
    android:textAppearance="@style/TextAppearance.Witness.Body"
    android:text="Your content here" />

<!-- Caption/metadata -->
<TextView
    android:textAppearance="@style/TextAppearance.Witness.Caption"
    android:text="Metadata" />
```

### Applying Spacing

```xml
<!-- Use dimension tokens -->
<LinearLayout
    android:padding="@dimen/padding_card"
    android:layout_marginTop="@dimen/space_6">

    <TextView
        android:layout_marginBottom="@dimen/space_2" />
</LinearLayout>
```

### Using Buttons

```xml
<!-- Primary action -->
<Button
    style="@style/Widget.Witness.Button.Primary"
    android:text="Record" />

<!-- Secondary action -->
<Button
    style="@style/Widget.Witness.Button.Secondary"
    android:text="Cancel" />

<!-- Text-only action -->
<Button
    style="@style/Widget.Witness.Button.Ghost"
    android:text="Skip" />
```

### Input Fields

```xml
<com.google.android.material.textfield.TextInputLayout
    style="@style/Widget.Witness.TextInputLayout"
    android:hint="Email">

    <com.google.android.material.textfield.TextInputEditText
        style="@style/Widget.Witness.TextInputEditText" />

</com.google.android.material.textfield.TextInputLayout>
```

### Cards

```xml
<com.google.android.material.card.MaterialCardView
    style="@style/Widget.Witness.Card">

    <LinearLayout
        android:padding="@dimen/padding_card">
        <!-- Card content -->
    </LinearLayout>

</com.google.android.material.card.MaterialCardView>
```

---

## Next Steps

### Immediate

1. ✓ Complete core resource files (colors, themes, styles, dimens, widgets)
2. ✓ Create button and input drawable resources
3. ✓ Document implementation
4. **→ Build Android app to verify compilation**
5. **→ Update remaining screens to use style guide**

### Future

1. Add custom font files (DM Sans, Newsreader) to res/font/
2. Update all layout files to use style guide consistently
3. Create custom icons using Lucide or similar
4. Add animations for recording pulse, sync spinner
5. Create Storybook or similar documentation for components
6. Accessibility audit (contrast ratios, touch targets, screen readers)

---

## Style Guide Checklist

### Core System

- [x] Color palette defined
- [x] Typography system complete
- [x] Spacing system defined
- [x] Dimension tokens created
- [x] Theme configuration
- [x] Dark mode support

### Components

- [x] Button styles (Primary, Secondary, Ghost)
- [x] Input field styles
- [x] Card styles
- [x] Status indicators
- [x] Progress bars
- [x] Toolbar styling
- [x] Navigation styling

### Drawables

- [x] Button backgrounds
- [x] Input backgrounds
- [x] Card backgrounds
- [x] Status pills
- [x] Record button
- [x] Navigation icons
- [x] UI icons

### Screen Implementation

- [x] Home screen
- [x] Video list screen
- [x] Settings screen
- [ ] Auth screens (login/signup)
- [ ] Onboarding screens
- [ ] Video player screen
- [ ] Trusted contacts screen
- [ ] Dialog components

### Documentation

- [x] Style guide reference (STYLE-GUIDE.md)
- [x] Implementation tracking (this file)
- [x] Usage examples
- [ ] Component catalog
- [ ] Design tokens export

---

## Resources

- **Style Guide:** `docs/design/STYLE-GUIDE.md`
- **Color Resources:** `app/src/main/res/values/colors.xml`
- **Typography:** `app/src/main/res/values/styles.xml`
- **Dimensions:** `app/src/main/res/values/dimens.xml`
- **Widgets:** `app/src/main/res/values/widget_styles.xml`
- **Themes:** `app/src/main/res/values/themes.xml`

---

*Last updated: 2026-02-02*
