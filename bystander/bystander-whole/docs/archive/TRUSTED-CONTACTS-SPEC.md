# Feature Spec: Trusted Contacts

**Status:** Draft
**Author:** Claude (with the team review required)
**Date:** 2026-02-02
**Decision IDs:** D6, D8, D9, D19, D20, D21, D22, D24, D25, D26, D27, D28

---

## Summary

Trusted Contacts is Witness's mechanism for ensuring video evidence reaches the people who need it, even if the user is detained, their phone is seized, or they're otherwise unable to act. Users designate trusted people (family, lawyers, advocates) who automatically receive access to all recordings. This is pre-sharing: contacts are set up before the emergency, so no decisions are required during crisis.

This feature is core to Witness's mission. Recording evidence is only half the battle. The other half is making sure that evidence survives and reaches people who can use it.

---

## User Stories

### Primary

```
As an immigrant documenting ICE encounters,
I want my sister to automatically have access to my recordings,
So that if I'm detained, she has evidence of what happened to me.
```

```
As an activist at a protest,
I want my lawyer to access my recordings without me doing anything,
So that evidence is preserved even if I'm arrested and my phone is seized.
```

```
As a domestic abuse survivor,
I want to choose exactly who can see my recordings,
So that my abuser cannot gain access to evidence I'm collecting.
```

### Secondary

```
As a trusted contact (recipient),
I want to know when someone has added me to their trust list,
So that I understand my responsibility and can access their recordings if needed.
```

```
As a user who added contacts,
I want to see if my contacts have viewed my recordings,
So that I know the evidence has been received.
```

```
As a user who no longer trusts someone,
I want to remove them from my contacts,
So that they lose access to my future recordings.
```

---

## User Flows

### Flow 1: Adding a Trusted Contact

**Happy Path:**

1. User navigates to Settings > Trusted Contacts
2. User taps "+ Add Trusted Contact"
3. App displays explanation: "Trusted contacts automatically get access to ALL your recordings. Add people you trust completely."
4. User enters a display name for the contact (e.g., "Maria - Sister")
5. App generates invite link containing:
   - Random inbox_id (not linked to contact identity on server)
   - Encryption key for this contact (in URL fragment, never sent to server)
6. Native share sheet opens
7. User selects how to send invite (iMessage, Signal, WhatsApp, email, etc.)
8. Contact is saved locally as "pending" with inbox_id
9. App shows contact in list with "Pending" status

**Key principle:** We never see the recipient's contact info. The invite goes through the user's chosen channel.

### Flow 2: Contact Accepting Invite

**Happy Path:**

1. Contact receives invite link via their preferred channel
2. Contact taps link, which opens app (or app store if not installed)
3. If not installed: Contact downloads Witness, creates account
4. App extracts inbox_id + encryption key from URL fragment
5. App registers this inbox for push notifications
6. App confirms acceptance to server (just inbox_id, no identity)
7. Original user's app shows contact status change from "Pending" to "Active"
8. Contact now has access to all existing and future recordings

**Contact doesn't have app installed:**
1. Link opens app store listing
2. After install, link is preserved (via deferred deep linking)
3. Flow continues from step 3 above

### Flow 3: Emergency Alert (Hold-to-Record)

**Happy Path:**

1. User holds Record button for 3 seconds (not tap)
2. Recording starts immediately
3. App sends emergency alert to all active trusted contacts:
   - Push notification: "[User] triggered an emergency alert"
   - SMS fallback if push fails
4. Recording screen shows "Emergency Mode" indicator
5. Contacts receive notification within seconds
6. Contacts can open app and see:
   - Alert notification
   - Live-updating list of recordings as chunks upload
   - Location (if user has location enabled)

### Flow 4: Removing a Contact

**Happy Path:**

1. User navigates to Settings > Trusted Contacts
2. User taps contact to edit
3. User taps "Remove Contact"
4. Confirmation dialog explains:
   - "Maria will lose access to future recordings"
   - "Maria may have already downloaded some recordings"
   - "Downloaded recordings cannot be revoked"
5. User confirms with account password (no biometric bypass per D13)
6. Server invalidates inbox_id
7. Contact's next sync shows access revoked
8. Local contact mapping deleted

**What revocation does:**
- Removes inbox from notification routing
- Prevents access to new video chunks
- Does NOT delete videos already downloaded by contact

### Flow 5: Contact Viewing Recordings

**Happy Path:**

1. Contact opens Witness app
2. Navigates to inbox (named by whatever they chose, e.g., "Carlos's recordings")
3. Sees list of all recordings shared with them
4. Taps recording to view
5. App downloads and decrypts chunk by chunk
6. Video plays as chunks arrive
7. Access logged per inbox (user can see "2 of 5 videos viewed")

### Error States

| Error | Trigger | User Sees | Recovery |
|-------|---------|-----------|----------|
| Invite link expired | Contact waits too long (7+ days) | "This invite has expired. Ask [user] to send a new one." | User re-invites |
| Contact never installs app | N/A | User sees "Pending" indefinitely | User follows up outside app |
| Network down during invite | No connectivity | "Could not create invite. Check connection." | Retry when online |
| Max contacts reached (free) | User at 3 contacts | "Upgrade to add more trusted contacts" | Upgrade or remove existing |
| Password wrong on removal | Wrong password entered | "Incorrect password. X attempts remaining." | Re-enter, or lock after 5 |
| Contact reinstalls app | Loses inbox_id | "Your access has been reset. Ask [user] to re-invite you." | Re-invite flow |

---

## Security Model

### Threat Model

| Threat | Mitigation |
|--------|------------|
| Adversary with subpoena demands contact list | Anonymous inbox architecture: we don't store who contacts are (D24) |
| Abuser added as contact by victim (coerced) | Password required for all access-granting actions; visible contact list |
| Contact shares video with unauthorized third party | Contacts cannot re-share (D22); warn user about download risk |
| Phone seized, attacker adds malicious contact | Adding contacts requires auth; password for destructive actions |
| Contact's device compromised | Per-contact encryption keys; revoking one contact doesn't affect others |
| Network MITM during invite | Encryption key in URL fragment (never sent to server); HTTPS for transport |
| Brute force invite link guessing | 256-bit random inbox_id; rate limiting on inbox registration |
| Social engineering to get invite link | User education; link expires after 7 days; single-use registration |

### Anonymous Inbox Architecture

**Why this matters:** The social graph (who shares with whom) is dangerous metadata. If subpoenaed, we don't want to reveal "Alice shares with Bob, Carol, Dave." This enables network mapping and targeting.

**How it works:**

```
Server stores:
  - users: user_id, email (encrypted), storage_used
  - videos: video_id, user_id, encrypted_blob
  - inboxes: inbox_id, push_token, created_at
  - video_inbox: video_id, inbox_id, fetched_at

Server does NOT store:
  - user_id -> inbox_id mapping (who owns which inbox)
  - contact names, emails, phone numbers
  - who is connected to whom
```

**What subpoena reveals:**
- Alice has a Witness account
- Alice uploaded 5 videos
- Videos were shared to inbox IDs X, Y, Z
- **NOT** who owns inbox X, Y, Z

### Data Storage

| Data | Location | Encryption | Retention |
|------|----------|------------|-----------|
| Contact display name | Local device only | App sandbox | Until deleted |
| Contact -> inbox_id mapping | Local device + encrypted backup | AES-256-GCM (user's key) | Until deleted |
| Per-contact encryption key | Local device only | App sandbox | Until deleted |
| Inbox_id | Server | Plaintext (not PII) | Until revoked + 30 days |
| Push token for inbox | Server | Plaintext | Until revoked |
| Encrypted contacts backup | Server | AES-256-GCM (user's key) | With account |

### Key Management

Each contact gets:
1. **Unique inbox_id:** Random UUID, identifies the "mailbox" on server
2. **Unique encryption key:** AES-256 key for wrapping video keys
3. **Wrapped video keys:** Each video's key re-encrypted for each contact

**Flow when video is recorded:**
```
1. Generate video_key (random 256-bit)
2. Encrypt video chunks with video_key
3. For each active contact:
   a. Wrap video_key with contact's encryption key
   b. Store wrapped_key in video_inbox table
4. Upload encrypted chunks
```

**Flow when contact views:**
```
1. Contact fetches video metadata for their inbox_id
2. Server returns wrapped_key (encrypted for their key)
3. Contact unwraps video_key using their encryption key
4. Contact downloads + decrypts chunks
```

### Access Control

| Actor | Can Access | Verified By |
|-------|------------|-------------|
| User (owner) | All own videos, contact list | Account auth (password/biometric) |
| Trusted contact | Videos shared with their inbox | Possession of inbox_id + encryption key |
| Witness server | Encrypted blobs only | N/A (cannot decrypt) |
| Unauthorized party | Nothing | N/A (no valid credentials) |

---

## UX Copy

### Strings

| Key | Text |
|-----|------|
| `tc_title` | "Trusted Contacts" |
| `tc_description` | "These people automatically get access to all your recordings." |
| `tc_add_button` | "+ Add Trusted Contact" |
| `tc_empty_state` | "No trusted contacts yet. Add someone you trust to ensure your evidence reaches them." |
| `tc_pending_status` | "Pending - waiting for them to accept" |
| `tc_active_status` | "Active" |
| `tc_upgrade_prompt` | "Free plan: 3 contacts maximum" |
| `tc_invite_explanation` | "Trusted contacts automatically get access to ALL your recordings. Only add people you trust completely." |
| `tc_invite_sending` | "Creating secure invite..." |
| `tc_invite_ready` | "Send this invite to your contact" |
| `tc_remove_warning` | "They will lose access to future recordings. Videos they've already downloaded cannot be revoked." |
| `tc_emergency_alert_text` | "[Name] triggered an emergency alert in Witness" |
| `tc_sms_fallback` | "URGENT: [Name] triggered an emergency alert. Open Witness app for details." |

### Dialogs

**Add Contact Confirmation**
- Title: "Add Trusted Contact"
- Body: "This person will be able to see ALL your recordings - past and future. Only add people you trust completely with your evidence.\n\nThey will need to install Witness and accept your invite."
- Primary action: "Continue"
- Secondary action: "Cancel"

**Remove Contact Confirmation**
- Title: "Remove [Name]?"
- Body: "[Name] will lose access to your future recordings.\n\nImportant: They may have already downloaded some recordings. Downloaded videos cannot be revoked."
- Primary action: "Remove" (requires password)
- Secondary action: "Cancel"

**Emergency Alert Sent**
- Title: "Emergency Alert Sent"
- Body: "Your trusted contacts have been notified. Keep recording - your evidence is being secured."
- Primary action: "OK" (dismisses, recording continues)

**Contact Accepted**
- Title: "[Name] accepted your invite"
- Body: "They now have access to your recordings."
- Primary action: "OK"

**Pending Contact Reminder** (shown after 48 hours)
- Title: "[Name] hasn't accepted yet"
- Body: "Your invite is waiting. You may want to follow up with them."
- Primary action: "Resend Invite"
- Secondary action: "Dismiss"

---

## Technical Design

### Architecture

```
                    ┌─────────────────┐
                    │   User's Phone  │
                    │                 │
                    │ ┌─────────────┐ │
                    │ │ Contact List│ │
                    │ │ (encrypted) │ │
                    │ │             │ │
                    │ │ Maria→inbox1│ │
                    │ │   +key1     │ │
                    │ │ James→inbox2│ │
                    │ │   +key2     │ │
                    │ └─────────────┘ │
                    └────────┬────────┘
                             │
                             │ Encrypted contact backup
                             ▼
┌─────────────────────────────────────────────────────────┐
│                    Witness Server                        │
│                                                          │
│  ┌─────────┐    ┌─────────────┐    ┌─────────────────┐ │
│  │ inboxes │    │ video_inbox │    │ push_tokens     │ │
│  │         │    │             │    │                 │ │
│  │ inbox1  │◄───│ vid1→inbox1 │    │ inbox1→token_a  │ │
│  │ inbox2  │    │ vid1→inbox2 │    │ inbox2→token_b  │ │
│  │ inbox3  │    │ vid2→inbox1 │    │                 │ │
│  └─────────┘    └─────────────┘    └─────────────────┘ │
│                                                          │
│  We know: video X was shared to inbox Y                 │
│  We DON'T know: who owns inbox Y                        │
└─────────────────────────────────────────────────────────┘
                             │
                             │ Push notification
                             ▼
                    ┌─────────────────┐
                    │ Contact's Phone │
                    │                 │
                    │ Has: inbox1 key │
                    │ Can decrypt:    │
                    │ videos for      │
                    │ inbox1          │
                    └─────────────────┘
```

### API Changes

**New Endpoints:**

```
POST /inboxes
  Purpose: Register a new inbox (when contact accepts invite)
  Request: { inbox_id: string, push_token: string }
  Response: { success: true }
  Auth: None (inbox_id is the secret)
  Note: inbox_id must be valid UUID, rate limited

PUT /inboxes/:inbox_id/push-token
  Purpose: Update push token for an inbox
  Request: { push_token: string }
  Response: { success: true }
  Auth: Possession of inbox_id in URL

DELETE /inboxes/:inbox_id
  Purpose: Revoke an inbox (when user removes contact)
  Request: (none)
  Response: { success: true }
  Auth: Bearer token (must own videos linked to this inbox)

GET /inboxes/:inbox_id/videos
  Purpose: List videos available to this inbox
  Request: (none)
  Response: { videos: [{ video_id, created_at, duration, wrapped_key }] }
  Auth: Possession of inbox_id in URL

GET /inboxes/:inbox_id/videos/:video_id/chunks
  Purpose: Get chunk list for a video
  Request: (none)
  Response: { chunks: [{ chunk_index, size, url }] }
  Auth: Possession of inbox_id in URL
  Side effect: Updates fetched_at for this inbox+video

POST /emergency
  Purpose: Trigger emergency alert to all contacts
  Request: { location?: { lat, lon } }
  Response: { notified_count: number }
  Auth: Bearer token
  Side effect: Sends push + SMS to all active inboxes for user
```

**Modified Endpoints:**

```
POST /videos (existing)
  Added: After creating video, create video_inbox entries for all active inboxes
  Added: wrapped_key field for each inbox

POST /users/:id/contacts-backup (new)
  Purpose: Store encrypted contacts backup
  Request: { encrypted_blob: base64 }
  Response: { success: true }
  Auth: Bearer token (must be own user_id)

GET /users/:id/contacts-backup (new)
  Purpose: Retrieve encrypted contacts backup
  Response: { encrypted_blob: base64 }
  Auth: Bearer token (must be own user_id)
```

### Data Model Changes

**New Tables:**

```sql
-- Inboxes for anonymous sharing
CREATE TABLE inboxes (
    id TEXT PRIMARY KEY,              -- inbox_id (UUID)
    push_token TEXT,                  -- FCM/APNs token for notifications
    created_at INTEGER NOT NULL,      -- Unix timestamp ms
    revoked_at INTEGER                -- Set when inbox is revoked
);

-- Video access per inbox
CREATE TABLE video_inbox (
    video_id TEXT NOT NULL,
    inbox_id TEXT NOT NULL,
    wrapped_key TEXT NOT NULL,        -- Video key encrypted for this inbox
    fetched_at INTEGER,               -- When contact first accessed (null = never)
    created_at INTEGER NOT NULL,
    PRIMARY KEY (video_id, inbox_id),
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

-- SMS tokens for emergency alerts (temporary)
CREATE TABLE sms_tokens (
    inbox_id TEXT PRIMARY KEY,
    phone_hash TEXT NOT NULL,         -- HMAC of phone number for rate limiting
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL       -- Short-lived, for verification
);

-- Encrypted contact backup per user
CREATE TABLE contacts_backup (
    user_id TEXT PRIMARY KEY,
    encrypted_blob TEXT NOT NULL,     -- User-encrypted contact list
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_video_inbox_inbox ON video_inbox(inbox_id);
CREATE INDEX idx_inboxes_created ON inboxes(created_at);
```

### Client-Side Storage

**Local encrypted storage (Keystore/Keychain protected):**

```kotlin
data class TrustedContact(
    val displayName: String,          // "Maria - Sister"
    val inboxId: String,              // UUID
    val encryptionKey: ByteArray,     // AES-256 key for this contact
    val status: ContactStatus,        // PENDING, ACTIVE, REVOKED
    val createdAt: Long,
    val acceptedAt: Long?
)

enum class ContactStatus {
    PENDING,    // Invite sent, not accepted
    ACTIVE,     // Accepted, receiving videos
    REVOKED     // User removed this contact
}
```

### Dependencies

**New:**
- Push notification service (FCM for Android, APNs for iOS)
- SMS gateway for emergency fallback (Twilio or similar)

**Existing:**
- Encryption library (already have for video encryption)
- Hono backend framework
- D1 database

---

## Persona Review

### Activist at Protest

**Helps:**
- Videos automatically available to lawyer even if arrested
- Emergency alert notifies team immediately
- No decisions required during crisis

**Risks:**
- If phone is unlocked and seized, attacker sees contact list locally
- Attacker could attempt to remove contacts (mitigated by password requirement)

**Edge cases:**
- Recording 50+ times at a protest - contacts are NOT notified each time (D9)
- Emergency alert is deliberate (3-second hold) for true crises
- Protest environment may have poor connectivity - local storage continues, upload queues

**Recommendation:** Consider "protest mode" setting that disables contact visibility on home screen (post-MVP).

### Journalist in Hostile Environment

**Helps:**
- Evidence reaches editor/legal team regardless of what happens
- E2E encryption means even Witness can't be compelled to reveal content
- Anonymous inboxes protect source relationships

**Risks:**
- If journalist's contacts are other journalists/sources, the social graph (even anonymized) could be valuable to adversary
- Sophisticated adversary might correlate timing of video uploads with inbox activity

**Edge cases:**
- Journalist may want different contacts for different stories/sources
- May need to quickly add a fixer or local contact in the field

**Recommendation:**
- Consider "contact groups" post-MVP for different sharing contexts
- Ensure invite flow works with minimal connectivity

### Immigrant Documenting ICE

**Helps:**
- Sister/family knows immediately if emergency triggered
- Evidence preserved even if deported with phone confiscated
- Language support (Spanish) in all UX copy

**Risks:**
- Family member who receives access could be pressured by ICE
- Contacts without legal status might fear installing "evidence app"

**Edge cases:**
- Contact might share a phone with others (family phone)
- Contact might have limited smartphone experience

**Recommendation:**
- Clear explanation that contacts don't appear in our records
- Simple recipient experience - minimal steps to view
- Consider family member installation guide

### Domestic Abuse Survivor

**Helps:**
- Evidence reaches advocate/lawyer without abuser knowing
- Password protection prevents abuser from removing contacts

**Risks:**
- **CRITICAL:** Abuser might be added as contact (coerced or early in relationship)
- Abuser with phone access could see contact list
- Abuser could demand user remove protective contacts

**Edge cases:**
- User might need to hide that Witness is installed at all
- Abuser might monitor all communications for invite links

**Mitigations already in place:**
- Password required for adding contacts (can't be done with biometric under duress)
- Password required for removing contacts
- Contact list is local-only (abuser can't remotely check)

**Recommendation - REQUIRES JOSH INPUT:**
- [ ] Consider "hidden contacts" that don't appear in visible list?
- [ ] Consider decoy contact list (shows fake contacts, real ones hidden)?
- [ ] DV advocacy org consultation needed before launch

### Casual User

**Helps:**
- Peace of mind that family would have access if something happened
- Simple setup - invite via familiar channels (iMessage, WhatsApp)

**Risks:**
- Might add contacts without understanding implications (access to ALL videos)
- Might forget to follow up on pending invites

**Edge cases:**
- Might want to share specific videos, not all videos (secondary flow available)
- Contact might not understand why they need to install an app

**Recommendation:**
- Clear onboarding explanation of "ALL recordings"
- Reminder nudge for pending contacts after 48 hours
- Consider "test recording" during setup so contact sees something immediately

---

## Open Questions

**Requires the team decision:**

- [ ] **DV survivor hidden contacts:** Should we implement a "hidden contacts" feature for domestic violence survivors where some contacts don't appear in the visible list? This adds complexity but could be life-safety critical.

- [ ] **Invite expiration:** Decision log shows D15 (share link expiration) deferred. Recommend 7-day expiration for invites - is this acceptable, or should they be permanent?

- [ ] **Contact limit for paid tiers:** Free tier is 3 contacts (D21). What about Standard ($3) and Pro ($9)? Recommend: Standard = 10, Pro = unlimited.

- [ ] **SMS for emergency alerts:** D20 specifies push + SMS fallback. SMS has cost (~$0.01/message) and requires phone number storage (privacy concern). Confirm this is desired, or should we be push-only for MVP?

- [ ] **Re-invite flow:** If contact loses access (uninstalls app, changes phone), should re-inviting them create a new inbox_id (they lose access to old videos) or somehow restore the same inbox? Recommend: new inbox with retroactive access to existing videos.

- [ ] **Contact notification when added:** Should contacts receive any notification when they're added (before accepting)? Current flow: they only know when they receive the invite link via user's chosen channel.

**Technical questions (can resolve during implementation):**

- [ ] Deep link handling for invite acceptance on both iOS and Android
- [ ] Deferred deep linking (link survives app install) - use Firebase Dynamic Links or Branch?
- [ ] Push notification delivery reliability - need fallback strategy beyond SMS?

---

## Decisions

| ID | Decision | Rationale | Alternatives Considered |
|----|----------|-----------|------------------------|
| TC-1 | One inbox per contact | Enables granular revocation; removing Bob doesn't affect Carol | Shared inbox for groups (adds complexity) |
| TC-2 | Invite via share sheet (we never see recipient) | Protects social graph; we can't be compelled to reveal contacts | We send invite email/SMS (reveals recipient to us) |
| TC-3 | Retroactive access for pending contacts | Aligns with pre-sharing model; user's intent is "they get everything" | Access starts only from acceptance (creates gap in protection) |
| TC-4 | Notify only on emergency (not every recording) | Prevents spam; activists may record dozens of times at event | Notify on every recording (notification fatigue) |
| TC-5 | Encrypted backup of contact list to server | Enables recovery after phone loss; we can't read the backup | Local-only (contacts lost if phone lost) |
| TC-6 | 7-day invite expiration | Prevents indefinite valid links; encourages follow-up | No expiration (security risk); 24-hour (too short for busy contacts) |
| TC-7 | Password required for remove (no biometric) | Prevents coerced removal via forced biometric | Biometric OK (faster but coercible) |

---

## Implementation Tasks

**Phase 1: Core Infrastructure (Backend)**
- [ ] Create inboxes table and API endpoints
- [ ] Create video_inbox table and wrapping logic
- [ ] Create contacts_backup endpoints
- [ ] Implement emergency alert endpoint
- [ ] Set up push notification infrastructure (FCM/APNs)

**Phase 2: Client - Add Contact Flow**
- [ ] Trusted Contacts settings screen
- [ ] Add contact dialog with explanation
- [ ] Invite link generation (inbox_id + key in fragment)
- [ ] Share sheet integration
- [ ] Local contact storage (encrypted)
- [ ] Contact backup to server

**Phase 3: Client - Accept Invite Flow**
- [ ] Deep link handling for invite URLs
- [ ] Deferred deep linking (survives install)
- [ ] Inbox registration API call
- [ ] Push token registration
- [ ] "Shared with me" inbox view

**Phase 4: Video Sharing Integration**
- [ ] On recording complete: wrap video key for all active contacts
- [ ] Store wrapped keys in video_inbox
- [ ] Contact's video list endpoint integration
- [ ] Chunk download + decrypt flow for contacts

**Phase 5: Emergency Alert**
- [ ] Hold-to-record detection (3 seconds)
- [ ] Emergency alert API call
- [ ] Push notification composition and send
- [ ] SMS fallback implementation
- [ ] Emergency mode UI indicator

**Phase 6: Contact Management**
- [ ] Contact status sync (pending -> active)
- [ ] Remove contact flow with password
- [ ] Access/download tracking per inbox
- [ ] Pending contact reminder (48 hours)

**Phase 7: Recovery**
- [ ] Contacts backup restore on new device
- [ ] Handle contact with revoked inbox (re-invite flow)

---

## Test Scenarios

| Scenario | Steps | Expected Result |
|----------|-------|-----------------|
| Add first contact | Settings > Trusted Contacts > Add > Enter name > Share via iMessage | Contact saved as Pending, share sheet opens with invite link |
| Contact accepts invite | Contact taps link > Installs app > Creates account | Contact can view all user's recordings; user sees status change to Active |
| Emergency alert | Hold record button 3 seconds | Recording starts, all contacts receive push notification immediately |
| Remove contact | Settings > Contact > Remove > Enter password | Contact status changes to Revoked, can't access new videos |
| Contact offline when invited | User sends invite, contact has no connectivity | Invite link works when contact comes online (within 7 days) |
| User loses phone, recovers | New phone > Login > Restore from backup | Contact list restored, all contacts still active |
| Coerced removal attempt | Attacker tries biometric to remove | Biometric rejected, password required |
| Max contacts (free) | Add 4th contact on free tier | "Upgrade to add more contacts" prompt |
| Expired invite | Contact taps link after 8 days | "This invite has expired" message |
| Contact views recording | Contact opens app > Views video | User can see "1 of 5 videos viewed" for this contact |

---

## Rollout Plan

**Alpha (Internal Testing):**
- [ ] Core add/accept flow with 2-3 test users
- [ ] Manual testing of all error states
- [ ] Verify anonymous inbox architecture (no social graph leakage)

**Beta (Limited External):**
- [ ] Full feature with 50-100 users
- [ ] Emergency alert testing (push + SMS)
- [ ] Contact recovery testing
- [ ] DV survivor feedback (with advocacy org if possible)

**GA (General Availability):**
- [ ] Feature complete
- [ ] All persona scenarios tested
- [ ] Documentation and help content
- [ ] Monitoring for failed invites, stuck pending contacts

---

## Privacy Redline Compliance

Per `docs/quality/PRIVACY-REDLINES.md`, this feature:

| Redline Category | Compliance |
|------------------|------------|
| User Identity | Contact names stored locally only, never sent to server |
| Content Information | Video content E2E encrypted, we never see it |
| Location Data | Optional, encrypted with video, user controls |
| Social Graph | Anonymous inboxes - we don't know who shares with whom |
| Behavioral Patterns | Download tracking per inbox, not per user identity |

**Key compliance note:** The anonymous inbox architecture specifically addresses the Social Graph redline. We store `video_id -> inbox_id` relationships, but we do NOT store `user_id -> inbox_id` (who owns which inbox) or `inbox_id -> contact_identity` (who the contact is).

---

## Appendix: Invite Link Format

```
https://witness.app/invite#inbox={inbox_id}&k={base64_key}

Example:
https://witness.app/invite#inbox=7f3a9c2e-1234-5678-abcd-ef0123456789&k=dGhpcyBpcyBhIDMyIGJ5dGUga2V5IGZvciBBRVMtMjU2

Components:
- inbox: UUID identifying the inbox (sent to server during registration)
- k: Base64-encoded AES-256 key (NEVER sent to server, stays in URL fragment)

URL fragment (#...) is not sent to server in HTTP requests.
This is the critical security property that keeps the encryption key private.
```

---

## Appendix: Emergency Alert Message Templates

**Push Notification:**
```
Title: Emergency Alert
Body: [User's display name] triggered an emergency alert. Open Witness to see their recordings.
```

**SMS Fallback:**
```
URGENT: [User's display name] triggered a Witness emergency alert. They may need help. Open the Witness app or download at witness.app
```

**In-App Alert (for contact):**
```
[User's display name] triggered an emergency alert
[timestamp]
[Location if available: "Last known location: [address or coordinates]"]

[View Recordings] button
```

---

*Spec complete. Requires the team review on open questions before implementation.*
