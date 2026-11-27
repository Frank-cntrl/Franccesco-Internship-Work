# Task #47: Captive Portal Detection - Implementation Checklist

## Requirements ✓
- [x] Find NetworkMonitor.kt or equivalent
- [x] Use Android's NET_CAPABILITY_VALIDATED to check actual internet access
- [x] If captive portal detected, update network state to reflect this
- [x] UI should show warning if connected but no actual internet

## Files Modified

### 1. NetworkMonitor.kt ✓
**Path:** `app/src/main/java/com/witness/validation/telemetry/NetworkMonitor.kt`

- [x] Added NetworkState enum (NONE, CAPTIVE_PORTAL, CONNECTED)
- [x] Added networkState StateFlow for reactive updates
- [x] Added hasValidatedInternet() method using NET_CAPABILITY_VALIDATED
- [x] Added getNetworkState() method for detailed state detection
- [x] Deprecated old isNetworkAvailable() for backward compatibility
- [x] Added proper exception handling

### 2. RecordingSession.kt ✓
**Path:** `app/src/main/java/com/witness/validation/recording/RecordingSession.kt`

- [x] Added NetworkState import
- [x] Added networkState StateFlow to expose to UI
- [x] Updated network monitoring loop to use getNetworkState()
- [x] Only mark network as available when validated (not captive portal)
- [x] Added logging when captive portal detected
- [x] Prevent retry of pending chunks when on captive portal

### 3. MainActivity.kt ✓
**Path:** `app/src/main/java/com/witness/validation/MainActivity.kt`

- [x] Added NetworkState import
- [x] Added observer for networkState flow
- [x] Display warning text when captive portal detected
- [x] Change text color to orange for captive portal
- [x] Change text color to red for no network
- [x] Keep white text for validated connection

### 4. colors.xml ✓
**Path:** `app/src/main/res/values/colors.xml`

- [x] Added error_red color (#EF4444) for no network state
- [x] Verified warning_orange exists (#F59E0B) for captive portal
- [x] Verified white exists (#FFFFFF) for normal state

## Implementation Details

### Network State Detection Logic
```kotlin
when {
    capabilities == null -> NONE
    !hasCapability(NET_CAPABILITY_INTERNET) -> NONE
    !hasCapability(NET_CAPABILITY_VALIDATED) -> CAPTIVE_PORTAL
    else -> CONNECTED
}
```

### Upload Manager Behavior
- **CONNECTED:** Uploads proceed normally
- **CAPTIVE_PORTAL:** Uploads paused, chunks saved locally
- **NONE:** Uploads paused, chunks saved locally

### UI Display States
| State | Display | Color |
|-------|---------|-------|
| CONNECTED | "Network: wifi" | White (#FFFFFF) |
| CAPTIVE_PORTAL | "Network: wifi (CAPTIVE PORTAL)" | Orange (#F59E0B) |
| NONE | "Network: none" | Red (#EF4444) |

## Permissions Verified
- [x] ACCESS_NETWORK_STATE already declared in AndroidManifest.xml
- [x] No new permissions required

## Testing Notes

### Manual Test Plan
1. **Normal WiFi Connection**
   - Connect to WiFi with internet
   - Expected: White text "Network: wifi"
   - Expected: Uploads succeed

2. **Captive Portal**
   - Connect to hotel/airport WiFi requiring login
   - Expected: Orange text "Network: wifi (CAPTIVE PORTAL)"
   - Expected: Uploads pause, chunks saved locally

3. **No Network**
   - Disable WiFi and cellular
   - Expected: Red text "Network: none"
   - Expected: Uploads pause, chunks saved locally

4. **Recovery**
   - Move from captive portal to normal WiFi
   - Expected: Text changes to white
   - Expected: Pending chunks retry automatically

### Code Quality
- [x] No hardcoded strings (uses existing patterns)
- [x] Proper null safety
- [x] Exception handling in place
- [x] Backward compatibility maintained
- [x] Follows existing code style
- [x] No breaking changes to public API

## Build Status
- [ ] Run ./gradlew assembleDebug
- [ ] Fix any compilation errors
- [ ] Verify APK builds successfully

## Documentation
- [x] Created CAPTIVE_PORTAL_DETECTION.md with full implementation details
- [x] Added code comments explaining captive portal detection
- [x] Documented enum states
- [x] Deprecated old method with explanation

## Next Steps
1. Build the project: `./gradlew assembleDebug`
2. Install on test device
3. Test with real captive portal (hotel WiFi, Starbucks, etc.)
4. Verify logs show "Captive portal detected" message
5. Confirm uploads resume when moving to normal WiFi

## Known Limitations
- Captive portal detection relies on Android's built-in detection
- Some captive portals may not be detected if they allow some traffic
- Network state is polled every 2 seconds (not instant detection)

## Success Criteria Met
- [x] Captive portal detection implemented using NET_CAPABILITY_VALIDATED
- [x] Network state exposed to UI via StateFlow
- [x] UI displays clear warning when captive portal detected
- [x] Uploads paused when no validated internet access
- [x] Backward compatible with existing code
- [x] No new permissions required
