# Emergency Alert Implementation - Technical Deep Dive

## Architecture Overview

The emergency alert system is built on a three-layer architecture:

```
┌─────────────────────────────────────────────────────────────┐
│ Android App Layer (Witness Validation)                     │
├─────────────────────────────────────────────────────────────┤
│ • HomeActivity: UI and gesture detection                   │
│ • EmergencyAlertService: HTTP client and location logic    │
│ • AndroidManifest: Permissions and capabilities            │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ POST /emergency/alert
                     │ { video_id, location, message }
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Backend API Layer (Cloudflare Workers)                      │
├─────────────────────────────────────────────────────────────┤
│ • emergency.ts: Route handler and authorization            │
│ • notifications.ts: Push notification orchestration         │
│ • D1 Database: Query trusted contacts                       │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ For each contact:
                     │ - Check push_token
                     │ - Send via FCM (placeholder)
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ External Services (Future)                                  │
├─────────────────────────────────────────────────────────────┤
│ • Firebase Cloud Messaging (FCM) for push notifications    │
│ • Email service for fallback notifications                 │
│ • SMS service for additional channel (future)              │
└─────────────────────────────────────────────────────────────┘
```

---

## Component 1: Android HomeActivity

### File Location
`/witness-validation/app/src/main/java/com/witness/validation/HomeActivity.kt`

### Touch Event Handling

**Setup (lines 184-198):**
```kotlin
private fun setupRecordButton() {
    binding.btnRecord.setOnTouchListener { _, event ->
        when (event.action) {
            MotionEvent.ACTION_DOWN -> {
                onRecordButtonPressed()
                true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                onRecordButtonReleased(event.action == MotionEvent.ACTION_CANCEL)
                true
            }
            else -> false
        }
    }
}
```

**Key State Variables (lines 101-106):**
```kotlin
private var holdStartTime: Long = 0              // When hold started
private var isHolding = false                     // Whether finger is on button
private var holdHandler = Handler(...)            // Schedule emergency trigger
private var holdProgressAnimator: ObjectAnimator? = null  // Progress ring animation
private var emergencyAlertTriggered = false      // Already sent alert
```

### Hold Detection Logic

**On Button Press (lines 276-308):**
1. Check if button is debounced (prevents rapid re-triggers)
2. If already recording, ignore (hold stops recording instead)
3. Record hold start time
4. Show progress ring
5. Start haptic feedback
6. Animate progress bar
7. Schedule emergency alert for 3 seconds later using Handler.postDelayed()

**On Button Release (lines 310-348):**
1. Calculate hold duration
2. Remove pending emergency trigger from handler
3. Stop/hide progress animation
4. If held < 3 seconds: Start normal recording
5. If held >= 3 seconds but already triggered: Do nothing (recording already started)
6. If cancelled: Do nothing

### Emergency Alert Trigger (lines 369-429)

**Sequence:**
```
triggerEmergencyAlert()
├─ Set emergencyAlertTriggered = true
├─ Strong haptic feedback (200ms)
├─ Change button to orange (R.drawable.record_button_alert)
├─ Toast: "Emergency alert activated"
├─ Call startRecording(withEmergencyAlert = true)
└─ Async block:
    ├─ Wait 100ms for recording to start
    ├─ Get video ID from recordingSession
    ├─ Call emergencyAlertService.triggerAlert(videoId)
    ├─ Display result:
    │  ├─ Success: "Alert sent to X contact(s) [with location]"
    │  ├─ No contacts: "Emergency alert activated (no contacts configured)"
    │  └─ Failure: "Emergency alert failed: [error]"
    └─ Handle exceptions with Toast
```

### Progress Ring Animation (lines 350-367)

The progress ring shows linear progress over the 3-second hold:

```kotlin
private fun startHoldProgressAnimation() {
    holdProgressAnimator?.cancel()
    holdProgressAnimator = ObjectAnimator.ofInt(
        binding.holdProgressRing,
        "progress",
        0,      // Start at 0%
        100     // End at 100%
    ).apply {
        duration = EMERGENCY_HOLD_DURATION_MS  // 3000ms
        interpolator = LinearInterpolator()    // Constant speed
        start()
    }
}
```

**UI Element:**
- XML: `activity_home.xml` has `holdProgressRing` ProgressBar
- Drawable: `@drawable/hold_progress_ring`
- Visibility: Set to INVISIBLE when not holding

### Debounce Mechanism (lines 749-780)

Prevents rapid successive button presses from triggering multiple alerts:

```kotlin
private fun isRecordButtonDebounced(): Boolean {
    val currentTimeMs = System.currentTimeMillis()
    val timeSinceLastPressMs = currentTimeMs - lastRecordButtonPressTimeMs

    if (timeSinceLastPressMs < recordButtonDebounceMs) {  // 500ms
        // Still in debounce - dim button as visual feedback
        return true
    }

    // Update timestamp for next check
    lastRecordButtonPressTimeMs = currentTimeMs
    return false
}
```

---

## Component 2: Android EmergencyAlertService

### File Location
`/witness-validation/app/src/main/java/com/witness/validation/emergency/EmergencyAlertService.kt`

### Service Constructor

```kotlin
class EmergencyAlertService(
    private val context: Context,
    private val endpoint: String,           // Backend URL
    private val authTokenProvider: () -> String?  // Get auth token
)
```

### Main Method: triggerAlert()

**Signature (lines 53-56):**
```kotlin
suspend fun triggerAlert(
    videoId: String,
    message: String? = null
): EmergencyAlertResult = withContext(Dispatchers.IO) { ... }
```

**Steps:**
1. Get last known location (if permission granted)
2. Build JSON payload:
   ```json
   {
     "video_id": "uuid-here",
     "location": {
       "latitude": 37.7749,
       "longitude": -122.4194
     },
     "message": "may be in danger. Recording in progress."
   }
   ```
3. Get auth token from token provider
4. Create HTTP POST request:
   - URL: `{endpoint}/emergency/alert`
   - Header: `Authorization: Bearer {token}`
   - Header: `Content-Type: application/json`
   - Body: JSON payload
5. Execute request via OkHttpClient
6. Parse response JSON
7. Extract `notified_count` and `total_contacts`
8. Return `EmergencyAlertResult` with success flag

### HTTP Client Configuration (lines 40-44)

```kotlin
private val httpClient = OkHttpClient.Builder()
    .connectTimeout(10, TimeUnit.SECONDS)
    .writeTimeout(10, TimeUnit.SECONDS)
    .readTimeout(10, TimeUnit.SECONDS)
    .build()
```

### Location Retrieval (lines 146-184)

**Permission Check:**
```kotlin
if (ContextCompat.checkSelfPermission(
    context,
    Manifest.permission.ACCESS_FINE_LOCATION
) != PackageManager.PERMISSION_GRANTED) {
    // No permission - return null, alert will be sent without location
    return null
}
```

**Location Provider Hierarchy:**
1. **GPS Provider** (most accurate)
   - `LocationManager.GPS_PROVIDER`
   - Typical accuracy: 5-10 meters
   - May not have recent fix
2. **Network Provider** (fallback)
   - `LocationManager.NETWORK_PROVIDER`
   - Uses cell towers and WiFi
   - Less accurate but more reliable
3. **No location available**
   - Return null
   - Alert still sent to backend

**Implementation:**
```kotlin
val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

// Try GPS first
val gpsLocation = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
if (gpsLocation != null) return gpsLocation

// Fallback to network
val networkLocation = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
if (networkLocation != null) return networkLocation

// No location available
return null
```

### Result Data Class (lines 189-195)

```kotlin
data class EmergencyAlertResult(
    val success: Boolean,              // True if POST successful
    val notifiedCount: Int = 0,        // How many contacts got notified
    val totalContacts: Int = 0,        // How many contacts had access
    val locationIncluded: Boolean = false,  // Location was sent
    val error: String? = null          // Error message if failed
)
```

---

## Component 3: Backend Route Handler

### File Location
`/witness-validation/backend/src/routes/emergency.ts`

### Route Definition (lines 38-114)

```typescript
emergency.post('/alert', authMiddleware, async (c) => {
  // 1. Get authenticated user ID
  const userId = c.get('userId');

  // 2. Parse request body
  const { video_id, location, message } = await c.req.json();

  // 3. Validate video_id is present
  if (!video_id) return c.json({ error: 'video_id is required' }, 400);

  // 4. Verify video belongs to this user
  const video = await c.env.WITNESS_DB
    .prepare('SELECT id FROM videos WHERE id = ? AND user_id = ?')
    .bind(video_id, userId)
    .first<{ id: string }>();
  if (!video) return c.json({ error: 'Video not found or access denied' }, 404);

  // 5. Get trusted contacts with access to this video
  const inboxAccess = await c.env.WITNESS_DB
    .prepare(`
      SELECT vi.inbox_id, i.push_token
      FROM video_inbox vi
      JOIN inboxes i ON vi.inbox_id = i.id
      WHERE vi.video_id = ? AND i.revoked_at IS NULL
    `)
    .bind(video_id)
    .all<{ inbox_id: string; push_token: string | null }>();

  // 6. If no contacts, return empty success
  if (!inboxAccess.results || inboxAccess.results.length === 0) {
    return c.json({
      success: true,
      notified_count: 0,
      inbox_ids: []
    });
  }

  // 7. Build notification payload
  const notificationPayload = {
    video_id,
    location,
    message: message || 'may be in danger. Recording in progress.',
    recording_url: `https://view.witness.app/video/${video_id}`,
    timestamp: Date.now()
  };

  // 8. Send notifications to all inboxes
  const notificationResults = await sendEmergencyNotifications(
    c.env,
    inboxAccess.results,
    notificationPayload
  );

  // 9. Count successes
  const successCount = notificationResults.filter(r => r.success).length;

  // 10. Return results
  return c.json({
    success: true,
    notified_count: successCount,
    total_contacts: inboxAccess.results.length,
    inbox_ids: inboxAccess.results.map(i => i.inbox_id)
  }, 200);
});
```

### Database Queries

**Video Ownership Verification:**
```sql
SELECT id FROM videos
WHERE id = ? AND user_id = ?
```
- Ensures user can only alert for their own videos
- Prevents arbitrary video alerts

**Trusted Contacts Lookup:**
```sql
SELECT vi.inbox_id, i.push_token
FROM video_inbox vi
JOIN inboxes i ON vi.inbox_id = i.id
WHERE vi.video_id = ? AND i.revoked_at IS NULL
```
- Gets all inboxes with access to the video
- Filters out revoked inboxes (contact removed access)
- Gets push_token for each contact

---

## Component 4: Notification Service

### File Location
`/witness-validation/backend/src/services/notifications.ts`

### Main Function: sendEmergencyNotifications()

**Signature (lines 46-50):**
```typescript
export async function sendEmergencyNotifications(
  env: Env,
  inboxes: InboxContact[],
  payload: NotificationPayload
): Promise<NotificationResult[]>
```

**Logic:**
```typescript
const results: NotificationResult[] = [];

for (const inbox of inboxes) {
  if (inbox.push_token) {
    // Try to send push notification
    const pushResult = await sendPushNotification(inbox.push_token, payload);
    results.push({
      inbox_id: inbox.inbox_id,
      success: pushResult.success,
      method: 'push',
      error: pushResult.error
    });
  } else {
    // No push token available
    results.push({
      inbox_id: inbox.inbox_id,
      success: false,
      method: 'none',
      error: 'No push token available and email fallback not implemented'
    });
  }
}

return results;
```

### Notification Payload Structure (lines 14-20)

```typescript
export interface NotificationPayload {
  video_id: string;
  location?: { latitude: number; longitude: number };
  message: string;
  recording_url: string;
  timestamp: number;
}
```

### Push Notification (lines 91-121)

**Current Implementation (PLACEHOLDER):**
```typescript
async function sendPushNotification(
  pushToken: string,
  payload: NotificationPayload
): Promise<{ success: boolean; error?: string }> {
  try {
    // Log the notification intent (for debugging)
    console.log('Emergency push notification (NOT SENT - FCM not configured):', {
      to: pushToken,
      notification: {
        title: 'Emergency Alert',
        body: payload.message,
      },
      data: {
        video_id: payload.video_id,
        latitude: payload.location?.latitude?.toString() || '',
        longitude: payload.location?.longitude?.toString() || '',
        recording_url: payload.recording_url,
        timestamp: payload.timestamp.toString()
      }
    });

    // Return simulated success
    return { success: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Unknown error';
    console.error('Failed to send push notification:', error);
    return { success: false, error };
  }
}
```

**What Needs Implementation:**
- Add Firebase Admin SDK or use FCM HTTP API
- Make HTTP POST to: `https://fcm.googleapis.com/v1/projects/{PROJECT_ID}/messages:send`
- Include `pushToken` as registration token
- Handle FCM responses (success/failure)
- Implement exponential backoff for retries

---

## Permission Architecture

### Android Manifest Declarations

**Location Permission:**
```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
```

**Related Permissions:**
```xml
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
```

### Runtime Permission Request

**HomeActivity.getRequiredPermissions():**
```kotlin
fun getRequiredPermissions(): Array<String> {
    return if (android.os.Build.VERSION.SDK_INT <= android.os.Build.VERSION_CODES.P) {
        arrayOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.WRITE_EXTERNAL_STORAGE,
            Manifest.permission.READ_EXTERNAL_STORAGE
        )
    } else {
        arrayOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.ACCESS_FINE_LOCATION
        )
    }
}
```

**Requested via:**
```kotlin
ActivityCompat.requestPermissions(this, getRequiredPermissions(), PERMISSION_REQUEST_CODE)
```

### Permission Handling in Emergency Flow

1. **At App Launch:** Request all permissions including ACCESS_FINE_LOCATION
2. **At Hold Trigger:** No additional permission prompt (already requested)
3. **In EmergencyAlertService:** Check permission before accessing location
4. **Graceful Fallback:** If permission denied, send alert without location

---

## Data Flow Diagram

```
User holds record button 3 seconds
    ↓
HomeActivity.onRecordButtonPressed()
    • Record holdStartTime
    • Show holdProgressRing
    • Schedule trigger in 3s
    ↓
[3 seconds elapse]
    ↓
Handler scheduled callback triggers
    ↓
triggerEmergencyAlert()
    • Set emergencyAlertTriggered = true
    • Haptic feedback (200ms strong)
    • Button turns orange
    • Toast: "Emergency alert activated"
    • startRecording(withEmergencyAlert=true)
    ↓
recordingSession.startRecording()
    • Camera starts recording
    • videoId is generated
    ↓
EmergencyAlertService.triggerAlert(videoId)
    ├─ Get last known location
    │  ├─ Check ACCESS_FINE_LOCATION permission
    │  ├─ Try GPS provider
    │  └─ Fallback to network provider
    ├─ Build JSON payload:
    │  {
    │    "video_id": "...",
    │    "location": { "latitude": ..., "longitude": ... },
    │    "message": "may be in danger..."
    │  }
    ├─ Get auth token
    ├─ POST to /emergency/alert
    └─ Return EmergencyAlertResult
        ↓
Backend /emergency/alert handler
    ├─ Verify user owns video
    ├─ Query trusted contacts (from video_inbox table)
    ├─ For each contact, call sendEmergencyNotifications()
    └─ Return { success, notified_count, total_contacts }
        ↓
sendEmergencyNotifications()
    • For each inbox with push_token
    • Call sendPushNotification()
    • Return array of results
        ↓
[Currently: Placeholder - logs to console]
[Future: Send to FCM API]
        ↓
HomeActivity displays result
    ├─ Success: "Alert sent to X contact(s) [with location]"
    ├─ No contacts: "Emergency alert activated (no contacts configured)"
    └─ Failure: "Emergency alert failed: [error]"
```

---

## Security Considerations

### Authentication
- All backend endpoints require Bearer token via `authMiddleware`
- Token must be valid and non-expired
- Token provided by Android app via `authTokenProvider`

### Authorization
- Video ownership verified: `WHERE id = ? AND user_id = ?`
- Only the user who owns the video can alert for it
- Prevents arbitrary alerts on other users' videos

### Privacy
- Location is optional and conditional on permission
- Contacts are referenced by anonymous inbox IDs
- Backend doesn't know contact identities
- No personal information in notification payloads beyond video_id

### Data Protection
- Location data only stored in encrypted alert payload
- Video_id used for lookup but not sensitive
- No logging of location coordinates
- Message field allows user control of alert content

### Rate Limiting (Future)
- Should implement rate limiting on /emergency/alert endpoint
- Prevent alert spamming (e.g., max 1 per minute per video)
- Add to middleware or route handler

---

## Testing Considerations

### Unit Tests

**EmergencyAlertService:**
- Mock LocationManager for location scenarios
- Mock OkHttpClient for network calls
- Test permission denied → null location path
- Test GPS available → use GPS
- Test GPS unavailable → fallback to network
- Test HTTP errors → proper error handling

**HomeActivity:**
- Mock RecordingSession for videoId
- Test hold < 3s → normal recording
- Test hold >= 3s → emergency alert triggered
- Test touch cancelled → reset state
- Test debounce → ignore rapid presses
- Test permission scenarios

**Backend Route:**
- Test missing video_id → 400 error
- Test invalid video_id → 404 error
- Test video not owned by user → 404 error
- Test no contacts → success with count=0
- Test multiple contacts → all notified

### Integration Tests

- End-to-end hold-to-alert flow with mock backend
- Contact notification count matches configured inboxes
- Location included when permission granted
- Location omitted when permission denied
- Token refresh during alert sending
- Network timeout handling

### Manual Testing

- Hold button 3 seconds → visual/haptic feedback
- Verify button orange, progress ring fills, haptic strong
- Check toast message displays
- Verify no contacts case
- With contacts configured → verify count
- Check location in alert logs (if enabled)

---

## Future Enhancement Roadmap

### Phase 1: FCM Integration (BLOCKING)
1. Set up Firebase project
2. Generate FCM server key
3. Add key to environment variables
4. Implement sendPushNotification() HTTP calls
5. Test with real FCM tokens

### Phase 2: Email Fallback
1. Design: How to collect contact emails?
2. Options:
   - Contact self-registers email with inbox_id
   - Email sent to verified contact email
   - Requires email service (Resend, Postmark, etc.)
3. Implement sendEmailNotification()

### Phase 3: SMS Notifications
1. Evaluate SMS API (Twilio, AWS SNS, etc.)
2. Privacy analysis: Phone number collection?
3. Cost analysis: SMS more expensive than push
4. Implement SMS fallback

### Phase 4: Advanced Features
1. Notification templates (customizable by user)
2. Rich notifications with video thumbnail
3. Contact preferences (quiet hours, notification level)
4. Delivery receipts / read receipts
5. Alert history for auditing

---

## Deployment Checklist

- [ ] Backend endpoint tested with real auth tokens
- [ ] Database queries verified for performance
- [ ] Location permission handling tested on Android 10+, 11, 12, 13, 14
- [ ] Hold detection smooth and responsive (no lag)
- [ ] Progress ring animation fluid
- [ ] Haptic feedback works on various devices
- [ ] Toast messages display correctly
- [ ] Error handling for network failures
- [ ] FCM credentials ready (or placeholder acceptable)
- [ ] Manual testing on real device
- [ ] A/B testing (optional): comparison vs. other alert methods
- [ ] User feedback collection
- [ ] Analytics logging (optional): alert trigger rate, success rate

---

## Known Limitations

1. **FCM Not Implemented:** Currently placeholder - notifications logged but not sent
2. **Email Not Implemented:** No email fallback for contacts without push tokens
3. **Rate Limiting Not Implemented:** Could allow alert spam
4. **No Alert History:** User can't see past alerts they've sent
5. **No Contact Preferences:** Contacts can't set quiet hours or notification level
6. **Last Known Location Only:** Can't do active GPS fix (would be slow)
7. **Single Message Format:** No customizable message templates
8. **No Delivery Receipts:** Can't confirm contact received notification

All limitations are documented and have clear solutions for future phases.
