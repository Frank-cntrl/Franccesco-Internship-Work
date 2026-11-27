# Witness Alert - iOS App MVP Spec

## Overview

A simple iOS app that sends emergency alerts to trusted contacts when the user enters a scary situation (ICE encounter, police stop, etc.).

**Core value:** "My people know I'm in trouble and where I am."

**First user:** Mother-in-law (naturalized citizen, uses iMessage)

---

## Key Changes from v1

| Before | After | Why |
|--------|-------|-----|
| Gmail OAuth (primary) | iMessage (primary) | No OAuth complexity, uses what people actually use |
| SMS as backup | iMessage is SMS/iMessage | Simpler |
| Email templates | Text message templates | Shorter, more urgent |
| Complex setup | Minimal setup | Works under stress |

---

## User Flows

### Setup (one-time)

1. Add contacts (up to 5)
   - Name (required)
   - Phone number (required)

2. Create app PIN (4-6 digits)
   - Used for "I'm Okay" confirmation
   - Stored as hash + salt in Keychain

3. Customize message template (optional)
   - Default provided
   - User can edit

4. Set check-in window
   - Options: 30 min, 1 hour, 2 hours

5. Grant permissions
   - Location (When In Use)
   - Contacts (optional, for easy import)

### Send Alert (one action)

1. User activates via: Siri ("I need help"), widget tap, or in-app button
2. App gets current GPS location
3. App generates passcode (format: WORD-1234)
4. App opens Messages with pre-filled text to all contacts:

```
I need help.

Location: https://maps.apple.com/?q=LAT,LNG

If I don't check in within [X time], please check on me.

Passcode for all-clear: MAPLE-4719
Call me to verify any all-clear.
```

5. User taps Send (one tap - iOS requirement, cannot be bypassed)
6. App shows confirmation screen
7. ActiveAlert saved locally (for "I'm Okay" flow)

**Note:** iOS requires user to tap Send for iMessage/SMS. This cannot be automated. The app pre-fills everything - user just confirms.

### Send "I'm Okay" (PIN required)

1. User opens app
2. User taps "I'm Okay"
3. User enters PIN
4. App opens Messages with pre-filled text:

```
I'm okay. Situation resolved.

Passcode: MAPLE-4719

Please call me to confirm.
```

5. User taps Send
6. ActiveAlert cleared

---

## Data Models

```swift
struct Contact: Codable, Identifiable {
    let id: UUID
    var name: String
    var phone: String
}

struct UserSettings: Codable {
    var contacts: [Contact]  // max 5
    var messageTemplate: String
    var checkInWindow: Int  // minutes: 30, 60, or 120
    var userName: String  // for message personalization
    // PIN hash and salt stored separately in Keychain
}

struct ActiveAlert: Codable {
    let id: UUID
    let passcode: String
    let timestamp: Date
    let latitude: Double
    let longitude: Double
    let sentTo: [UUID]  // contact IDs
}
```

---

## Storage

| Data | Location | Encryption |
|------|----------|------------|
| Contacts | UserDefaults (JSON) | iOS Data Protection |
| Message template | UserDefaults | iOS Data Protection |
| Check-in window | UserDefaults | iOS Data Protection |
| PIN hash + salt | Keychain | Keychain encryption |
| Active alert | UserDefaults | iOS Data Protection |

**Removed:** OAuth tokens (no longer needed)

---

## Technical Requirements

### Location

- Use `CLLocationManager`
- Request "When In Use" permission
- High accuracy (`kCLLocationAccuracyBest`)
- Format as Apple Maps link: `https://maps.apple.com/?q=LAT,LNG`

### iMessage/SMS

- Use `MFMessageComposeViewController`
- Pre-fill recipients (phone numbers) and body
- User must tap Send (iOS requirement, cannot be bypassed)
- Works with iMessage or falls back to SMS automatically

### Passcode Generation

- Wordlist: ~500 common, easy-to-pronounce nouns
- Format: `WORD-1234` (random word + hyphen + 4 random digits)
- Store with ActiveAlert
- Purpose: Recipients can verify "I'm Okay" is real, not coerced

### PIN System

- 4-6 numeric digits
- Hash with SHA-256 + random salt
- Store hash and salt in Keychain
- Verify by hashing input and comparing
- Lock out after 5 failed attempts (5 min cooldown)

### Rate Limiting

- Max 3 alerts per rolling 24-hour window
- Track timestamps locally
- Show remaining alerts on home screen
- Prevents accidental spam

---

## UI Screens

### 1. HomeView
- Large "Send Alert" button (prominent, easy to tap under stress)
- Status: contact count, alerts remaining (X of 3)
- If alert active: show "I'm Okay" button and alert timestamp
- Nav to Contacts and Settings

### 2. ContactsView
- List of contacts
- Add/edit/delete
- Show name and phone for each
- Enforce 5 contact max
- Import from Contacts app (optional)

### 3. SettingsView
- Message template editor with preview
- Check-in window picker (30 min / 1 hr / 2 hr)
- Change PIN
- User name (for messages)
- Test Alert button

### 4. OnboardingView (first launch)
- Welcome screen explaining purpose
- Add at least one contact
- Create PIN
- Grant location permission
- Optional: customize message
- Done / "Send Test Alert" option

### 5. PINEntryView
- Numeric keypad
- 4-6 dots showing entry progress
- Verify on complete
- Show error on wrong PIN
- Lock out message if too many failures

### 6. AlertSentView
- Confirmation message
- List of recipients
- Reminder about check-in window
- "Done" button returning to home

---

## Activation Methods

### 1. In-App Button
- Always available on home screen
- Single tap to begin alert flow

### 2. Siri Shortcut
- Custom intent: `SendAlertIntent`
- Suggested phrase: "I need help"
- Donate shortcut after setup complete
- Add "Add to Siri" button in settings

### 3. Home Screen Widget
- WidgetKit small widget
- Shows "Ready" or "Alert Active"
- Tap deep-links to app and triggers alert flow

---

## Constraints (Anti-Abuse)

| Constraint | Value |
|------------|-------|
| Max contacts | 5 |
| Max alerts per 24h | 3 |
| Max recipients per alert | 5 (same as contacts) |

**Removed:** Device attestation (not needed for MVP personal use)

---

## Error Handling

| Scenario | Behavior |
|----------|----------|
| No network | Location may be stale; warn user but allow alert |
| Location permission denied | Send alert without location, show warning |
| No contacts configured | Block alert, prompt to add contacts |
| Message cancelled by user | Show "Alert not sent" clearly |
| Messages app unavailable | Show error (rare edge case) |

---

## Future Enhancements (Not in MVP)

### Secure Document Storage
- Store passport/ID photos encrypted in app
- Quick access shortcut
- PIN protected
- See Doc Storage track in PRODUCT-TRACKS.md

### Digital Signature Verification
- App generates Ed25519 keypair
- "I'm okay" messages are signed
- Recipients can verify signature
- Proves message came from app, not coerced manual send

### Prepare Mode
- Checklist to harden device before risky situation
- Disable Face ID (hold Side + Volume)
- Enable Airplane Mode
- Disable notification previews

### Automated Check-in Timer
- App sends reminder notification at check-in window
- If user doesn't respond, option to auto-send follow-up

### Recipient Opt-in
- Contacts confirm they want to receive alerts
- Prevents unwanted notifications

### Messenger/WhatsApp Support
- For users whose contacts prefer those platforms
- Would require API integration

---

## Build Prompts for AI

### Prompt 1: Project + Data Layer
```
Create an iOS app (Swift, SwiftUI, iOS 17+) called "Witness Alert"

Data models:
- Contact: id (UUID), name (String), phone (String)
- UserSettings: contacts ([Contact], max 5), messageTemplate (String),
  checkInWindow (Int: 30/60/120), userName (String)
- ActiveAlert: id (UUID), passcode (String), timestamp (Date),
  latitude (Double), longitude (Double), sentTo ([UUID])

Storage:
- Keychain for: PIN hash/salt (use KeychainAccess or Valet library)
- UserDefaults for: contacts (JSON), settings, active alert

Include: ContactStore, SettingsStore, AlertStore as @Observable classes
```

### Prompt 2: Core Flows
```
Implement Send Alert flow:
1. Get current location (CLLocationManager, high accuracy)
2. Generate passcode: random word from 500-word list + "-" + 4 random digits
3. Build message from template with:
   - Apple Maps link: https://maps.apple.com/?q=LAT,LNG
   - Check-in window time
   - Passcode
4. Open MFMessageComposeViewController with:
   - Recipients: all contact phone numbers
   - Body: the built message
5. On send complete: Save ActiveAlert to UserDefaults
6. Enforce 3/day rate limit (check timestamps before allowing)

Implement I'm Okay flow:
1. Show PIN entry screen
2. Verify against stored hash
3. Open MFMessageComposeViewController with "I'm okay" message + passcode
4. On send complete: Clear ActiveAlert
```

### Prompt 3: UI Screens
```
Build SwiftUI screens:

1. HomeView:
   - Large red "Send Alert" button (prominent, 200pt tall)
   - Status text: "3 contacts ready" and "3 alerts remaining today"
   - If ActiveAlert exists: Show "I'm Okay" button and "Alert sent at [time]"
   - Navigation to ContactsView and SettingsView

2. ContactsView:
   - List of contacts with name and phone
   - Swipe to delete
   - Add button (sheet with name/phone fields)
   - Max 5 contacts enforced

3. SettingsView:
   - TextEditor for message template
   - Picker for check-in window (30 min / 1 hr / 2 hr)
   - TextField for user name
   - "Change PIN" button
   - "Send Test Alert" button

4. OnboardingView:
   - PageView with: Welcome → Add Contact → Create PIN → Location Permission → Done
   - Cannot skip adding contact or PIN

5. PINEntryView:
   - 6 circles showing progress
   - Number pad (1-9, 0, delete)
   - "Forgot PIN" resets app (with confirmation)

6. AlertSentView:
   - Checkmark icon
   - "Alert sent to [names]"
   - "Check in within [time] or they'll worry"
   - Done button
```

### Prompt 4: Siri + Widget
```
Add Siri Shortcut:
- Create SendAlertIntent using App Intents framework
- Phrase: "I need help"
- Donate shortcut after onboarding complete
- Intent triggers same flow as in-app button

Add Home Screen Widget (WidgetKit):
- Small widget (systemSmall)
- Shows "Ready" with checkmark, or "Alert Active" with timestamp
- Tap opens app to HomeView
- If alert active, tap opens app with I'm Okay flow ready
```

---

## Human Setup Required

### Before Building
- [ ] Apple Developer account active
- [ ] Create App ID in Apple Developer portal
- [ ] Create provisioning profile

### Configuration Values Needed
- Bundle ID (e.g., com.witness.alert)

### After Building
- [ ] TestFlight distribution for beta testing (mother-in-law)
- [ ] App Store submission (later, if expanding beyond personal use)

---

## Mother-in-Law MVP Checklist

- [ ] Add 3 contacts: spouse, daughter, son-in-law
- [ ] Create PIN she'll remember
- [ ] Set check-in window (1 hour?)
- [ ] Add Siri shortcut ("I need help")
- [ ] Add widget to home screen
- [ ] Do one test alert so family knows what to expect
- [ ] She knows: tap widget → tap Send → done

---

## Project Values (from CLAUDE.md)

This app exists to help people hold power accountable:

1. Recording/documenting interactions with authorities is a constitutional right
2. Side with the less powerful party in power imbalances
3. Evidence matters because institutions lie
4. Preparation is not paranoia

When making product decisions, ask: "Who benefits if I hedge on this?" If it's the institution with power, don't hedge.
