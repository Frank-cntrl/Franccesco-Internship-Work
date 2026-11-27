# Emergency Alert Testing Guide

## Pre-Testing Checklist

Before testing emergency alert functionality, ensure:

- [ ] Backend is deployed to Cloudflare Workers
- [ ] Android app is built and installed on test device
- [ ] Test user account is created and logged in
- [ ] At least one trusted contact is configured
- [ ] Location permission is granted (for full test)

## Test Scenarios

### Scenario 1: Basic Emergency Alert (Happy Path)

**Setup:**
- 1 user account with 1 trusted contact
- Location permission granted
- Network connectivity available

**Steps:**
1. Open Witness app
2. Tap and hold record button
3. Count to 3 seconds while holding
4. Observe progress ring filling
5. Feel haptic feedback at 3 seconds
6. Release button (or keep holding)

**Expected Results:**
- ✓ Progress ring fills smoothly from 0% to 100% over 3 seconds
- ✓ Strong haptic feedback at 3 seconds
- ✓ Record button turns orange (alert state)
- ✓ Recording starts immediately
- ✓ Toast appears: "Emergency alert activated"
- ✓ Second toast appears: "Alert sent to 1 contact(s) (with location)"
- ✓ Camera preview shows
- ✓ Recording timer starts counting

**Logs to check:**
```
I/HomeActivity: Emergency alert triggered - notifying trusted contacts
I/EmergencyAlertService: Using GPS location: [lat],[lng]
I/HomeActivity: Emergency alert sent: 1/1 contacts
```

### Scenario 2: No Trusted Contacts

**Setup:**
- User account with NO trusted contacts configured
- Location permission granted

**Steps:**
1. Hold record button for 3 seconds

**Expected Results:**
- ✓ Recording starts
- ✓ Toast: "Emergency alert activated (no contacts configured)"
- ✓ No error messages

**Logs:**
```
I/HomeActivity: Emergency alert triggered - notifying trusted contacts
W/HomeActivity: Emergency alert: 0/0 contacts notified
```

### Scenario 3: Location Permission Denied

**Setup:**
- 1 trusted contact
- Location permission DENIED

**Steps:**
1. Deny location permission in system settings
2. Hold record button for 3 seconds

**Expected Results:**
- ✓ Recording starts
- ✓ Alert sent WITHOUT location
- ✓ Toast: "Alert sent to 1 contact(s)" (no location note)

**Logs:**
```
D/EmergencyAlertService: Location permission not granted, alert will be sent without location
I/HomeActivity: Emergency alert sent: 1/1 contacts
```

### Scenario 4: Offline Mode

**Setup:**
- 1 trusted contact
- Enable airplane mode (no network)

**Steps:**
1. Enable airplane mode
2. Hold record button for 3 seconds

**Expected Results:**
- ✓ Recording starts (recording works offline)
- ✓ Alert attempt fails
- ✓ Toast: "Emergency alert failed: Network error" (or similar)

**Logs:**
```
E/EmergencyAlertService: Emergency alert exception: IOException: Network unavailable
E/HomeActivity: Emergency alert failed: Network error
```

### Scenario 5: Multiple Trusted Contacts

**Setup:**
- 3 trusted contacts configured
- Location permission granted

**Steps:**
1. Hold record button for 3 seconds

**Expected Results:**
- ✓ Toast: "Alert sent to 3 contact(s) (with location)"

**Logs:**
```
I/HomeActivity: Emergency alert sent: 3/3 contacts
```

### Scenario 6: Tap Without Holding (No Alert)

**Setup:**
- 1 trusted contact

**Steps:**
1. Tap record button (release immediately, < 3 seconds)

**Expected Results:**
- ✓ Recording starts
- ✓ NO emergency alert sent
- ✓ Button is red (normal recording state)
- ✓ NO toast about alert

**Logs:**
```
I/HomeActivity: Starting normal recording
```

### Scenario 7: Auth Token Expired

**Setup:**
- Auth token is expired or invalid
- 1 trusted contact

**Steps:**
1. Manually expire token (or wait for expiration)
2. Hold record button for 3 seconds

**Expected Results:**
- ✓ Recording starts
- ✓ Alert fails with auth error
- ✓ Toast: "Emergency alert failed: Not authenticated"

**Logs:**
```
E/EmergencyAlertService: No auth token available
E/HomeActivity: Emergency alert failed: Not authenticated
```

## Backend API Testing

### Test 1: Valid Alert Request

```bash
# Set your values
TOKEN="your-access-token"
VIDEO_ID="20260202-143052-a7b3-m0800"
ENDPOINT="https://YOUR_WORKERS_DEV.workers.dev"

# Send alert
curl -X POST "$ENDPOINT/emergency/alert" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "video_id": "'$VIDEO_ID'",
    "location": {
      "latitude": 37.7749,
      "longitude": -122.4194
    },
    "message": "Test emergency alert"
  }' \
  -w "\nHTTP Status: %{http_code}\n"
```

**Expected Response:**
```json
{
  "success": true,
  "notified_count": 2,
  "total_contacts": 2,
  "inbox_ids": ["uuid-1", "uuid-2"]
}
HTTP Status: 200
```

### Test 2: Invalid Video ID

```bash
curl -X POST "$ENDPOINT/emergency/alert" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "video_id": "invalid-video-id"
  }' \
  -w "\nHTTP Status: %{http_code}\n"
```

**Expected Response:**
```json
{
  "error": "Video not found or access denied"
}
HTTP Status: 404
```

### Test 3: No Auth Token

```bash
curl -X POST "$ENDPOINT/emergency/alert" \
  -H "Content-Type: application/json" \
  -d '{
    "video_id": "'$VIDEO_ID'"
  }' \
  -w "\nHTTP Status: %{http_code}\n"
```

**Expected Response:**
```json
{
  "error": "Unauthorized"
}
HTTP Status: 401
```

### Test 4: Malformed Request

```bash
curl -X POST "$ENDPOINT/emergency/alert" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "invalid_field": "value"
  }' \
  -w "\nHTTP Status: %{http_code}\n"
```

**Expected Response:**
```json
{
  "error": "video_id is required"
}
HTTP Status: 400
```

## Integration Testing

### End-to-End Test

**Prerequisites:**
- 2 physical devices or emulators
- Device A: User who will trigger alert
- Device B: Trusted contact (when FCM configured)

**Steps:**

1. **Device A - Setup:**
   - Log in as User A
   - Create trusted contact with Device B's inbox_id
   - Grant location permission

2. **Device B - Setup:**
   - Log in as User B
   - Register inbox with push token
   - Enable push notifications

3. **Device A - Trigger Alert:**
   - Hold record button for 3 seconds
   - Observe: Recording starts, alert toast shows

4. **Device B - Verify Receipt:**
   - (When FCM configured) Receive push notification
   - Notification shows: "Emergency Alert"
   - Tap notification → Opens video link

**Expected Timeline:**
```
T+0s:   Device A - User holds button
T+3s:   Device A - Haptic feedback, recording starts
T+3.1s: Device A - Alert sent to backend
T+3.3s: Backend - Push sent to FCM
T+3.5s: Device B - Notification received
T+3.8s: Device A - Toast confirms "Alert sent to 1 contact(s)"
```

## Performance Testing

### Latency Measurements

**Test:** Measure time from button release to toast confirmation

**Method:**
1. Hold button for exactly 3 seconds
2. Note timestamp when released
3. Note timestamp when toast appears
4. Calculate delta

**Expected Performance:**
- Button release → Recording start: < 100ms
- Button release → Alert API call: < 200ms
- Alert API call → Response: 200-500ms (network dependent)
- Response → Toast display: < 50ms
- **Total latency: 350-750ms**

### Load Testing

**Test:** Trigger multiple alerts rapidly

**Method:**
1. Trigger emergency alert
2. Stop recording
3. Repeat 10 times

**Expected Behavior:**
- ✓ All alerts succeed
- ✓ No rate limiting errors (currently)
- ✓ No memory leaks
- ✓ No UI freezing

**Note:** Consider adding rate limiting (10 alerts/hour) to prevent abuse

## Monitoring & Debugging

### Android Logs

**Enable verbose logging:**
```bash
adb shell setprop log.tag.EmergencyAlertService VERBOSE
adb shell setprop log.tag.HomeActivity VERBOSE
```

**Filter logs:**
```bash
adb logcat | grep -E "EmergencyAlert|HomeActivity|EMERGENCY"
```

**Key log messages:**
```
I/HomeActivity: Emergency alert triggered - notifying trusted contacts
D/EmergencyAlertService: Location permission not granted
I/EmergencyAlertService: Using GPS location: [lat],[lng]
I/EmergencyAlertService: Using network location: [lat],[lng]
I/HomeActivity: Emergency alert sent: X/Y contacts
E/EmergencyAlertService: Emergency alert exception: [error]
```

### Backend Logs

**View Cloudflare Workers logs:**
```bash
cd backend
npm run tail
```

**Key log messages:**
```
Emergency push notification (NOT SENT - FCM not configured): {...}
Failed to send push notification: [error]
```

### Network Debugging

**Capture HTTP traffic:**
```bash
adb shell
su
tcpdump -i any -s 0 -w /sdcard/capture.pcap host YOUR_WORKERS_DEV.workers.dev
```

**View request/response:**
- Look for POST /emergency/alert
- Verify Authorization header
- Check response status code
- Inspect response body

## Test Results Template

Use this template to document test results:

```
## Test Session: [Date]

### Environment
- Backend: [URL]
- Android version: [e.g., 13]
- Device: [e.g., Pixel 6]
- App version: [e.g., 0.2.0-debug]

### Scenario 1: Basic Emergency Alert
- Status: ✓ PASS / ✗ FAIL
- Notes: [Any issues or observations]

### Scenario 2: No Trusted Contacts
- Status: ✓ PASS / ✗ FAIL
- Notes:

### Scenario 3: Location Permission Denied
- Status: ✓ PASS / ✗ FAIL
- Notes:

### Scenario 4: Offline Mode
- Status: ✓ PASS / ✗ FAIL
- Notes:

### Issues Found
1. [Description]
   - Severity: Critical / High / Medium / Low
   - Repro steps: [...]
   - Expected: [...]
   - Actual: [...]

### Performance Metrics
- Alert latency: [X]ms
- Location lookup: [X]ms
- API response time: [X]ms

### Sign-off
Tested by: [Name]
Date: [Date]
Overall status: PASS / FAIL
```

## Regression Testing

Before each release, verify:

- [ ] Normal tap still records without alert
- [ ] 3-second hold triggers alert
- [ ] Alert includes location (when granted)
- [ ] Alert excludes location (when denied)
- [ ] Multiple contacts all notified
- [ ] No contacts shows appropriate message
- [ ] Offline mode handles gracefully
- [ ] Recording continues after alert
- [ ] No crashes or memory leaks
- [ ] UI remains responsive

## Known Limitations

1. **Push notifications:** Currently logged, not sent (FCM not configured)
2. **No email fallback:** Requires email service integration
3. **No rate limiting:** Could be abused (recommend 10/hour limit)
4. **Location accuracy:** Uses last known (not fresh GPS fix)
5. **Offline alerts:** Fail silently (could queue for retry)

## Next Steps After Testing

Once testing is complete:

1. **Fix any issues found**
2. **Configure FCM** for real push notifications
3. **Add rate limiting** to prevent abuse
4. **Implement offline queue** for failed alerts
5. **Add end-to-end tests** to CI/CD pipeline
6. **Monitor production** for alert success rates

## Questions?

See:
- `IMPLEMENTATION_SUMMARY.md` - Full technical details
- `EMERGENCY_ALERT_README.md` - Quick reference
- Backend logs in Cloudflare dashboard
- Android logs via `adb logcat`
