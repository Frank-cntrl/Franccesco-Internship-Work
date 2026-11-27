# Captive Portal Detection Implementation

## Overview
Added captive portal detection to prevent silent upload failures when the device is connected to a network but doesn't have actual internet access (e.g., hotel WiFi, airport WiFi requiring login).

## Problem Solved
Previously, `NetworkMonitor.isNetworkAvailable()` only checked `NET_CAPABILITY_INTERNET`, which returns true even when connected to a captive portal. This caused uploads to fail silently because the app thought it had internet access.

## Solution
Use Android's `NET_CAPABILITY_VALIDATED` capability to detect actual internet connectivity, not just network connection.

## Changes Made

### 1. NetworkMonitor.kt
**Location:** `app/src/main/java/com/witness/validation/telemetry/NetworkMonitor.kt`

**New Features:**
- Added `NetworkState` enum with three states:
  - `NONE` - No network connection
  - `CAPTIVE_PORTAL` - Connected to network but no validated internet (behind captive portal)
  - `CONNECTED` - Connected with validated internet access

- Added `networkState: StateFlow<NetworkState>` for reactive state observation

- Added `hasValidatedInternet()` method - checks `NET_CAPABILITY_VALIDATED`

- Added `getNetworkState()` method - returns detailed network state and updates the internal flow

- Deprecated old `isNetworkAvailable()` method in favor of `getNetworkState()`

**Implementation Details:**
```kotlin
fun getNetworkState(): NetworkState {
    val capabilities = connectivityManager.getNetworkCapabilities(network)

    when {
        capabilities == null -> NetworkState.NONE
        !capabilities.hasCapability(NET_CAPABILITY_INTERNET) -> NetworkState.NONE
        !capabilities.hasCapability(NET_CAPABILITY_VALIDATED) -> NetworkState.CAPTIVE_PORTAL
        else -> NetworkState.CONNECTED
    }
}
```

### 2. RecordingSession.kt
**Location:** `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`

**Changes:**
- Added `networkState: StateFlow<NetworkState>` to expose network state to UI
- Updated network monitoring loop (line 286-307) to:
  - Call `getNetworkState()` instead of `isNetworkAvailable()`
  - Only mark network as available when `NetworkState.CONNECTED` (not captive portal)
  - Pause uploads when captive portal detected
  - Log warnings when captive portal detected
  - Only retry pending chunks when network is validated (not captive portal)

**Before:**
```kotlin
val isAvailable = networkMonitor.isNetworkAvailable()
uploadManager.isNetworkAvailable = isAvailable
```

**After:**
```kotlin
val state = networkMonitor.getNetworkState()
val hasValidInternet = state == NetworkState.CONNECTED
uploadManager.isNetworkAvailable = hasValidInternet

if (state == NetworkState.CAPTIVE_PORTAL) {
    Log.w(TAG, "Captive portal detected - uploads paused")
}
```

### 3. MainActivity.kt
**Location:** `app/src/main/java/com/witness/validation/MainActivity.kt`

**Changes:**
- Added observer for `networkState` flow (line 250-276)
- Updates network status text color based on state:
  - `CAPTIVE_PORTAL` - Orange warning color + "(CAPTIVE PORTAL)" text
  - `NONE` - Red error color + "none" text
  - `CONNECTED` - White text (normal)

**UI Behavior:**
```
Network: wifi               → Connected (white text)
Network: wifi (CAPTIVE PORTAL) → Captive portal (orange text)
Network: none               → No connection (red text)
```

### 4. colors.xml
**Location:** `app/src/main/res/values/colors.xml`

**Added:**
- `error_red` color (#EF4444) for displaying "no network" state

**Existing colors used:**
- `warning_orange` (#F59E0B) for captive portal warning
- `white` (#FFFFFF) for normal connected state

## Permissions Required
No new permissions needed. Uses existing `ACCESS_NETWORK_STATE` permission declared in AndroidManifest.xml (line 10).

## Testing Recommendations

### Manual Testing
1. **Normal WiFi:** Connect to WiFi with internet → Should show "Network: wifi" in white
2. **Captive Portal:** Connect to hotel/airport WiFi requiring login → Should show "Network: wifi (CAPTIVE PORTAL)" in orange
3. **No Network:** Turn off WiFi and cellular → Should show "Network: none" in red
4. **Upload Behavior:**
   - Start recording on normal WiFi → chunks upload normally
   - Switch to captive portal → uploads pause, chunks saved locally
   - Restore normal WiFi → pending chunks retry automatically

### Automated Testing
Create unit tests for `NetworkMonitor.getNetworkState()`:
```kotlin
@Test
fun `captive portal detected when connected but not validated`() {
    // Mock NetworkCapabilities with INTERNET but not VALIDATED
    val state = networkMonitor.getNetworkState()
    assertEquals(NetworkState.CAPTIVE_PORTAL, state)
}
```

## Edge Cases Handled
1. **Network state exceptions** - Caught and return `NetworkState.NONE`
2. **Null capabilities** - Treated as `NetworkState.NONE`
3. **State transitions** - StateFlow ensures UI always reflects current state
4. **Pending chunks** - Retained locally until network validated

## Performance Impact
- Minimal - checking `NET_CAPABILITY_VALIDATED` is same cost as checking `NET_CAPABILITY_INTERNET`
- Network state checked every 2 seconds (existing interval, not changed)
- StateFlow updates only when state changes (not every poll)

## Backward Compatibility
- Old `isNetworkAvailable()` method still exists (deprecated) for compatibility
- Existing code continues to work, new code should use `getNetworkState()`

## Security Considerations
- Does not attempt to bypass captive portals (by design)
- Does not modify network state or settings
- Read-only network monitoring
- No sensitive data exposed in network state

## Future Improvements
1. Add notification when captive portal detected with action to open browser
2. Track time spent in captive portal state in metrics
3. Add user preference for behavior on captive portal (pause vs. continue trying)
4. Estimate data cost when on cellular and warn user

## References
- Android NetworkCapabilities documentation: https://developer.android.com/reference/android/net/NetworkCapabilities
- `NET_CAPABILITY_VALIDATED` - Indicates that connectivity on this network was successfully validated
- Captive portal detection happens automatically in Android ConnectivityService
