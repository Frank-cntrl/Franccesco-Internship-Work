# Permission Denial Dead-End Fix

## Problem
When users denied camera/microphone permissions, they were stuck with no way to proceed. The app only showed a toast and updated status text to "Permissions denied", leaving users in a dead-end state.

## Solution
Implemented comprehensive permission handling that:
1. Detects if permissions were denied
2. Shows clear explanation of why permissions are needed
3. Provides recovery path via Settings
4. Handles "Don't ask again" scenario gracefully
5. Re-checks permissions when returning from Settings

## Changes Made

### 1. String Resources (strings.xml)
Added new strings for permission dialogs:
- `permissions_denied_title`: "Permissions Required"
- `permissions_denied_message`: Clear explanation that camera/mic are needed
- `permissions_denied_rationale`: Detailed breakdown of each permission
- `open_settings`: Button to open app settings
- `exit`: Button to exit app

### 2. MainActivity.kt
**Imports added:**
- `android.net.Uri`
- `android.provider.Settings`
- `androidx.appcompat.app.AlertDialog`

**New methods:**
- `handlePermissionDenied()`: Main handler for permission denial
  - Identifies which permissions were denied
  - Checks if "Don't ask again" was selected
  - Routes to appropriate dialog

- `showPermissionRationaleDialog()`: Shown on first denial
  - Explains why permissions are needed
  - Offers to retry permission request
  - Provides exit option

- `showPermissionSettingsDialog()`: Shown when "Don't ask again" is set
  - Explains permissions are needed
  - Directs user to open Settings
  - Provides exit option

- `openAppSettings()`: Opens app's settings page
  - Uses ACTION_APPLICATION_DETAILS_SETTINGS intent
  - User can manually grant permissions

**Modified methods:**
- `onRequestPermissionsResult()`: Now calls `handlePermissionDenied()` instead of just showing toast
- `onResume()`: Checks if permissions were granted while in Settings and updates UI accordingly

### 3. HomeActivity.kt
**Imports added:**
- `android.net.Uri`
- `android.provider.Settings`

**New methods:**
Same as MainActivity.kt:
- `handlePermissionDenied()`
- `showPermissionRationaleDialog()` (uses app theme for dialog)
- `showPermissionSettingsDialog()` (uses app theme for dialog)
- `openAppSettings()`

**Modified methods:**
- `onRequestPermissionsResult()`: Now calls `handlePermissionDenied()` instead of just showing toast
- `onResume()`: Checks if permissions were granted while in Settings and updates UI accordingly

## User Flow

### First Permission Denial
1. User denies permission
2. Dialog appears: "Permissions Required"
   - Message explains why camera/mic are needed
   - Rationale lists each permission and its purpose
   - "Grant Permissions" button → re-requests permissions
   - "Exit" button → closes app

### "Don't Ask Again" Scenario
1. User denies permission and checks "Don't ask again"
2. Dialog appears: "Permissions Required"
   - Message explains why camera/mic are needed
   - Instructs user to enable in Settings
   - "Open Settings" button → opens app settings
   - "Exit" button → closes app

### Returning from Settings
1. User grants permissions in Settings
2. Returns to app
3. `onResume()` detects permissions are now granted
4. Updates UI: "Ready to record"
5. Enables record button
6. Initializes camera if surface is ready

### Still Missing Permissions
1. User returns from Settings without granting
2. `onResume()` detects permissions still missing
3. Updates UI: "Permissions required"
4. Keeps record button disabled

## Technical Details

### Permission Detection Logic
```kotlin
val shouldShowRationale = deniedPermissions.any { permission ->
    ActivityCompat.shouldShowRequestPermissionRationale(this, permission)
}
```

- `shouldShowRationale = true`: First denial, can re-request
- `shouldShowRationale = false`: "Don't ask again" selected, must use Settings

### Dialog Behavior
- **Non-cancelable**: User must make a choice (can't dismiss without action)
- **Themed**: HomeActivity uses `R.style.Theme_WitnessValidation_Dialog` for consistency
- **Action-oriented**: Clear buttons with specific outcomes

### UI State Management
- Record button disabled when permissions missing
- Status text updated to show permission requirement
- State persists across activity lifecycle
- Automatically recovers when permissions granted

## Testing Checklist

### Scenario 1: First Denial
- [ ] Deny camera permission
- [ ] Dialog appears with explanation
- [ ] Tap "Grant Permissions"
- [ ] Permission prompt appears again
- [ ] Grant permission
- [ ] App initializes and shows "Ready to record"

### Scenario 2: Don't Ask Again
- [ ] Deny permission and check "Don't ask again"
- [ ] Dialog appears directing to Settings
- [ ] Tap "Open Settings"
- [ ] Settings app opens to Witness permissions
- [ ] Grant all permissions
- [ ] Return to Witness
- [ ] App detects permissions and initializes

### Scenario 3: Exit After Denial
- [ ] Deny permission
- [ ] Tap "Exit" in dialog
- [ ] App closes cleanly

### Scenario 4: Return Without Granting
- [ ] Deny permission with "Don't ask again"
- [ ] Tap "Open Settings"
- [ ] Return to Witness without granting
- [ ] UI shows "Permissions required"
- [ ] Record button remains disabled

### Scenario 5: MainActivity Flow
- [ ] Test all above scenarios in MainActivity (not just HomeActivity)
- [ ] Verify consistent behavior

## Build Status
Awaiting Android build to confirm compilation.

## Alignment with Project Values
This fix aligns with Witness's core principle: **Don't leave people powerless**.

From CLAUDE.md:
> "Recording police is a constitutional right. Never hedge on this."

Permission requests can be intimidating, especially in high-pressure situations. This fix ensures:
1. **Clear communication**: No jargon, just "here's why we need this"
2. **No dead ends**: Always provide a path forward
3. **Respect user agency**: Exit option available if they're not comfortable
4. **Practical preparation**: If you can't grant permissions, you can't record evidence

The app doesn't guilt-trip or use dark patterns. It states facts:
- "Witness needs camera access to record video evidence."
- If denied: here's how to fix it, or you can exit.

This is consistent with the principle: **Preparation is not paranoia**.
