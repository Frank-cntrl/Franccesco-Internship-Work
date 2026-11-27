# Witness: Sharing Model Revision

**Version:** 1.0
**Date:** February 2026
**Author:** UX Design (Staff Level)
**Status:** Draft for Review
**Supersedes:** Journey 3 and Share Flow Screens in `01-full-ux-design.md`

---

## Executive Summary

This document revises the Witness sharing model based on product owner direction:

> **Old model:** User records, then manually selects videos to share with specific people.
> **New model:** Trusted contacts automatically have access to ALL recordings by default. One-off sharing with non-contacts is secondary.

This change aligns with the core use case: "If something happens to me, my people already have access. I don't need to share while being detained."

---

## Table of Contents

1. [Revised Mental Model](#1-revised-mental-model)
2. [Updated Journey: Trusted Contact Setup](#2-updated-journey-trusted-contact-setup)
3. [Updated Journey: Contact Views Shared Content](#3-updated-journey-contact-views-shared-content)
4. [Notification Strategy](#4-notification-strategy)
5. [Key Screen Wireframes](#5-key-screen-wireframes)
6. [Onboarding Changes](#6-onboarding-changes)
7. [Edge Cases](#7-edge-cases)
8. [Secondary Path: One-Off Sharing](#8-secondary-path-one-off-sharing)
9. [Design Principles Applied](#9-design-principles-applied)

---

## 1. Revised Mental Model

### Previous Mental Model (Being Replaced)

```
RECORD --> REVIEW --> DECIDE TO SHARE --> SELECT RECIPIENT --> SEND

User records, then decides what to share and with whom.
Problem: Assumes user has time and freedom to share after recording.
```

### New Mental Model

```
SET UP TRUSTED CONTACTS --> RECORD --> CONTACTS ALREADY HAVE ACCESS

Sharing happens BEFORE the event, not after.
Trusted contacts are pre-authorized to see everything.
```

### Key Conceptual Shifts

| Concept | Old Model | New Model |
|---------|-----------|-----------|
| **When sharing happens** | After recording | Before recording (setup time) |
| **Default access** | No one | Trusted contacts see all |
| **User action to share** | Required for every video | None required (pre-authorized) |
| **Mental analogy** | Email attachment | Emergency contact on medical records |
| **Core question** | "Who should see this?" | "Who should have access if something happens?" |

### The "Emergency Contact" Analogy

Trusted contacts in Witness work like emergency contacts in healthcare:
- You designate them once, during calm times
- They automatically have access when something happens
- You don't need to remember to call them during the emergency
- They're pre-authorized to act on your behalf

**This is not sharing. This is pre-authorization.**

---

## 2. Updated Journey: Trusted Contact Setup

**Replaces:** Stage 1.6 in original document (lines 473-494)
**User Goal:** Designate people who will have access to my recordings
**Emotional Arc:** Thoughtful consideration --> Confidence in protection --> Peace of mind

---

### Stage 2.1: Introduction to Trusted Contacts

**User's mindset:** "Who should I give access to?"

**What they need to understand:**
- Trusted contacts can see ALL recordings automatically
- This happens in real-time as recordings sync to cloud
- They don't need to do anything to access - it's already available
- This is about who you trust with your safety, not who you want to share videos with

**What can go wrong:**
- User thinks this is like sharing on social media
- User doesn't understand the "all recordings" scope
- User adds people they wouldn't want seeing everything
- User skips because it feels overwhelming

**How we recover:**
- Frame as "emergency contact" not "share settings"
- Clear explanation: "Everyone you add will see everything you record"
- Example scenarios showing why this matters
- Easy to do later, but explain the risk of waiting

**Screen content:**
```
+-------------------------------------------+
|  <- Back                                  |
|                                           |
|       Who should have your back?          |
|                                           |
|   If your phone is seized, these people   |
|   will already have access to your        |
|   recordings. No action needed.           |
|                                           |
|   They can see:                           |
|   - Every recording you make              |
|   - As soon as it syncs to the cloud      |
|   - From any device                       |
|                                           |
|   Think: Who would you call from jail?    |
|   Who needs to know what happened to you? |
|                                           |
|   +-----------------------------------+   |
|   |      Add Trusted Contact          |   |
|   +-----------------------------------+   |
|                                           |
|   [I'll do this later]                    |
|   (Your recordings won't be accessible    |
|    to anyone if your phone is seized)     |
|                                           |
+-------------------------------------------+
```

---

### Stage 2.2: Add Contact

**User's mindset:** "Let me add my sister/lawyer/partner"

**What they need to see/know:**
- Simple email entry (contacts integration optional)
- Relationship label (helps user remember why they added them)
- Preview of what contact will see
- Clear that contact will be notified of the invite

**What can go wrong:**
- Typo in email
- User adds someone then has second thoughts
- Contact email is from a service that blocks our emails
- User wants to add someone who already uses Witness

**How we recover:**
- Email validation before sending
- Review screen before confirming
- Option to resend invite
- Detect existing Witness accounts and streamline

**Screen content:**
```
+-------------------------------------------+
|  <- Back                                  |
|                                           |
|       Add Trusted Contact                 |
|                                           |
|   Email address                           |
|   +-----------------------------------+   |
|   | maria.sister@email.com            |   |
|   +-----------------------------------+   |
|                                           |
|   Who is this person to you? (optional)   |
|   +-----------------------------------+   |
|   | Sister                            |   |
|   +-----------------------------------+   |
|                                           |
|   What they'll receive:                   |
|   +-----------------------------------+   |
|   | An email inviting them to view    |   |
|   | your Witness recordings. They'll  |   |
|   | create an account and see all     |   |
|   | your past and future recordings.  |   |
|   +-----------------------------------+   |
|                                           |
|   +-----------------------------------+   |
|   |        Send Invitation            |   |
|   +-----------------------------------+   |
|                                           |
+-------------------------------------------+
```

---

### Stage 2.3: Confirm Addition

**User's mindset:** "Am I sure about this?"

**What they need to see/know:**
- Summary of what access they're granting
- Confirmation this is revocable
- That contact will be notified

**Screen content:**
```
+-------------------------------------------+
|  <- Back                                  |
|                                           |
|       Confirm Access                      |
|                                           |
|   You're giving access to:                |
|                                           |
|   Maria Santos                            |
|   maria.sister@email.com                  |
|   "Sister"                                |
|                                           |
|   They will be able to:                   |
|   * View all your recordings              |
|   * Download your recordings              |
|   * See when you record (new uploads)     |
|                                           |
|   They will NOT be able to:               |
|   * Delete your recordings                |
|   * See your account details              |
|   * Share with others                     |
|                                           |
|   You can revoke access anytime.          |
|                                           |
|   +-----------------------------------+   |
|   |          Confirm                  |   |
|   +-----------------------------------+   |
|                                           |
+-------------------------------------------+
```

---

### Stage 2.4: Invitation Sent

**User's mindset:** "Did it work? Will they get it?"

**What they need to see/know:**
- Invitation sent confirmation
- What contact will see
- What happens if they don't accept
- Option to add more contacts

**Screen content:**
```
+-------------------------------------------+
|                                           |
|       Invitation Sent                     |
|                                           |
|   Maria Santos will receive an email      |
|   with instructions to view your          |
|   recordings.                             |
|                                           |
|   STATUS                                  |
|   +-----------------------------------+   |
|   | Maria Santos          Pending     |   |
|   | Invited just now                  |   |
|   | [Resend] [Cancel invite]          |   |
|   +-----------------------------------+   |
|                                           |
|   Once they accept, they'll have          |
|   access to all your recordings           |
|   immediately.                            |
|                                           |
|   +-----------------------------------+   |
|   |     Add Another Contact           |   |
|   +-----------------------------------+   |
|                                           |
|   [Continue to app]                       |
|                                           |
+-------------------------------------------+
```

---

### Stage 2.5: Contact Accepts

**System notification to user when contact accepts**

```
+-------------------------------------------+
|                                           |
|   Maria Santos accepted your              |
|   trusted contact invitation.             |
|                                           |
|   She now has access to all your          |
|   recordings.                             |
|                                           |
|   [View trusted contacts]    [Dismiss]    |
|                                           |
+-------------------------------------------+
```

---

## 3. Updated Journey: Contact Views Shared Content

**New journey - not in original document**
**User:** The trusted contact (Sandra from Persona 3, receiving access to Carlos's recordings)
**User Goal:** View my person's recordings, especially if something happened
**Emotional Arc:** Concern/Worry --> Access --> Relief/Understanding --> Possible action

---

### Stage 3.1: Receiving the Invitation

**Contact's mindset:** "Carlos wants me to have access to his recordings?"

**What they need to understand:**
- What Witness is and why it exists
- What access they're being granted
- That this is about supporting Carlos, not surveillance
- They need to create an account to view

**What can go wrong:**
- Email goes to spam
- Contact doesn't understand what Witness is
- Contact is uncomfortable with the responsibility
- Contact's email system blocks the link

**How we recover:**
- Clear sender name ("Carlos Garcia via Witness")
- Explanation of what Witness is and why it matters
- FAQ link for concerns
- Multiple delivery attempts with different formats

**Email content:**
```
Subject: Carlos Garcia wants you to have access to his Witness recordings

---

Carlos Garcia has designated you as a trusted contact in Witness.

What is Witness?
Witness is an app that uploads encrypted video evidence to the cloud
while recording. If Carlos's phone is seized, his recordings survive.

What does this mean for you?
Carlos wants you to have access to all his recordings. This is for
his protection - if something happens, you'll have the evidence.

You can:
- View all of Carlos's past recordings
- See new recordings as they sync
- Download recordings if needed

To accept this invitation and view Carlos's recordings:

[Accept Invitation]

If you have questions about this responsibility:
[Learn more about being a Trusted Contact]

---
This invitation expires in 7 days. After that, Carlos will need
to send a new invitation.
```

---

### Stage 3.2: Creating Account / Accepting

**Contact's mindset:** "Let me set this up so I can help"

**What they need to do:**
- Create a Witness account (or sign in if existing)
- Accept the trusted contact role
- Understand what they can now access

**Streamlined flow for trusted contacts:**
- No need to explain recording features (they're a viewer)
- Focus on viewing experience
- Minimal onboarding (they're here for someone else)

**Screen content (after clicking email link):**
```
+-------------------------------------------+
|                                           |
|            witness                        |
|                                           |
|   Carlos Garcia wants you to have         |
|   access to his recordings.               |
|                                           |
|   +-----------------------------------+   |
|   | "If anything happens to me, my    |   |
|   |  sister Sandra will have the      |   |
|   |  evidence."                        |   |
|   |                        - Carlos   |   |
|   +-----------------------------------+   |
|                                           |
|   Create an account to accept:            |
|                                           |
|   Email                                   |
|   +-----------------------------------+   |
|   | sandra@email.com                  |   |
|   +-----------------------------------+   |
|                                           |
|   Password                                |
|   +-----------------------------------+   |
|   | ********                          |   |
|   +-----------------------------------+   |
|                                           |
|   +-----------------------------------+   |
|   |    Create Account & Accept        |   |
|   +-----------------------------------+   |
|                                           |
+-------------------------------------------+
```

---

### Stage 3.3: Viewing Dashboard (Trusted Contact View)

**Contact's mindset:** "What has Carlos recorded? Is he okay?"

**What they need to see:**
- Carlos's recordings (chronological, recent first)
- When each was recorded
- Whether Carlos is actively recording now (if applicable)
- Clarity that this is Carlos's content, not theirs

**What can go wrong:**
- Contact is overwhelmed by volume of recordings
- Contact doesn't know which recording matters
- Contact can't tell if Carlos is currently in trouble
- Contact confuses Carlos's recordings with their own (if they also record)

**How we recover:**
- Clear visual distinction: "Carlos's recordings"
- Most recent first with clear timestamps
- Possible "alert" indicators (see notification strategy)
- Separate tabs for own recordings vs. shared access

**Screen content:**
```
+-------------------------------------------+
|                                           |
|   Carlos Garcia's Recordings              |
|   Trusted contact since Jan 10            |
|                                           |
|   +-----------------------------------+   |
|   | [!] 3 new recordings today        |   |
|   +-----------------------------------+   |
|                                           |
|   TODAY                                   |
|   +-------+---------------------------+   |
|   |[thumb]| 5:23                      |   |
|   |  >    | Today 3:45 PM             |   |
|   |       | (2 hours ago)             |   |
|   +-------+---------------------------+   |
|   +-------+---------------------------+   |
|   |[thumb]| 2:11                      |   |
|   |  >    | Today 2:30 PM             |   |
|   +-------+---------------------------+   |
|   +-------+---------------------------+   |
|   |[thumb]| 1:45                      |   |
|   |  >    | Today 1:15 PM             |   |
|   +-------+---------------------------+   |
|                                           |
|   YESTERDAY                               |
|   +-------+---------------------------+   |
|   |[thumb]| 8:32                      |   |
|   |  >    | Yesterday 6:00 PM         |   |
|   +-------+---------------------------+   |
|                                           |
+-------------------------------------------+
```

---

### Stage 3.4: Viewing a Specific Recording

**Contact's mindset:** "What happened here?"

**What they need to see:**
- Full video playback
- Metadata (when, duration)
- Location if Carlos enabled it
- Option to download

**Screen content:**
```
+-------------------------------------------+
|  <- Carlos's Recordings                   |
|                                           |
|   +-----------------------------------+   |
|   |                                   |   |
|   |      [VIDEO PLAYER]               |   |
|   |           >                       |   |
|   |       [progress bar]              |   |
|   |                                   |   |
|   +-----------------------------------+   |
|                                           |
|   Carlos Garcia's Recording               |
|   Today 3:45 PM - 5:23 - 312 MB          |
|                                           |
|   Location: Phoenix, AZ (if enabled)      |
|                                           |
|   -----------------------------------     |
|                                           |
|   +-----------------------------------+   |
|   |        Download Video             |   |
|   +-----------------------------------+   |
|                                           |
|   Note: Downloaded videos are still       |
|   protected by Carlos's encryption.       |
|   Store them securely.                    |
|                                           |
+-------------------------------------------+
```

---

### Stage 3.5: Alert Scenario - Something May Be Wrong

**Contact's mindset:** "Carlos recorded something and I need to check"

See [Notification Strategy](#4-notification-strategy) for when this triggers.

**Screen content (push notification + in-app):**
```
PUSH NOTIFICATION:
+-------------------------------------------+
| WITNESS                                   |
| Carlos Garcia recorded 3 videos in the    |
| past 30 minutes. Tap to view.             |
+-------------------------------------------+

IN-APP ALERT:
+-------------------------------------------+
|                                           |
|   [!] ACTIVITY ALERT                      |
|                                           |
|   Carlos Garcia                           |
|   3 recordings in the past 30 minutes     |
|                                           |
|   This may indicate Carlos is             |
|   documenting an ongoing situation.       |
|                                           |
|   +-----------------------------------+   |
|   |      View Recordings              |   |
|   +-----------------------------------+   |
|                                           |
|   [Dismiss]                               |
|                                           |
+-------------------------------------------+
```

---

## 4. Notification Strategy

### The Core Problem

**Notification spam vs. missing critical events**

If Maria records 50 videos at a protest:
- Notifying Sandra 50 times = spam, she'll mute notifications
- Not notifying at all = Sandra doesn't know Maria might be in trouble

### Design Principle Applied

> **Principle 1: Certainty Under Stress**
> The contact needs to know when something might be wrong, without being overwhelmed by routine recordings.

### Notification Tiers

#### Tier 1: Emergency Alert (User-Triggered)

**When it happens:** User explicitly triggers emergency alert
**What contact receives:** Immediate push notification + SMS (if configured)
**Message:** "Maria Santos triggered an emergency alert in Witness. View her recordings now."

This is the "panic button" - user chooses to escalate.

```
Implementation:
- Button in recording screen: "Alert Contacts"
- Requires confirmation tap (prevent accidental)
- Sends immediately regardless of other settings
```

#### Tier 2: Elevated Activity Alert (System-Triggered)

**When it happens:** Unusual recording pattern detected
**What contact receives:** Push notification (not SMS)
**Message:** "Maria Santos has recorded 5 videos in the past hour. Tap to view."

**Triggers:**
- 3+ recordings within 30 minutes
- Single recording over 10 minutes
- Recording in new location (if location enabled) during unusual hours

```
Implementation:
- Server-side pattern detection
- Configurable thresholds by user
- Contact can adjust their notification preferences
```

#### Tier 3: Daily Digest (Optional)

**When it happens:** End of day if any new recordings
**What contact receives:** Email summary
**Message:** "Maria recorded 12 videos today. View in Witness."

**Default:** OFF (contact can enable)

```
Implementation:
- Opt-in per contact
- Email only, not push
- Aggregates all activity
```

#### Tier 4: Silent Availability

**When it happens:** Every recording
**What contact receives:** Nothing (content available in app)
**Message:** None

This is the default for normal recordings. Contact can check app anytime.

### Notification Settings

**User (recorder) controls:**
```
+-------------------------------------------+
| Trusted Contact Notifications             |
|                                           |
| When should your contacts be notified?    |
|                                           |
| [X] When I trigger an emergency alert     |
|     Always on - cannot disable            |
|                                           |
| [X] When I record multiple videos quickly |
|     3+ recordings in 30 minutes           |
|                                           |
| [ ] When I record any video               |
|     Not recommended - may cause spam      |
|                                           |
| [ ] Daily summary of my recordings        |
|                                           |
+-------------------------------------------+
```

**Contact (viewer) controls:**
```
+-------------------------------------------+
| Notifications from Maria Santos           |
|                                           |
| [X] Emergency alerts                      |
|     Always receive (required)             |
|                                           |
| [X] Elevated activity alerts              |
|                                           |
| [X] Push notifications                    |
| [X] Email notifications                   |
|                                           |
| [ ] Daily digest                          |
|                                           |
+-------------------------------------------+
```

### Edge Case: Protest Scenario

**Situation:** Maria attends a protest and records 50 videos over 4 hours.

**Notification behavior:**
1. First 3 recordings in 30 min: Elevated activity alert sent to Sandra
2. Recordings 4-50: No additional notifications (Sandra already alerted)
3. If Maria triggers emergency: Emergency alert sent immediately
4. End of day: Daily digest available if Sandra opted in

**Reset logic:**
- Activity alert resets after 2 hours of no recording
- If Maria records again 2+ hours later, new activity alert can trigger

---

## 5. Key Screen Wireframes

### 5.1 Trusted Contacts Management (Revised)

**Replaces:** Section 6.8 in original document

```
+-------------------------------------------+
| < Settings                                |
|                                           |
|   Trusted Contacts                        |
|                                           |
|   These people have access to ALL your    |
|   recordings automatically.               |
|                                           |
|   ACTIVE (2)                              |
|   +-----------------------------------+   |
|   | Maria Santos                   >  |   |
|   | Sister - Accepted Jan 12          |   |
|   | Can view all recordings           |   |
|   +-----------------------------------+   |
|   +-----------------------------------+   |
|   | James Chen                     >  |   |
|   | Lawyer - Accepted Jan 15          |   |
|   | Can view all recordings           |   |
|   +-----------------------------------+   |
|                                           |
|   PENDING (1)                             |
|   +-----------------------------------+   |
|   | roberto@email.com              >  |   |
|   | Invited Jan 20 - Waiting          |   |
|   | [Resend] [Cancel]                 |   |
|   +-----------------------------------+   |
|                                           |
|   +-----------------------------------+   |
|   |      + Add Trusted Contact        |   |
|   +-----------------------------------+   |
|                                           |
|   Free plan: 3 contacts max               |
|   You have 1 spot remaining               |
|                                           |
+-------------------------------------------+
```

### 5.2 Contact Detail / Revoke Access

```
+-------------------------------------------+
| < Trusted Contacts                        |
|                                           |
|   Maria Santos                            |
|   Sister                                  |
|                                           |
|   maria.sister@email.com                  |
|                                           |
|   -----------------------------------     |
|   ACCESS                                  |
|   -----------------------------------     |
|                                           |
|   Status: Active                          |
|   Since: January 12, 2026                 |
|                                           |
|   Can view: All recordings (47 videos)    |
|   Last viewed: Today, 2:30 PM             |
|                                           |
|   -----------------------------------     |
|   NOTIFICATION SETTINGS                   |
|   -----------------------------------     |
|                                           |
|   Maria will be notified:                 |
|   [X] Emergency alerts                    |
|   [X] Elevated activity (3+ in 30 min)    |
|   [ ] Every recording                     |
|                                           |
|   -----------------------------------     |
|                                           |
|   +-----------------------------------+   |
|   |        Revoke Access              |   |
|   +-----------------------------------+   |
|                                           |
|   Maria will lose access to all           |
|   recordings. She may have already        |
|   downloaded copies.                      |
|                                           |
+-------------------------------------------+
```

### 5.3 Recording Screen - Alert Contacts Button

**Addition to:** Section 6.2 Recording Screen

```
+-------------------------------------------+
| * 9:41                    * REC       [B] |
+-------------------------------------------+
|                                           |
|   +===================================+   |
|   ||                                 ||   |
|   ||                                 ||   |
|   ||     [CAMERA VIEWFINDER]         ||   |
|   ||                                 ||   |
|   ||                                 ||   |
|   +===================================+   |
|                                           |
+-------------------------------------------+
|                                           |
|   * RECORDING                 2:34        |
|                                           |
|   [cloud] Secured through 2:28            |
|   [||||||||||||    ] 85%                  |
|                                           |
|   +---------------+   +---------------+   |
|   |               |   |               |   |
|   |   [square]    |   |    [!]        |   |
|   |     STOP      |   | ALERT         |   |
|   |               |   | CONTACTS      |   |
|   +---------------+   +---------------+   |
|   Hold to stop         Tap to notify      |
|                                           |
+-------------------------------------------+
```

**Alert Contacts confirmation:**
```
+-------------------------------------------+
|                                           |
|       Alert Trusted Contacts?             |
|                                           |
|   This will immediately notify:           |
|   - Maria Santos (Sister)                 |
|   - James Chen (Lawyer)                   |
|                                           |
|   They will receive a push notification   |
|   and can view your recordings now.       |
|                                           |
|   Use this if you need them to know       |
|   something is happening.                 |
|                                           |
|   +-----------------------------------+   |
|   |         Send Alert                |   |
|   +-----------------------------------+   |
|                                           |
|   [Cancel]                                |
|                                           |
+-------------------------------------------+
```

### 5.4 Trusted Contact App - Main Navigation

Contacts who receive access see a different app experience:

```
+-------------------------------------------+
| * 9:41                               [B]  |
+-------------------------------------------+
|                                           |
|   witness                                 |
|                                           |
|   PEOPLE I'M WATCHING                     |
|   +-----------------------------------+   |
|   | Carlos Garcia                  >  |   |
|   | Brother - 3 new recordings        |   |
|   +-----------------------------------+   |
|   +-----------------------------------+   |
|   | Ana Martinez                   >  |   |
|   | Friend - No new recordings        |   |
|   +-----------------------------------+   |
|                                           |
|   MY RECORDINGS                           |
|   +-----------------------------------+   |
|   | 12 recordings               >     |   |
|   | You haven't set up trusted        |   |
|   | contacts yet.                     |   |
|   +-----------------------------------+   |
|                                           |
|   [Want to protect your own evidence?]    |
|   [Set up trusted contacts]               |
|                                           |
+-------------------------------------------+
|                                           |
|   [home]        [record]      [settings]  |
|                                           |
+-------------------------------------------+
```

---

## 6. Onboarding Changes

### Increased Prominence of Trusted Contacts

**Original onboarding order:**
1. Value Proposition
2. Account Creation
3. Permissions
4. Encryption Explanation
5. Trusted Contact Setup <-- Optional, skippable
6. Ready Confirmation

**Revised onboarding order:**
1. Value Proposition
2. Account Creation
3. Permissions
4. **Trusted Contacts Setup** <-- Moved up, emphasized
5. Encryption Explanation <-- Explains why contacts can see but we can't
6. Ready Confirmation

### Why This Order Change

Trusted contacts are now THE core feature, not an add-on. Users should understand:

1. "The whole point is that your people have access"
2. "You're not protected if no one else can see your videos"
3. "Recording alone isn't enough - someone needs to have your back"

### Revised Value Proposition Screen

```
+-------------------------------------------+
|                                           |
|   [Visual: Phone seized -> Sister         |
|    receives notification -> Evidence      |
|    accessible on her phone]               |
|                                           |
|   If your phone is seized,                |
|   your people already have access.        |
|                                           |
|   Witness uploads encrypted video         |
|   to people you trust, while you record.  |
|                                           |
|   Not after. During.                      |
|                                           |
|   +-----------------------------------+   |
|   |         Get Started               |   |
|   +-----------------------------------+   |
|                                           |
|   [Skip for now]                          |
|                                           |
+-------------------------------------------+
```

### Trusted Contact Setup - Onboarding Version

```
+-------------------------------------------+
|                                           |
|   Who should have your back?              |
|                                           |
|   Choose 1-3 people who will have         |
|   automatic access to your recordings.    |
|                                           |
|   These could be:                         |
|   - A family member who can act for you   |
|   - A lawyer who might need the evidence  |
|   - A trusted friend who'll check on you  |
|                                           |
|   They'll see everything you record.      |
|   Choose people you trust completely.     |
|                                           |
|   +-----------------------------------+   |
|   |     + Add Trusted Contact         |   |
|   +-----------------------------------+   |
|                                           |
|   [I'll do this later]                    |
|                                           |
|   Warning: If you skip this, your         |
|   recordings won't be accessible to       |
|   anyone if your phone is seized.         |
|                                           |
+-------------------------------------------+
```

### Skip Warning - Stronger Than Original

If user chooses "I'll do this later":

```
+-------------------------------------------+
|                                           |
|   Are you sure?                           |
|                                           |
|   Without trusted contacts:               |
|                                           |
|   [X] Your recordings will upload         |
|   [X] They'll be encrypted and safe       |
|                                           |
|   BUT:                                    |
|   [ ] No one can access them if you can't |
|   [ ] Your evidence may never be seen     |
|                                           |
|   This is the most important step.        |
|   You can always change contacts later.   |
|                                           |
|   +-----------------------------------+   |
|   |    Add a Trusted Contact          |   |
|   +-----------------------------------+   |
|                                           |
|   [Skip anyway - I understand the risk]   |
|                                           |
+-------------------------------------------+
```

---

## 7. Edge Cases

### 7.1 Contact Hasn't Accepted Invite Yet

**Situation:** User adds trusted contact but contact hasn't accepted.

**User experience:**
- Contact shows as "Pending" in trusted contacts list
- User can resend invite or cancel
- Warning shown: "This person doesn't have access yet"

**What happens to recordings:**
- Recordings sync to cloud normally
- When contact accepts, they gain access to ALL recordings (past and future)
- Backlog is immediately available

**UX for pending state:**
```
+-------------------------------------------+
|   PENDING CONTACTS                        |
|   +-----------------------------------+   |
|   | roberto@email.com              >  |   |
|   | Invited 3 days ago                |   |
|   | [!] Not yet accepted              |   |
|   |                                   |   |
|   | Roberto won't see your recordings |   |
|   | until they accept the invite.     |   |
|   |                                   |   |
|   | [Resend invite]  [Cancel invite]  |   |
|   +-----------------------------------+   |
+-------------------------------------------+
```

**Notification to user:**
- Day 3: "Roberto hasn't accepted yet. Resend invite?"
- Day 7: "Invitation to Roberto expired. Send new invite?"

### 7.2 User Records 50 Videos at a Protest

**Situation:** High-volume recording during an event

**Contact experience:**
1. **First alert:** After 3 recordings in 30 min, elevated activity notification
2. **No spam:** Remaining 47 recordings don't trigger individual notifications
3. **In-app:** Contact sees all 50 recordings when they open app
4. **Emergency:** If user triggers alert, contact notified immediately

**UX for contact:**
```
+-------------------------------------------+
|                                           |
|   [!] High Activity                       |
|                                           |
|   Maria Santos                            |
|   47 recordings in the past 4 hours       |
|                                           |
|   This may be from a protest or           |
|   ongoing incident. Recordings are        |
|   available to view.                      |
|                                           |
|   +-----------------------------------+   |
|   |      View All Recordings          |   |
|   +-----------------------------------+   |
|                                           |
+-------------------------------------------+
```

### 7.3 Contact Removes Themselves

**Situation:** Contact no longer wants to be a trusted contact

**Contact's option:**
```
+-------------------------------------------+
|                                           |
|   Remove yourself as Maria's              |
|   trusted contact?                        |
|                                           |
|   You will:                               |
|   - Lose access to all recordings         |
|   - Stop receiving notifications          |
|   - No longer be alerted in emergencies   |
|                                           |
|   Maria will be notified that you         |
|   removed yourself.                       |
|                                           |
|   +-----------------------------------+   |
|   |         Remove Myself             |   |
|   +-----------------------------------+   |
|                                           |
|   [Cancel]                                |
|                                           |
+-------------------------------------------+
```

**User notification:**
```
Maria Santos receives:
"James Chen removed themselves as your trusted contact.
They no longer have access to your recordings.
[Add a new contact]"
```

### 7.4 User Has No Contacts When Recording

**Situation:** User skipped trusted contact setup and is now recording

**Post-recording prompt:**
```
+-------------------------------------------+
|                                           |
|           Recording Saved                 |
|           2:34 - 156 MB                   |
|                                           |
|   [phone] Saved on phone            OK    |
|   [cloud] Uploaded to cloud         OK    |
|                                           |
|   -----------------------------------     |
|                                           |
|   [!] No one else can access this         |
|                                           |
|   You haven't set up trusted contacts.    |
|   If your phone is seized, no one will    |
|   be able to view this recording.         |
|                                           |
|   +-----------------------------------+   |
|   |    Add Trusted Contact Now        |   |
|   +-----------------------------------+   |
|                                           |
|   [Record again]    [Not now]             |
|                                           |
+-------------------------------------------+
```

### 7.5 Contact's Account Is Compromised

**Situation:** Contact's account is hacked

**Mitigation:**
- User can revoke contact's access immediately
- Revocation takes effect within minutes
- Contact loses access to all recordings
- Previously downloaded videos cannot be revoked (honest limitation)

**User warning when revoking:**
```
+-------------------------------------------+
|                                           |
|   Revoke James Chen's access?             |
|                                           |
|   James will immediately lose access      |
|   to all your recordings in Witness.      |
|                                           |
|   However:                                |
|   - James may have already downloaded     |
|     copies of your recordings             |
|   - We cannot revoke downloaded videos    |
|                                           |
|   +-----------------------------------+   |
|   |        Revoke Access              |   |
|   +-----------------------------------+   |
|                                           |
|   [Cancel]                                |
|                                           |
+-------------------------------------------+
```

### 7.6 User Wants to Exclude Specific Recordings

**Situation:** User has trusted contacts but doesn't want them to see a specific recording (e.g., accidental recording, private content)

**This is intentionally difficult.** The mental model is "trusted contacts see everything."

**Options:**
1. **Delete the recording** - removes from cloud, contacts lose access
2. **Don't record** - if it's not for protection, don't use Witness

**Not provided:**
- Per-video sharing controls
- "Hide from contacts" option
- Selective sharing

**Why:** This keeps the mental model simple and ensures users only record what they'd be okay with contacts seeing. This prevents the "forgot to share" failure mode.

**If user requests this feature:**
```
+-------------------------------------------+
|                                           |
|   Witness is designed for evidence        |
|   protection, not general video storage.  |
|                                           |
|   Your trusted contacts see everything    |
|   because in an emergency, you may not    |
|   be able to choose what to share.        |
|                                           |
|   If you don't want contacts to see       |
|   a recording, you can delete it.         |
|                                           |
|   [Learn more about our design]           |
|                                           |
+-------------------------------------------+
```

---

## 8. Secondary Path: One-Off Sharing

### When This Applies

One-off sharing is for:
- Sharing with someone who isn't a trusted contact
- Sharing a specific video for a specific purpose
- Temporary access (lawyer for a case, journalist for a story)

This is NOT the primary path. Most users should rely on trusted contacts.

### One-Off Share Flow

**Accessed from:** Recording Detail screen

```
+-------------------------------------------+
| < Recording Details                       |
|                                           |
|   Share This Recording                    |
|                                           |
|   TRUSTED CONTACTS (automatic access)     |
|   Maria Santos, James Chen already        |
|   have access to this recording.          |
|                                           |
|   -----------------------------------     |
|                                           |
|   SHARE WITH SOMEONE ELSE                 |
|                                           |
|   Share with a specific person who        |
|   isn't a trusted contact.                |
|                                           |
|   They will ONLY see this recording,      |
|   not your other videos.                  |
|                                           |
|   Email address                           |
|   +-----------------------------------+   |
|   | journalist@newspaper.com          |   |
|   +-----------------------------------+   |
|                                           |
|   Access expires after:                   |
|   [7 days v]                              |
|                                           |
|   [ ] Allow download                      |
|                                           |
|   +-----------------------------------+   |
|   |           Share                   |   |
|   +-----------------------------------+   |
|                                           |
+-------------------------------------------+
```

### One-Off vs. Trusted Contact Comparison

| Aspect | Trusted Contact | One-Off Share |
|--------|-----------------|---------------|
| **What they see** | All recordings | One specific recording |
| **Access duration** | Permanent (until revoked) | Time-limited (default 7 days) |
| **Setup effort** | Once, during calm time | Per-video, as needed |
| **Notifications** | Emergency alerts, activity | Delivery confirmation only |
| **Use case** | Family, lawyer | Journalist, temp access |
| **User action** | None after setup | Required for each share |

---

## 9. Design Principles Applied

### Principle 1: Certainty Under Stress

**Application in new sharing model:**
- User doesn't need to think about sharing during recording
- Contact access is pre-configured and automatic
- "Alert Contacts" is one tap with clear confirmation
- No ambiguity about who has access (trusted contacts = everyone)

### Principle 2: Ready Before You Need It

**Application in new sharing model:**
- Sharing (trusted contact setup) happens before the event
- When user records, contacts already have access
- No post-event friction to get evidence to the right people
- Setup happens during onboarding, not during emergency

### Principle 3: Your Evidence, Your Control

**Application in new sharing model:**
- User explicitly chooses who their trusted contacts are
- Access can be revoked anytime
- Clear visibility into who has access and what they've viewed
- Honest about limitations (can't revoke downloads)

### Principle 4: Trust Is Earned, Not Assumed

**Application in new sharing model:**
- Clear explanation of what trusted contacts can see
- Confirmation step when adding contacts
- Transparency about what we can and cannot see
- Honest about revocation limitations

### Principle 5: Works When Nothing Else Does

**Application in new sharing model:**
- If phone is seized, contacts already have access
- No action required from user during/after emergency
- Contacts can view from any device
- System doesn't depend on user having phone access

---

## Appendix A: Changes from Original Document

### Sections Replaced

| Original Section | This Document Section |
|------------------|----------------------|
| Journey 3: Sharing (lines 753-936) | Section 2, 3, 8 |
| Stage 1.6: Trusted Contact Setup (lines 473-494) | Section 2, 6 |
| Share Flow Screens (lines 1227-1237) | Section 5, 8 |
| Section 6.8: Trusted Contacts Screen (lines 1644-1679) | Section 5.1, 5.2 |

### New Additions

- Notification strategy (Section 4)
- Contact's journey and experience (Section 3)
- Edge cases comprehensive treatment (Section 7)
- Alert Contacts button in recording screen (Section 5.3)
- Trusted contact app navigation (Section 5.4)
- Revised onboarding flow (Section 6)

### Unchanged Sections

The following sections from the original document remain valid:
- Experience Principles (Section 1)
- User Personas (Section 2)
- Journey 1: Onboarding (with modifications in Section 6)
- Journey 2: Recording
- Journey 4: Recovery
- Information Architecture (Section 4)
- Competitive Analysis (Section 7)
- Most of Screen Inventory (Section 5)
- Visual Design Recommendations (Section 8.5)
- Accessibility Requirements (Section 8.6)

---

## Appendix B: Open Questions for Product Owner

### Priority: High

**Q1: Should pending contacts receive recordings retroactively?**

Current design: Yes, when they accept, they see all past recordings.

Alternative: Only recordings from acceptance forward.

**Recommendation:** Yes to retroactive access. User invited them for a reason.

---

**Q2: Emergency alert - SMS or app-only?**

SMS is more reliable but:
- Costs money per message
- Requires phone number (more PII)
- May not work internationally

**Recommendation:** Push notification for MVP. SMS as paid add-on for v2.

---

**Q3: Maximum trusted contacts for free tier?**

Current design: 3 contacts (from original pricing doc)

This may be limiting for someone with multiple family members + lawyer.

**Recommendation:** Keep at 3 for free. Standard tier: 10. Pro: unlimited.

---

**Q4: Can trusted contacts share with others?**

Current design: No. Trusted contacts can view and download but not re-share through the app.

**Recommendation:** Maintain this limitation. Re-sharing breaks the trust chain.

---

### Priority: Medium

**Q5: Access log - should user see when contacts view?**

Pro: Transparency
Con: May feel surveillance-y in reverse

**Recommendation:** Show "last viewed" but not detailed view log. Balance transparency with not making contacts feel watched.

---

**Q6: Expired invitations - automatic or manual cleanup?**

Current design: Invitations expire after 7 days

**Recommendation:** Auto-expire with notification to user. They can resend if still needed.

---

*Document ready for product owner review.*
