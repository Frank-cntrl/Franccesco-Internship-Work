# Recording Indicator Size Update - Task #26

## Summary
Updated the recording indicator (red pulsing dot) to meet Android accessibility minimum touch target size of 48dp.

## Changes Made

### 1. activity_home.xml
**File:** `witness-validation/app/src/main/res/layout/activity_home.xml` (Lines 52-57)

**Before:**
```xml
<View
    android:id="@+id/recordingIndicator"
    android:layout_width="12dp"
    android:layout_height="12dp"
    android:layout_marginEnd="8dp"
    android:background="@drawable/recording_indicator" />
```

**After:**
```xml
<View
    android:id="@+id/recordingIndicator"
    android:layout_width="48dp"
    android:layout_height="48dp"
    android:layout_marginEnd="16dp"
    android:background="@drawable/recording_indicator" />
```

**Changes:**
- Width: 12dp → 48dp (4x larger)
- Height: 12dp → 48dp (4x larger)
- Margin: 8dp → 16dp (proportional spacing increase)

### 2. activity_main.xml
**File:** `witness-validation/app/src/main/res/layout/activity_main.xml` (Lines 39-46)

**Before:**
```xml
<View
    android:id="@+id/recordingIndicator"
    android:layout_width="12dp"
    android:layout_height="12dp"
    android:layout_gravity="center_vertical"
    android:layout_marginEnd="8dp"
    android:background="@drawable/recording_indicator"
    android:visibility="gone" />
```

**After:**
```xml
<View
    android:id="@+id/recordingIndicator"
    android:layout_width="48dp"
    android:layout_height="48dp"
    android:layout_gravity="center_vertical"
    android:layout_marginEnd="16dp"
    android:background="@drawable/recording_indicator"
    android:visibility="gone" />
```

**Changes:**
- Width: 12dp → 48dp (4x larger)
- Height: 12dp → 48dp (4x larger)
- Margin: 8dp → 16dp (proportional spacing increase)

## Technical Details

### Drawable
The recording indicator drawable (`recording_indicator.xml`) is a simple red oval shape that automatically scales to the View's dimensions:

```xml
<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="oval">
    <solid android:color="@color/recording_red" />
</shape>
```

No changes needed - it will render at 48x48dp.

### Animation
The recording indicator uses a pulse animation defined in `HomeActivity.kt` (lines 581-593):

```kotlin
private fun startRecordingPulseAnimation() {
    recordingPulseAnimator?.cancel()
    recordingPulseAnimator = ObjectAnimator.ofFloat(
        binding.recordingIndicator,
        "alpha",
        1f, 0.3f
    ).apply {
        duration = 800
        repeatMode = ValueAnimator.REVERSE
        repeatCount = ValueAnimator.INFINITE
        start()
    }
}
```

This animation will continue to work with the larger 48dp size - it animates alpha (opacity) from 100% to 30% and back, creating a pulsing effect.

## Requirements Met

✓ **Size:** 48dp x 48dp (meets Android accessibility minimum touch target)
✓ **Visibility:** Red oval shape is clearly visible
✓ **Animation:** Pulse animation continues to work (alpha fade effect)
✓ **Consistency:** Applied to both activity_home.xml and activity_main.xml
✓ **Proportional Spacing:** Margin adjusted from 8dp to 16dp to maintain visual balance

## Testing Checklist

- [ ] Build succeeds without errors
- [ ] App launches successfully
- [ ] Recording overlay displays correctly during recording
- [ ] Recording indicator is clearly visible at 48dp size
- [ ] Pulse animation works smoothly
- [ ] Indicator is visible on different screen sizes
- [ ] No layout overflow or text overlap

## Notes

- The 48dp size meets the minimum touch target recommendation from Android Material Design Guidelines
- The red color (#DC2626 - "witness_red") provides good contrast in bright conditions
- The pulse animation improves visibility by drawing attention to the recording status
- Larger indicator size makes it easier to see recording status at a glance, which is critical for users documenting encounters with authorities
