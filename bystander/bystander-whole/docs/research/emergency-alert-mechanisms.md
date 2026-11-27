# Emergency Alert Notification Mechanisms

**Status**: Research document
**Last updated**: 2026-02-02
**Purpose**: Research and recommendations for Witness hold-to-alert feature

---

## Context

When a Witness user holds the record button for 3 seconds, the app triggers:
1. Emergency recording mode
2. Immediate alert to trusted contacts

This document researches how to reliably notify trusted contacts while preserving the privacy guarantees outlined in ARCHITECTURE.md.

**Key constraint**: Trusted contacts are stored via anonymous inbox architecture. We have `inbox_id` + `push_token` (if provided), but not email directly associated with identity. We cannot create linkages between who is alerting whom.

---

## Table of Contents

1. [Notification Channel Analysis](#notification-channel-analysis)
2. [Competitor Analysis](#competitor-analysis)
3. [Latency Comparison](#latency-comparison)
4. [Cost Analysis](#cost-analysis)
5. [Delivery Confirmation](#delivery-confirmation)
6. [Privacy Architecture Integration](#privacy-architecture-integration)
7. [Edge Cases and Failure Modes](#edge-cases-and-failure-modes)
8. [Alert Message Content](#alert-message-content)
9. [Recommendations](#recommendations)

---

## Notification Channel Analysis

### 1. Push Notifications (FCM/APNs)

**How it works**: Firebase Cloud Messaging (Android) and Apple Push Notification service (iOS) maintain persistent encrypted connections to devices. Messages route through Google/Apple infrastructure.

**Reliability**:
- High when device is online and app installed
- 50% of messages delivered in under 20ms (per PubNub benchmarks)
- "High priority" FCM can wake sleeping devices
- APNs known for low latency on iOS

**Limitations**:
- Requires app installed on recipient device
- Android OEMs (Xiaomi, Vivo, Oppo) sometimes kill background processes
- Doze mode can delay normal priority messages
- FCM stores messages for ~1 month if device offline; APNs keeps only most recent
- No true delivery confirmation (only "accepted for delivery")

**Privacy implications**:
- Requires storing `inbox_id -> push_token` association
- Apple/Google see device tokens (not message content if encrypted)
- Per ARCHITECTURE.md: "Acceptable trade-off; implement post-MVP"

**Cost**: Free (FCM/APNs are free services)

**Best for**: Primary notification channel when recipient has app installed

**Sources**:
- [Push Notifications Deep Dive](https://www.spritle.com/blog/push-notifications-deep-dive-the-ultimate-technical-guide-to-apns-fcm/)
- [Firebase Blog on FCM Android](https://firebase.blog/posts/2025/04/fcm-on-android/)

---

### 2. SMS (via Twilio)

**How it works**: API call to Twilio sends SMS through carrier networks. Works on any phone with cellular service.

**Reliability**:
- Very high deliverability to any phone (no app required)
- Works even when recipient doesn't have Witness installed
- Carrier-dependent last-mile reliability

**Latency**: Variable, typically 1-10 seconds but can be longer depending on carrier

**Limitations**:
- Requires storing phone number (privacy concern)
- Carrier congestion can delay messages
- Some carriers filter automated messages
- "Delivered" status not always accurate for last-mile

**Privacy implications**:
- Storing phone numbers violates "no user database" principle
- However: could use recipient-provided phone numbers without linking to identity
- Twilio sees phone numbers (third-party dependency)

**Cost** (US):
- Outbound SMS: $0.0079/message
- Long code phone number: $1.15/month
- Failed message fee: $0.001

**Delivery confirmation**: Webhooks provide status (queued, sent, delivered, failed) but "delivered" only confirms handoff to carrier, not receipt by device

**Best for**: Fallback when recipient doesn't have app, or as secondary channel

**Sources**:
- [Twilio SMS Pricing](https://www.twilio.com/en-us/sms/pricing/us)
- [Twilio Delivery Status](https://www.twilio.com/docs/sms/tutorials/how-to-confirm-delivery)

---

### 3. Email (via Postmark/Resend)

**How it works**: Transactional email API sends email to recipient's inbox.

**Reliability**:
- Very high deliverability for transactional email providers
- 98%+ inbox placement rates for reputable providers
- Works without app installation

**Latency**:
- Postmark: Often sub-10-second inbox delivery
- SendGrid: ~50 seconds average in some tests
- Highly variable based on recipient's email provider

**Limitations**:
- Email is not real-time; users may not check immediately
- Push notifications for email apps add another hop
- Spam filters can delay or block
- Not suitable as primary emergency channel

**Privacy implications**:
- Requires storing email addresses
- Email provider sees addresses and metadata

**Cost**:
- Postmark: $1.25/1,000 emails (first 100/month free)
- Resend: $0.001/email (free tier: 100/day)
- SendGrid: $0.0035/email at scale

**Best for**: Non-urgent notifications, backup documentation of alerts

**Sources**:
- [Email API Benchmark](https://www.multiple.dev/blog/benchmark-email-apis)
- [Postmark Speed](https://postmarkapp.com/email-delivery)

---

### 4. WhatsApp Business API

**How it works**: Send messages through WhatsApp's business platform to users' WhatsApp accounts.

**Reliability**:
- 98% message open rate (much higher than email/SMS)
- 45-60% conversion rates
- Requires recipient to have WhatsApp

**Latency**: Near-instant when recipient is online

**Limitations**:
- Recipient must have WhatsApp
- Complex pricing model (per-conversation and per-message as of July 2025)
- Requires WhatsApp Business verification
- 24-hour customer service window rules
- BSP markups can add 20%+ to costs

**Privacy implications**:
- Meta sees metadata (who messages whom)
- Requires phone numbers or WhatsApp IDs

**Cost** (US, July 2025 pricing):
- Utility messages: $0.004-0.05/message
- Marketing messages: $0.025-0.14/message
- Free for responses within 24-hour window

**Best for**: Users who prefer WhatsApp, international users (popular outside US)

**Sources**:
- [WhatsApp Business Platform Pricing](https://business.whatsapp.com/products/platform-pricing)
- [WhatsApp API Pricing 2025](https://www.eesel.ai/blog/whatsapp-business-api-latest-pricing-and-policy-changes)

---

### 5. Web Push Notifications

**How it works**: Browser-based push notifications via service workers. Can reach users without native app.

**Reliability**:
- Works on desktop and mobile browsers
- Requires user to have granted notification permission
- iOS Safari support only from iOS 16.4+ and requires PWA installation

**Latency**: Similar to native push (near-instant when online)

**Limitations**:
- Requires prior permission grant
- iOS support limited
- Browser must be running (or PWA installed)
- Less reliable than native push

**Privacy implications**:
- Similar to native push (stores push subscription)
- No phone/email collection needed

**Cost**: Free (uses browser vendors' push services)

**Best for**: Fallback for contacts who don't want to install app but use web interface

**Sources**:
- [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Tutorials/js13kGames/Re-engageable_Notifications_Push)
- [PWA Push Notifications Guide](https://www.magicbell.com/blog/using-push-notifications-in-pwas)

---

### 6. Signal Protocol (Self-Hosted)

**How it works**: Use Signal's open-source protocol for end-to-end encrypted messaging.

**Reliability**:
- Signal app has excellent delivery rates
- Self-hosting adds complexity and potential failure points

**Privacy features**:
- End-to-end encrypted
- "Sealed sender" hides sender identity from server
- Username feature (2024) allows communication without phone numbers

**Limitations**:
- Requires Signal app or compatible client
- Self-hosting is complex (AGPL-3.0 license allows it)
- Metadata (who talks to whom, when) still visible to server unless using sealed sender

**Cost**: Free (open source), but infrastructure costs for self-hosting

**Best for**: Maximum privacy scenarios (future enhancement, not MVP)

**Sources**:
- [Signal Protocol Wikipedia](https://en.wikipedia.org/wiki/Signal_Protocol)
- [Self-Hosting Signal](https://dev.to/rg970827/how-i-self-hosted-signal-private-messenger-taking-control-of-private-messaging-4ec0)

---

## Competitor Analysis

### Life360

**Alert mechanism**:
- Push notification to all Circle members
- Text (SMS) alerts to emergency contacts
- 24/7 Emergency Dispatch for paid tiers (human call center)

**Trigger**:
- Tap "Tap to Send SOS" button
- Optional: press and hold, then 10-15 second countdown before sending
- Can also trigger from Tile trackers (triple-press)

**Cancellation**:
- Countdown timer allows cancellation before alert sends
- Can cancel during countdown

**Notification tiers**:
- Free: Push notifications only
- Paid: Push + SMS + professional dispatch

**Sources**:
- [Life360 SOS Alerts](https://support.life360.com/hc/en-us/articles/23053474049687-SOS-Alerts)
- [Life360 Emergency Dispatch](https://support.life360.com/hc/en-us/articles/23053510925847-SOS-with-24-7-Emergency-Dispatch)

---

### Noonlight

**Alert mechanism**:
- Hold button to arm; release to trigger
- Verification: Text and call to confirm emergency
- If no response or user confirms emergency, dispatches police

**Unique approach**: Professional monitoring center, not just peer notifications

**Privacy trade-off**: Requires real identity and location for police dispatch

**Cost**: $4.99/month for full features

**Sources**:
- [Noonlight App](https://www.noonlight.com/noonlight-app)
- [How Noonlight Works](https://athlonoutdoors.com/article/noonlight-safety-app/)

---

### bSafe

**Alert mechanism**:
- SOS button sends alert with exact location to pre-selected contacts
- Voice activation ("Hey bSafe, send alarm")
- Automatic recording during SOS
- Live streaming to contacts
- Fake call feature for non-emergencies

**Features**:
- Real-time location sharing
- Audio/video recording during alert
- Follow-me map for contacts

**Sources**:
- [bSafe Features](https://appmaster.io/blog/developing-personal-safety-app)
- [Best Safety Apps](https://www.mobileappdaily.com/products/best-panic-button-apps)

---

### Key Patterns from Competitors

| Feature | Life360 | Noonlight | bSafe | Witness (Proposed) |
|---------|---------|-----------|-------|-------------------|
| Push notifications | Yes | Limited | Yes | Yes |
| SMS alerts | Paid only | Via dispatch | Unknown | Fallback |
| Cancellation window | 10-15 sec | PIN entry | Unknown | 5-10 sec |
| Location sharing | Yes | Yes | Yes | If enabled |
| Auto-recording | No | No | Yes | Yes (core feature) |
| Professional dispatch | Paid | Core feature | No | No (out of scope) |
| Privacy-preserving | No | No | No | Yes (goal) |

---

## Latency Comparison

| Channel | Typical Latency | Worst Case | Notes |
|---------|-----------------|------------|-------|
| Push (high priority) | <100ms | 30+ sec (Doze) | Best for primary channel |
| Push (normal priority) | <1 sec | Minutes (batched) | Not suitable for emergency |
| SMS | 1-10 sec | Minutes | Carrier dependent |
| Email | 5-60 sec | Hours | Not real-time |
| WhatsApp | <1 sec | Variable | Requires WhatsApp |
| Web Push | <1 sec | Variable | Browser dependent |

**Recommendation**: Use high-priority push as primary, SMS as fallback.

---

## Cost Analysis

### Per-Alert Cost Scenarios

**Scenario 1: Single trusted contact, push only**
- Cost: $0 (push is free)

**Scenario 2: 3 trusted contacts, push + SMS fallback**
- Push: $0
- SMS (if push fails): 3 x $0.0079 = $0.024
- Total worst case: $0.024

**Scenario 3: 5 trusted contacts, multi-channel**
- Push: $0
- SMS backup: 5 x $0.0079 = $0.04
- Email documentation: 5 x $0.001 = $0.005
- Total: ~$0.045

### Monthly Cost Projections

| Users | Alerts/Month | Push Only | Push + SMS Fallback |
|-------|--------------|-----------|---------------------|
| 1,000 | 100 | $0 | $2.40 |
| 10,000 | 1,000 | $0 | $24 |
| 100,000 | 10,000 | $0 | $240 |

**Note**: SMS fallback assumes 10% of alerts need SMS (push delivery failure).

**Phone number costs**: $1.15/month per Twilio number (need for SMS sending)

---

## Delivery Confirmation

### The Hard Problem

Emergency alerts need confirmation that contact received the message. Current limitations:

| Channel | Confirmation Available | What It Actually Confirms |
|---------|----------------------|---------------------------|
| Push (FCM) | "Received" metric (Android only) | App received notification |
| Push (APNs) | None | Only acceptance, not delivery |
| SMS | "Delivered" webhook | Carrier accepted, not device |
| Email | Open tracking (invasive) | Email opened (if images load) |
| WhatsApp | Read receipts | User saw message |

### Recommended Approach

1. **In-app acknowledgment**: If trusted contact has app, they tap "Acknowledge" in notification
2. **Read receipt in inbox**: Mark inbox message as read when opened
3. **Escalation**: If no acknowledgment within X minutes, try next channel (SMS)
4. **User visibility**: Show alerting user which contacts have confirmed receipt

### Acknowledgment Flow

```
Alert triggered
    |
    v
Push notification sent to all trusted contacts
    |
    +---> Contact opens notification
    |         |
    |         v
    |     App sends acknowledgment to sender's inbox
    |         |
    |         v
    |     Sender sees "Contact A confirmed receipt"
    |
    +---> No response after 2 minutes
              |
              v
          SMS fallback (if phone number available)
              |
              v
          Continue monitoring for acknowledgment
```

---

## Privacy Architecture Integration

### Current Anonymous Inbox Architecture

From ARCHITECTURE.md:
- Trusted contacts stored as `inbox_id` only
- No direct link between users
- Messages delivered to inbox, no logging of sender/recipient

### Challenge: Notification Requires Association

To send push notifications, we need:
```
inbox_id -> push_token
```

This creates an association, but:
- Push token is device-specific, not identity
- We don't know who owns the inbox
- Apple/Google can link token to device, but not to our user concept

### Proposed Architecture

```
Trusted Contact Setup:
    Alerting user's device generates: trust_relationship_id (random)
    Trusted contact provides: push_token (optional), phone_number (optional)

    We store:
        trust_relationship_id -> {
            push_tokens: [...],     // For push notifications
            phone_hash: hash(...),  // For SMS fallback (hashed)
            inbox_id: ...           // For in-app messages
        }

    We do NOT store:
        - Who created this trust relationship
        - Who the trusted contact is
        - Link between alerting user and contact
```

### Alert Flow (Privacy-Preserving)

```
1. User triggers emergency alert
2. User's device has local list: [trust_relationship_id_1, trust_relationship_id_2, ...]
3. Device sends to server: "Alert these trust_relationship_ids"
4. Server looks up push_tokens for each trust_relationship_id
5. Server sends push notifications (no logging of association)
6. If push fails, server sends SMS to stored phone_hash (requires unhashing - see below)
```

### Phone Number Storage Problem

Hashing phone numbers isn't truly anonymous (small keyspace). Options:

**Option A: Don't store phone numbers server-side**
- SMS fallback requires user's device to send (won't work if device seized)
- Defeats purpose of fallback

**Option B: Store encrypted phone numbers**
- Encrypt with key derived from trust_relationship_id
- Server can decrypt when needed for alert
- Privacy: We can send SMS but can't enumerate who has whose number

**Option C: User provides phone at setup, we store but can't link**
- Similar to current design
- Accept that phone numbers are stored but not linked to either party's identity

**Recommendation**: Option B - encrypted phone numbers provide fallback capability while limiting our knowledge.

---

## Edge Cases and Failure Modes

### 1. Contacts Without App Installed

**Scenario**: User's trusted contact is family member without Witness app

**Options**:
| Option | Pros | Cons |
|--------|------|------|
| SMS only | Works everywhere | Requires phone number |
| Web link in SMS | Rich experience | Link exposes some info |
| Email | Works without app | Not real-time |
| Require app | Consistent experience | Limits who can be contact |

**Recommendation**: Allow SMS-only contacts. Message contains:
- "[Name] triggered an emergency alert"
- Link to web page with more info (if opted in)
- Reply instructions (if two-way supported)

### 2. Failed Delivery / Retry Logic

**Push failures**:
- FCM/APNs returns error immediately -> retry once, then SMS fallback
- Token expired -> flag for re-registration, use SMS fallback
- Device offline -> FCM queues for 28 days, but send SMS after 2 minutes

**SMS failures**:
- Carrier rejection -> retry on different number (if available)
- Invalid number -> no retry, notify alerting user (when possible)

**Retry policy**:
```
Push attempt 1 -> immediate
If failed:
    Push attempt 2 -> after 5 seconds
If failed:
    SMS attempt 1 -> after 10 seconds
If failed:
    SMS attempt 2 -> after 30 seconds
If all failed:
    Mark contact as unreachable
    Continue with other contacts
```

### 3. False Alarm Cancellation

**Competitor patterns**:
- Life360: 10-15 second countdown before sending
- Noonlight: Hold to arm, release to trigger, PIN to cancel
- Alarm.com: 2-minute window to cancel/verify

**Proposed design**:

```
User holds record button for 3 seconds
    |
    v
"Emergency Alert" screen appears with 5-second countdown
"Slide to cancel" option visible
    |
    +---> User cancels: No alert sent, normal recording continues
    |
    +---> Countdown completes: Alert sent to all trusted contacts
              |
              v
          Cancel option remains for 30 seconds
          If cancelled: "False alarm" message sent to contacts
```

**Cancellation message**:
> "[Name] cancelled their emergency alert. They are okay."

### 4. Poor Network Conditions

**Core principle**: Recording must work regardless of network. Alerts are best-effort.

**Behavior**:
- Alert queued locally if no network
- Retry when network returns
- UI shows "Alert pending - waiting for connection"
- Local recording continues regardless

**Priority**:
1. Local video recording (never interrupted)
2. Video chunk upload (core mission)
3. Emergency alert delivery (important but secondary)

### 5. Device Seized Mid-Alert

**Scenario**: User triggers alert, device is taken before alert sends

**Mitigations**:
- Alert request sent immediately (before recording UI fully loads)
- First bytes to network within 1 second of trigger
- Even partial alert (just "emergency triggered") is useful

**What survives**:
- If alert reached server: contacts notified
- If chunks uploaded: evidence preserved
- If neither: contact has last known location (if enabled)

---

## Alert Message Content

### Primary Alert (Push/SMS)

**Format**:
```
WITNESS ALERT: [Contact Name] started emergency recording

[Optional: Location link if enabled]
[Optional: "Open app to view" if recipient has app]
```

**Example (push notification)**:
```
Title: Emergency Alert
Body: Sarah started emergency recording at 2:34 PM
Action button: Open in Witness
```

**Example (SMS)**:
```
WITNESS ALERT: Sarah started emergency recording.
Location: maps.google.com/...
More info: witness.app/alert/[token]
```

### With E2E Encryption

**Challenge**: Video is encrypted, contacts need key to view

**Options**:

**Option A: Pre-shared keys**
- When setting up trusted contact, share decryption key
- Alert just notifies; contact already has access
- Risk: Key compromise if contact's device compromised

**Option B: Alert triggers key sharing**
- Alert includes encrypted key (encrypted to contact's public key)
- Contact decrypts key, then decrypts video
- More secure but more complex

**Option C: Alert contains access token**
- Alert includes one-time token
- Contact uses token to request key from user's device (if online)
- If user offline, key was pre-escrowed encrypted

**Recommendation for MVP**: Option A (pre-shared keys). Trusted contacts are trusted with access by definition. Simplifies alert flow.

### Information to Include

| Information | Include? | Privacy Trade-off |
|-------------|----------|-------------------|
| Contact's name/alias | Yes | Set by alerting user, no PII |
| Time of alert | Yes | Essential context |
| Location | Optional | User enables/disables |
| Reason/context | No | Too complex for emergency |
| Link to video | If app installed | Requires contact to have access |
| View link (web) | If opted in | Exposes some metadata |

### Location Handling

**If location sharing enabled**:
- Include map link in alert
- Update location periodically during recording
- Store location encrypted (per ARCHITECTURE.md)

**If location disabled**:
- Alert says "Location not shared"
- No location data transmitted

---

## Recommendations

### MVP Implementation

#### Primary Channel: Push Notifications

1. **Registration**: When user sets up trusted contact, collect push token
2. **Storage**: `trust_relationship_id -> push_token` (no user linkage)
3. **Delivery**: High-priority FCM (Android) / APNs (iOS)
4. **Confirmation**: In-app acknowledgment sent back to alerting user's inbox

#### Secondary Channel: SMS Fallback

1. **Optional**: Trusted contact can provide phone number
2. **Storage**: Encrypted with key derived from relationship
3. **Trigger**: If push fails or no acknowledgment in 2 minutes
4. **Provider**: Twilio

#### Cancellation Flow

1. 5-second countdown after trigger (can cancel)
2. 30-second post-alert cancellation window
3. "False alarm" message sent if cancelled

#### Alert Content

- Contact name (user-defined alias)
- Timestamp
- Location (if enabled)
- Link to app (if contact has it installed)
- Basic SMS fallback text

### Post-MVP Enhancements

#### Phase 2: Better Confirmation

- Read receipts from inbox messages
- Push delivery confirmation (FCM Android)
- Escalation to SMS based on no-acknowledgment

#### Phase 3: Multi-Channel

- WhatsApp integration (international users)
- Email as documentation channel
- Web push for contacts without native app

#### Phase 4: Privacy Enhancements

- Investigate Signal protocol integration
- Explore sealed-sender style anonymity for alerts
- Tor hidden service for alert routing (non-video)

### Cost Budget

| Phase | Monthly Cost (10K users) | Notes |
|-------|--------------------------|-------|
| MVP (push only) | ~$0 | Push is free |
| MVP + SMS fallback | ~$25 | 10% fallback rate |
| Full multi-channel | ~$100 | WhatsApp + email |

### Privacy Summary

| What We Store | What We Don't Store |
|---------------|---------------------|
| trust_relationship_id -> push_token | Who created relationship |
| trust_relationship_id -> encrypted_phone | Identity of either party |
| trust_relationship_id -> inbox_id | Link between alert sender and receiver |
| Alert timestamps (in inbox) | Who alerted whom (no logging) |

---

## Open Questions

1. **Should emergency alerts bypass normal inbox polling?** (Probably yes - push notification separate from inbox check)

2. **How long to retain trust relationships if neither party uses app?** (Need TTL policy)

3. **Can contacts reply to alerts?** (Creates bidirectional communication need)

4. **International SMS costs** - Twilio charges vary significantly by country. Need pricing analysis for target markets.

5. **Group alerts** - If user has 5 trusted contacts, do all get alerted simultaneously? (Recommended: yes)

6. **Alert fatigue** - Rate limiting to prevent abuse? (e.g., max 5 alerts per hour)

---

## References

### Push Notifications
- [FCM vs APNs Deep Dive](https://vikramios.medium.com/fcm-vs-apns-410f8ed526b6)
- [Firebase FCM Documentation](https://firebase.google.com/docs/cloud-messaging/understand-delivery)
- [OneSignal Confirmed Delivery](https://onesignal.com/blog/understanding-confirmed-delivery/)

### SMS
- [Twilio SMS Pricing](https://www.twilio.com/en-us/sms/pricing/us)
- [Twilio Delivery Callbacks](https://www.twilio.com/docs/sms/tutorials/how-to-confirm-delivery)

### Competitor Apps
- [Life360 SOS Documentation](https://support.life360.com/hc/en-us/articles/23053474049687-SOS-Alerts)
- [Noonlight App](https://www.noonlight.com/noonlight-app)
- [bSafe Features](https://appmaster.io/blog/developing-personal-safety-app)

### Privacy Research
- [AnNotify: Private Notification Service](https://eprint.iacr.org/2016/466.pdf)
- [Signal Protocol](https://signal.org/docs/)

### Email
- [Email API Benchmarks](https://www.multiple.dev/blog/benchmark-email-apis)
- [Postmark Delivery](https://postmarkapp.com/email-delivery)

---

## Appendix: Message Templates

### Push Notification (iOS/Android)

```json
{
  "notification": {
    "title": "Emergency Alert",
    "body": "[Contact Name] started emergency recording",
    "sound": "emergency.wav"
  },
  "data": {
    "type": "emergency_alert",
    "trust_relationship_id": "...",
    "timestamp": "2026-02-02T14:34:00Z",
    "location": {
      "lat": 40.7128,
      "lng": -74.0060
    },
    "has_video_access": true
  },
  "android": {
    "priority": "high",
    "notification": {
      "channel_id": "emergency_alerts"
    }
  },
  "apns": {
    "headers": {
      "apns-priority": "10"
    },
    "payload": {
      "aps": {
        "alert": {
          "title": "Emergency Alert",
          "body": "[Contact Name] started emergency recording"
        },
        "sound": "emergency.wav",
        "interruption-level": "critical"
      }
    }
  }
}
```

### SMS Template

```
WITNESS ALERT

[Contact Name] started an emergency recording at [Time].

Location: [Map Link]

If you have the Witness app, open it to view the recording.
If this is an emergency, call 911.

To stop receiving alerts: reply STOP
```

### Cancellation Message

```
WITNESS UPDATE

[Contact Name] cancelled their emergency alert at [Time].

They indicated this was a false alarm. No action needed.
```
