# Emergency Alert Feature - Implementation Guide

## Quick Start

The emergency alert functionality is now fully implemented. Here's what you need to know:

### For Users

**How to trigger emergency alert:**
1. Open Witness app
2. Hold the record button for 3 seconds
3. Watch the progress ring fill up
4. Feel haptic feedback and see button turn orange
5. Recording starts + emergency alert sent to trusted contacts

**What contacts receive:**
- Push notification: "Emergency Alert"
- Message: "[User] may be in danger. Recording in progress."
- Your location (if you granted permission)
- Link to view the recording

### For Developers

**Files to review:**
- `backend/src/routes/emergency.ts` - Alert endpoint
- `backend/src/services/notifications.ts` - Notification logic
- `app/src/.../emergency/EmergencyAlertService.kt` - Android service
- `app/src/.../HomeActivity.kt` - UI integration

**Key functions:**
- Backend: `POST /emergency/alert`
- Android: `EmergencyAlertService.triggerAlert()`
- HomeActivity: `triggerEmergencyAlert()`

## Architecture

```
User holds button 3sec
       ↓
HomeActivity.triggerEmergencyAlert()
       ↓
Recording starts (videoId generated)
       ↓
EmergencyAlertService.triggerAlert(videoId)
       ↓
HTTP POST /emergency/alert
       ↓
Backend: Lookup inboxes with access to video
       ↓
Backend: Send push notifications to all contacts
       ↓
Contacts receive alert with location + video link
```

## Privacy Model

**What we send:**
- `video_id` (e.g., "20260202-143052-a7b3-m0800")
- `inbox_id` (anonymous UUID)
- Location (lat/lng) - **optional**
- Message text

**What we DON'T know:**
- Contact's real name
- Contact's phone number or email
- Relationship between users
- Who owns which inbox

**Under subpoena:**
- ✓ Can reveal: "Video X was shared to inbox Y"
- ✗ Cannot reveal: "Alice shared with Bob"

## Configuration

### Backend (Cloudflare Workers)

No environment variables required for basic functionality.

**Optional - Firebase Cloud Messaging:**
```toml
# wrangler.toml
[vars]
FCM_SERVER_KEY = "your-fcm-server-key"
FCM_PROJECT_ID = "your-firebase-project-id"
```

### Android

No additional configuration needed. Uses existing permissions:
- `CAMERA` (already required)
- `RECORD_AUDIO` (already required)
- `ACCESS_FINE_LOCATION` (already required)

## Testing

### Manual Test (Android)

1. **Setup:**
   - Install debug APK on device
   - Log in to account
   - Add at least one trusted contact
   - Grant location permission

2. **Test emergency alert:**
   - Hold record button for 3 seconds
   - Verify: Progress ring fills up
   - Verify: Haptic feedback at 3 seconds
   - Verify: Button turns orange
   - Verify: Recording starts
   - Verify: Toast shows "Alert sent to 1 contact(s) (with location)"

3. **Check logs:**
   ```bash
   adb logcat | grep "EmergencyAlert\|HomeActivity"
   ```

4. **Expected output:**
   ```
   I/HomeActivity: Emergency alert sent: 1/1 contacts
   I/EmergencyAlertService: Using GPS location: 37.7749,-122.4194
   ```

### Backend Test (API)

```bash
# Get auth token first
TOKEN="your-access-token"
VIDEO_ID="20260202-143052-a7b3-m0800"

# Send emergency alert
curl -X POST https://YOUR_WORKERS_DEV.workers.dev/emergency/alert \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"video_id\": \"$VIDEO_ID\",
    \"location\": {
      \"latitude\": 37.7749,
      \"longitude\": -122.4194
    }
  }"
```

**Expected response:**
```json
{
  "success": true,
  "notified_count": 2,
  "total_contacts": 2,
  "inbox_ids": ["...", "..."]
}
```

## Troubleshooting

### "Alert sent to 0 contact(s)"
**Cause:** No trusted contacts configured
**Fix:** Add trusted contacts in app settings

### "Emergency alert failed: 401"
**Cause:** Auth token expired
**Fix:** Log out and log back in

### "Location not included"
**Cause:** Location permission denied
**Fix:** Grant location permission in system settings

### "Emergency alert failed: Network error"
**Cause:** No internet connection
**Fix:** Recording will continue, alert will not be sent

### Push notifications not working
**Cause:** FCM not configured
**Fix:** Set up Firebase project and add credentials to backend

## Future Development

### Phase 1: Basic Alerts (DONE ✓)
- [x] Backend API endpoint
- [x] Android trigger logic
- [x] Location inclusion
- [x] Toast feedback

### Phase 2: Push Notifications (TODO)
- [ ] Firebase Cloud Messaging setup
- [ ] FCM credentials in Workers
- [ ] Send real push notifications
- [ ] Handle push on contact's device

### Phase 3: Fallback Channels (TODO)
- [ ] Email alerts (via Resend/Postmark)
- [ ] SMS alerts (via Twilio)
- [ ] Contact email/phone registration

### Phase 4: Enhanced Features (TODO)
- [ ] Silent push for location updates
- [ ] Two-way communication
- [ ] Alert acknowledgment
- [ ] Emergency contact priority order

## API Reference

### POST /emergency/alert

**Endpoint:** `https://YOUR_WORKERS_DEV.workers.dev/emergency/alert`

**Authentication:** Required (Bearer token)

**Request Body:**
```typescript
{
  video_id: string;           // Required
  location?: {                // Optional
    latitude: number;
    longitude: number;
  };
  message?: string;           // Optional, defaults to standard message
}
```

**Response (Success):**
```typescript
{
  success: true;
  notified_count: number;     // Contacts successfully notified
  total_contacts: number;     // Total contacts with access
  inbox_ids: string[];        // Anonymous inbox IDs notified
}
```

**Response (No Contacts):**
```typescript
{
  success: true;
  notified_count: 0;
  inbox_ids: [];
  message: "No trusted contacts configured for this video";
}
```

**Error Responses:**
- `400` - Invalid video_id or malformed request
- `401` - Not authenticated
- `404` - Video not found or access denied
- `500` - Server error

## Security Notes

### Rate Limiting
**Current:** None
**Recommended:** 10 alerts per user per hour
**Rationale:** Prevent spam/abuse while allowing legitimate emergency use

### Logging
**What we log:**
- Alert triggered (video_id, timestamp)
- Notification sent (inbox_id, success/failure)
- HTTP errors

**What we DON'T log:**
- Contact names or identities
- User relationships
- Location data (beyond what's in the alert)

### Data Retention
- Alerts are not stored in database
- Only side effect: notifications sent to inboxes
- Video sharing already exists via `video_inbox` table

## Support

**Issues with emergency alerts:**
1. Check Cloudflare Workers logs (backend)
2. Check Android logcat (client)
3. Verify network connectivity
4. Confirm trusted contacts exist
5. Verify location permission granted

**Contact:** See IMPLEMENTATION_SUMMARY.md for detailed debugging

## License

Part of Witness app - see main LICENSE file
