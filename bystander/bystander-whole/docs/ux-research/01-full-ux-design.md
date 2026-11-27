# Witness: Complete UX Design Document

> **STATUS: HISTORICAL REFERENCE — NOT CANONICAL**
>
> This document is an early UX exploration with valuable research, personas, and design thinking. It is **not** the source of truth for product decisions. Inline annotations by the team identify unresolved disagreements and open questions — many have since been promoted to the PRD open questions section or locked as decisions.
>
> **Canonical sources:** `docs/specs/decisions-log.md` (decisions), `docs/prd/2026-02-09-prototype-prd.md` (requirements + open questions). If this document contradicts either, the decisions log and PRD win.

**Version:** 1.0
**Date:** February 2026
**Author:** UX Design (Staff Level)
**Status:** Historical reference (superseded by PRD + decisions log)

---

## Table of Contents

1. [Experience Principles](#1-experience-principles)
2. [User Personas](#2-user-personas)
3. [Journey Maps](#3-journey-maps)
4. [Information Architecture](#4-information-architecture)
5. [Screen Inventory](#5-screen-inventory)
6. [Key Screen Wireframes](#6-key-screen-wireframes)
7. [Competitive Analysis](#7-competitive-analysis)
8. [Open Questions & Recommendations](#8-open-questions--recommendations)

---

## 1. Experience Principles

These principles guide every design decision in Witness. They are ordered by priority when conflicts arise.

### Principle 1: Certainty Under Stress

> **When fear is high, ambiguity is failure.**

The user may be shaking. They may not be able to look at the screen. They need to *know* without *thinking*:
- Is it recording?
- Is my evidence safe?
- Did it work?

**Design implications:**
- Binary states: recording/not recording, synced/not synced
- Color coding that works without reading: red = recording, green = secured
- Status always visible, never hidden behind menus
- Audio/haptic feedback for key state changes
- Large, high-contrast elements visible in bright sunlight

**Anti-patterns to avoid:**
- Spinner with no context ("Uploading..." what? when?)
- Ambiguous icons that require interpretation
- States that require reading text to understand
- Any UI that requires two hands or focused attention

---

### Principle 2: Ready Before You Need It

> **The moment of need is not the moment to learn.**

The app should feel like a loaded weapon in the good sense: ready, waiting, predictable. When someone needs to record, there is no time for:
- Loading screens
- Tutorial prompts
- "Updating..."
- Login screens

**Design implications:**
- Record button is always visible on home screen
- One tap to start recording (no confirmation dialogs)
- App launches to ready state, not to library or settings
- Background sync ensures everything is up-to-date before needed
- Permissions requested during onboarding, not during emergency

**Anti-patterns to avoid:**
- "Please update to continue"
- Multi-step flows to start recording
- Login required before emergency function
- Any friction between "open app" and "recording"

---

### Principle 3: Your Evidence, Your Control

> **We hold your evidence. We don't own it.**

The user decides:
- Who sees their videos
- When to share
- When to delete
- Whether to upload to cloud at all

We never:
- Share without explicit consent
- Delete without explicit action
- Make access decisions for them
- Suggest who should see their evidence

**Design implications:**
- Sharing is always explicit, never automatic -- (well, it needs to be explicit but the user should be able to share all or share a specific, because without the share all, how will it be safely in someones hands. That should be the default path -> your sharing this with people who will use it if you can't. Sharing specific one offs is a secondar thing.)
- Deletion requires confirmation with clear consequences (and can't be "streamlined"  or by passed by biometric scanning.)
- Access logs show who has viewed what
- Revocation is always available (with honest limitations explained)

**Anti-patterns to avoid:**
- Auto-sharing to "improve experience"
- Soft-delete that isn't really delete
- Hidden sharing with "partners"
- Ambiguous consent language

---

### Principle 4: Trust Is Earned, Not Assumed

> **Tell the truth about what we can and cannot see.**

Users are trusting us with evidence that could determine their freedom, their family's safety, their legal case. That trust must be earned through radical transparency:

- What data do we have?
- What can we see?
- What happens if we're subpoenaed?
- What happens if we're hacked?

**Design implications:**
- Onboarding explains our encryption model in plain language
- Settings show exactly what data we store
- "What we know about you" is always accessible
- Honest limitations (we see your email, storage usage, share recipients)

**Anti-patterns to avoid:**
- Vague "bank-level security" marketing language
- Hiding what data we collect
- Implying we're more secure than we are
- Legal-speak that obscures reality

---

### Principle 5: Works When Nothing Else Does

> **Your situation may fail. This app cannot.**

Network down? We save locally. Phone dies? We resume when charged. Phone seized? Cloud has it. Lost phone? Recovery works.

The app must be more resilient than the user's situation.

**Design implications:**
- Offline-first architecture visible in UI
- Clear communication of dual backup (local + cloud)
- Recovery path tested and documented
- Degraded states are functional, not error states

**Anti-patterns to avoid:**
- "No internet connection" as a blocker
- Hiding offline state
- Recovery that requires support tickets
- Features that fail silently

(Do we need a principle of transparency about how we are funded, or will seek funding? Right now, bootstraped, everything is being paid for by the person building it in their free time. Future, not sure, we are balancing a public good and the need to earn an income, possible paid tiers with broader/more general faetures, donations, institutional licenses, partnerships). earn trust through transparency. This coulda lso hurt us, depending on how framed.

Do we need transparency about our principles of protecting our users, and ourselves, by entirely limiting our access to their data? Maybe mention that the current state of affairs, where we know who owns what video chunks, but nothing about the videos other than the time they were uploaded, is not the ideal end-state, but a place in time on the way to even more security and privacy? This could actually hurt us, depending on how framed.
---

## 2. User Personas

### Persona 1: Maria - The Prepared Immigrant

**Demographics:**
- 34 years old, lives in Phoenix, AZ
- Came from Guatemala 8 years ago, has DACA status
- Works as a home healthcare aide
- Has two children (8 and 12), both US citizens
- Speaks English fluently, Spanish at home

**Situation:**
Maria has seen ICE activity in her neighborhood increase dramatically in the past year. Two coworkers have been detained. She takes the same bus route every day and worries about being stopped. Her husband is a US citizen, but she knows that doesn't protect her from detention.

**Goals:**
- "If something happens to me, I need my family to know immediately"
- "I want evidence of how I was treated"
- "I need my sister to be able to access any recordings if I can't"

**Fears:**
- Phone being taken before she can tell anyone where she is
- Children not knowing what happened to her
- Being deported without any documentation of the encounter
- Using an app that isn't actually private

**Current behavior:**
- Has her sister as emergency contact
- Keeps lawyer's number in her wallet
- Sometimes records encounters with phone camera
- Uses WhatsApp to stay in touch with family

**Technology comfort:**
- Comfortable with smartphones
- Uses apps daily (WhatsApp, Facebook)
- Not technical - doesn't understand cloud vs local
- Needs Spanish language option

**What Witness must deliver for Maria:**
- One-tap recording that feels instant
- Clear confirmation her family will be notified
- Spanish language support
- Evidence that the app actually protects her privacy
- Simple explanation of what happens if phone is seized

---

### Persona 2: Darnell - The Activist Documenter

**Demographics:**
- 27 years old, lives in Minneapolis
- Works as a community organizer for housing rights
- Has been attending and documenting protests for 6 years
- Active on social media, 12K followers

**Situation:**
Darnell has been at dozens of protests. He's seen phones grabbed from protesters' hands. He's been kettled, pushed, pepper-sprayed. He knows that video evidence is often the only thing that holds police accountable - and he's seen that evidence disappear when phones are confiscated.

**Goals:**
- "I want my footage to survive no matter what happens to me"
- "I need to get this to journalists and lawyers, not just social media"
- "I want other protesters to know I'm recording - witness solidarity"

**Fears:**
- Phone seized and footage lost
- Being identified through app data
- App failing in the moment when it matters most
- Footage being used against other protesters

**Current behavior:**
- Live streams some encounters (Instagram, Facebook)
- Uses Signal for communication
- Has VPN and privacy tools
- Knows his rights but knows they're not always respected

**Technology comfort:**
- Very comfortable with technology
- Privacy-conscious, uses encrypted services
- Understands cloud storage and encryption concepts
- Will read documentation and verify claims

**What Witness must deliver for Darnell:**
- Proof that encryption is real (open source? audit reports?)
- Ability to share securely with journalists/lawyers
- "Witness alert" to notify others he's recording
- No identifying metadata in videos
- Clear explanation of what metadata we do store

---

### Persona 3: Sandra - The Supportive Sister

**Demographics:**
- 41 years old, US citizen (naturalized 15 years ago)
- Lives in Chicago, works as an office manager
- Her younger brother has temporary protected status
- Has stable income, owns a home

**Situation:**
Sandra's brother Carlos lives in a state with aggressive immigration enforcement. She's terrified for him but feels helpless. She wants to do something concrete to protect him. She's heard about apps that can help but isn't sure which ones to trust.

**Goals:**
- "I want to make sure Carlos is protected"
- "I need to be able to help if something happens to him"
- "I want to support others in the same situation"

**Fears:**
- Getting a call that Carlos was detained
- (Carlos disappearing and not being able to figure out where he is)
- Not being able to help from a distance
- Wasting money on something that doesn't work
- Making things worse by drawing attention

**Current behavior:**
- Calls Carlos regularly to check in
- Follows immigration news
- Has donated to immigration advocacy orgs
- Doesn't use many privacy tools herself

**Technology comfort:**
- Average smartphone user
- Uses iPhone, comfortable with App Store
- Doesn't think about privacy much
- Willing to pay for things that work

**What Witness must deliver for Sandra:**
- Way to sponsor/gift accounts to vulnerable family
- Clear trusted contact system so she can receive alerts
- Simple recipient experience (doesn't need to be power user)
- Confidence that the service is legitimate

---

## 3. Journey Maps

### Journey 1: Onboarding (Install to Ready)

**User Goal:** Get the app set up so I'm protected when I need it

**Emotional Arc:** Cautious skepticism → Growing trust → Confident preparedness

---

#### Stage 1.1: Discovery & Download

**User's mindset:** "Will this actually protect me? Can I trust this?"

**What they need to see/know:**
- What this app does in one sentence
- Who made it and why
- That it's not a scam or surveillance tool
- Social proof (who else uses it)

**What can go wrong:**
- App Store description is vague or scammy-looking
- Reviews mention bugs or privacy concerns
- Download is large, takes forever
- Required iOS/Android version excludes their phone

**How we recover:**
- Clear, honest App Store description with specific claims
- Respond to reviews professionally
- Keep app size minimal
- Support older OS versions where possible

---

#### Stage 1.2: First Launch - Value Proposition

**User's mindset:** "Show me this is worth my time"

**What they need to see/know:**
- Core value prop in 10 seconds or less
- This is different from regular camera
- Their evidence will survive
- Option to skip and explore

**What can go wrong:**
- Too much text, user skips everything
- Confusing metaphors or jargon
- No way to skip (feels trapped)
- Looks like every other app

**How we recover:**
- Visual demonstration over text (what do you mean, specifically? there are many potential parts to this across privacy, upload, local backup, etc)
- Plain language, no jargon
- Always allow skip with graceful degradation
- Distinctive but trustworthy visual design

**Screen content:**
```
[Visual: Phone recording → phone being grabbed → evidence still in cloud]

Your video is safe before anyone can stop it.

Witness uploads encrypted video while you record.
If your phone is seized, your evidence survives.

[Get Started]                    [Skip for now]
```

---

#### Stage 1.3: Account Creation

**User's mindset:** "What are they going to do with my information?"

**What they need to see/know:**
- Why account is needed (sync, recovery, sharing) (what is the real use case, here? Spam prevention?)
- What we do with their email
- Password requirements and why
- Option for anonymous-ish usage (what is our current status - check w/ eng, what is our path to actual anonymity, and roadmap?)

**What can go wrong:**
- Requires too much info (name, phone, etc.)
- Password requirements are frustrating
- No explanation of why account needed
- Social login raises privacy concerns

**How we recover:**
- Email-only signup (minimal data)
- Clear explanation: "Email is used for recovery and sharing. We don't sell it."
- Strong but reasonable password requirements (don't password managers make this mot? What is adoptio nof password managers across the population and our target?)
- No social login (privacy-conscious users distrust it)

---

#### Stage 1.4: Permission Requests

**User's mindset:** "Why do you need this? Are you spying on me?"

**What they need to see/know:**
- Why each permission is needed
- What happens if they decline
- They can change their mind later
- We don't access these in background

**Permissions needed:**
1. Camera - "To record video"
2. Microphone - "To capture audio"
3. Location (optional) - "To timestamp where evidence was captured" (to help family figure out what happened to you if needed, and to support evidence chain of custody if you go to court or media)
4. Notifications - "To alert you when uploads complete"

**What can go wrong:**
- All permissions requested at once (overwhelming)
- No explanation (feels grabby)
- Declining breaks the app
- Dark patterns to force acceptance

**How we recover:**
- Request in context when feature is used (we can't wait for video/audio/gps when they go to hit record, for some, that might already be too late, no?)
- Clear one-sentence explanation for each
- App works without optional permissions
- Easy to grant later from settings

**Example permission prime screen:**
```
Witness needs camera access to record video.

We only access your camera when you tap Record.
We never access it in the background.

[Allow Camera Access]

You can change this anytime in Settings.
```

---

#### Stage 1.5: Encryption Explanation

**User's mindset:** "What does encrypted actually mean for me?"

**What they need to see/know:**
- Their videos are encrypted before upload
- We cannot see their videos (honest about what we CAN see)
- What happens if government asks for data (and realistic ability for them to decrypt it)
- How recovery works with encryption
- (What about a technical white paper for those who want more details, or organizations who want it? Maybe not in onboarding, but somewhere? Pros/cons/risks?)

**What can go wrong:**
- Too technical, user tunes out
- Too simple, user doesn't trust
- Claims seem too good to be true
- No way to verify claims

**How we recover:**
- Layered explanation (simple → detailed)
- Honest about limitations
- Link to technical documentation
- Third-party audits when available

**Example:**
```
Your videos are encrypted on your phone
before they ever leave it.

What we CAN see:
- Your email address
- How much storage you use
- (what device/user telemtry do we want/need that is high value to us but no value to attackers, like device model, OS?)
- Who you share with (our plan is to eliminate this awareness in the future, this is just a short term measure to get Alpha/Beta started)

What we CANNOT see:
- Your video content
- What you recorded
- When you recorded
- Where you rcorded

If the government asks for your videos,
we can only give them encrypted files
we cannot decrypt.

[Learn more about our security]  [Continue]
```

---

#### Stage 1.6: Trusted Contact Setup

**User's mindset:** "Who should I notify if something happens?"

**What they need to see/know:**
- What trusted contacts receive
- When they're notified
- How to add contacts
- Can skip and add later

**What can go wrong:**
- Doesn't understand what contacts receive
- Contacts feel spammed by invite
- Too many steps to add
- Can't skip this step

**How we recover:**
- Clear preview of what contact receives
- Respectful invite message
- Quick add by email or phone
- Always skippable
- (Invites are time bound? How do we make sure only the invited person gets it/uses it)

---

#### Stage 1.7: Ready State

**User's mindset:** "Am I actually protected now?"

**What they need to see/know:**
- Setup is complete
- How to start recording
- That the app is ready to use
- Optional: test recording

**What can go wrong:**
- Unclear if setup worked
- Doesn't know how to find record button
- Forgets about app until emergency

**How we recover:**
- Clear "You're protected" confirmation
- Visual highlight of record button
- Optional: guided test recording
- Reminder notification option (if they want)

---

### Journey 2: Recording (Launch to Confirmation)

**User Goal:** Capture evidence that will survive no matter what

**Emotional Arc:** Urgency/fear → Focus on situation → Relief/confirmation

---

#### Stage 2.1: Quick Launch

**User's mindset:** "I need to record NOW"

**What they need to see/know:**
- App opens immediately
- Record button is obvious
- Current status (ready/recording)
- No obstacles between open and record

**What can go wrong:**
- App needs to update
- Slow launch time
- Login required
- Tutorial pops up

**How we recover:**
- Never block for updates
- Optimize cold start time (<1 second)
- Auth happens in background
- No interstitials on launch after onboarding
- (Do we create an automation where the user can click it in one press to automatically start recording, rather than 2 presses with ou rmain app, or does this just cause confusion for most people? Maybe we give multiple Options?)

**Launch methods to support:**
- App icon tap
- Lock screen shortcut (iOS/Android)
- Widget (one-tap record)
- Siri/Google Assistant ("Start Witness")
- Back tap shortcut (accessibility)

---

#### Stage 2.2: Ready State

**User's mindset:** "I'm about to record, is this thing ready?"

**What they need to see/know:**
- App is ready to record
- Storage available
- Network status (connected/offline)
- Previous recordings are safe

**What can go wrong:**
- Unclear if app is ready
- Storage full warning blocks recording
- Network status confuses user
- Can't tell if signed in

**How we recover:**
- Clear visual "ready" state
- Storage warning is soft (can still record)
- Network status is informational, not blocking
- Auth status subtle but visible

---

#### Stage 2.3: Recording Active

**User's mindset:** "Is it actually recording? Is it uploading?"

**What they need to see/know:**
- Recording is active (unmistakable)
- Duration of recording (why do they need to know this?)
- Upload progress (why do they need to know progress?)
- Local save confirmation 

**Visual hierarchy (most to least important):**
1. Recording indicator (dominant)
2. Duration timer
3. Cloud sync status
4. Stop button

**What can go wrong:**
- User not sure if recording
- Accidentally stops recording
- Sync status confusing
- Screen locks and stops recording

**How we recover:**
- Large, pulsing red indicator
- Stop requires deliberate action (not accidental tap)
- Sync status is simple: synced/syncing/waiting
- Recording continues with screen lock (this is counter to the idea we don't recodr when the screen is locked. This migth be something people want, but this is in tension now and not something we necessarily need to start. Does recording block lock screen unless explicitely initiated?)

**Recording screen states:**

```
STATE: Recording + Uploading (Good Connection)
┌─────────────────────────────────────────┐
│                                         │
│         [CAMERA VIEWFINDER]             │
│                                         │
│                                         │
├─────────────────────────────────────────┤
│  ● REC  2:34                           │
│  ☁ Secured through 2:28                │
│  ████████████░░░░  87%                  │
│                                         │
│            [ ■ STOP ]                   │
└─────────────────────────────────────────┘
```
(Words instead of affordance for "secured through." That seems cuotner to guidance. People likely want to know how many "seconds or moments" are not "safe".)
```
STATE: Recording + Poor Connection
┌─────────────────────────────────────────┐
│                                         │
│         [CAMERA VIEWFINDER]             │
│                                         │
│                                         │
├─────────────────────────────────────────┤
│  ● REC  2:34                           │
│  ☁ Secured through 0:45  ⚠ Slow        │
│  ███░░░░░░░░░░░░░  22%                  │
│  Saving locally. Will upload when       │
│  connection improves.                   │
│            [ ■ STOP ]                   │
└─────────────────────────────────────────┘
```
(this has words instead of clear affordance. That seems counter to your guidance.)

```
STATE: Recording + Offline
┌─────────────────────────────────────────┐
│                                         │
│         [CAMERA VIEWFINDER]             │
│                                         │
│                                         │
├─────────────────────────────────────────┤
│  ● REC  2:34                           │
│  📱 Saving to phone                     │
│  No connection - will upload when       │
│  back online                            │
│                                         │
│            [ ■ STOP ]                   │
└─────────────────────────────────────────┘
```
(Maybe standard iconography that shows no connection + very clear short adn succinct langauge??)
---

#### Stage 2.4: Stop Recording

**User's mindset:** "Did I get it? Is it safe?"

**What they need to see/know:**
- Recording stopped
- Video saved (where?)
- Upload status
- What to do next

**What can go wrong:**
- Accidental stop
- Unclear if saved
- Upload fails silently
- Doesn't know where video went

**How we recover:**
- Stop requires hold or double-tap (not single tap)
- Immediate "Saved" confirmation
- Upload status visible
- Clear path to view/share

---

#### Stage 2.5: Post-Recording Confirmation

**User's mindset:** "Did it work? Am I protected?"

**What they need to see/know:**
- Recording is saved
- Duration and key details
- Cloud sync status
- Options: view, share, record again

**What can go wrong:**
- Sync failed, user doesn't know
- Can't find the recording
- Accidentally deletes
- Wants to share but doesn't know how

**How we recover:**
- Clear sync status with retry option
- Recording visible in confirmation
- Delete requires confirmation
- Share button prominent

**Post-recording confirmation:**
```
┌─────────────────────────────────────────┐
│                                         │
│            ✓ Recording Saved            │
│               2:34 • 156 MB             │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │                                 │   │
│  │      [VIDEO THUMBNAIL]         │   │
│  │                                 │   │
│  └─────────────────────────────────┘   │
│                                         │
│  📱 Saved on phone                 ✓   │
│  ☁  Uploaded to cloud             ✓   │
│                                         │
│  [Share]  [View]  [Record Again]       │
│                                         │
└─────────────────────────────────────────┘
```
(how important is a thumbnail? We don't currently generate oen)
If upload incomplete:
```
┌─────────────────────────────────────────┐
│                                         │
│            ✓ Recording Saved            │
│               2:34 • 156 MB             │
│                                         │
│  📱 Saved on phone                 ✓   │
│  ☁  Uploading...              45%      │
│     Safe to close app - upload          │
│     will continue in background         │
│                                         │
│  [Share when ready]  [Record Again]    │
│                                         │
└─────────────────────────────────────────┘
```
(where are these screens showing? In the recording/viewfinder? In a video search page?)
---

### Journey 3: Sharing (Select to Confirm)

**User Goal:** Get evidence to someone I trust, securely

**Emotional Arc:** Deliberate → Careful selection → Confidence in delivery

---

#### Stage 3.1: Initiate Share

**User's mindset:** "I need to get this to my lawyer/family"

**What they need to see/know:**
- What they're sharing
- Who can receive it
- How secure the share is
- Option to preview before sharing

**What can go wrong:**
- Shares wrong video
- Doesn't understand encryption of share
- Recipient doesn't get it
- Share link leaks

**How we recover:**
- Clear preview of video before share
- Explain share security in plain terms
- Delivery confirmation
- No public links (registered recipients only)

---

#### Stage 3.2: Select Recipient

**User's mindset:** "Who should see this?"

**What they need to see/know:**
- Trusted contacts (pre-configured)
- Add new recipient option
- What recipient will receive
- Recipient doesn't need the app (just email + browser)

**What can go wrong:**
- Typos email address wrong
- Sends to wrong person
- Recipient rejects or ignores
- Adding new recipient is cumbersome

**How we recover:**
- Email validation
- Confirm recipient before send
- Delivery and view receipts
- Quick add new recipient flow
- (use built in contacts app but also offer manual?)
---

#### Stage 3.3: Customize Share (Optional)

**User's mindset:** "What exactly am I giving them access to?"

**What they need to see/know:**
- Access duration (permanent vs expiring)
- Download permission (view-only vs downloadable)
- (Everything or only a specific video or set of videos)
- Message to include
- Can revoke later

**What can go wrong:**
- Options are confusing
- Defaults are wrong for situation
- Doesn't realize permanence of download
- Revocation doesn't work as expected

**How we recover:**
- Smart defaults (48 hour access, no download) (I don't understand what you mean ehre)
- Plain language for each option (Maybe we have something like "emergency contacts" vs "sharing group" vs "one off" like setup. Emergency get access to everything by default. Sharing group get access to soem configurable scenario, mabye a place/time, and one-off is sharing a specific video manually after the fact)
- Clear warning about downloads
- Honest about revocation limitations

---

#### Stage 3.4: Confirm Share

**User's mindset:** "Am I sure about this?"

**What they need to see/know:**
- Summary of what's being shared
- Who will receive it
- What access they'll have
- Confirmation this is intentional

**What can go wrong:**
- Accidental share
- Changed mind after confirm
- Doesn't understand what recipient sees
- Share fails silently

**How we recover:**
- Review screen before confirm
- Brief window to cancel
- Preview of recipient experience
- Clear success/failure message

---

#### Stage 3.5: Delivery Confirmation

**User's mindset:** "Did they get it? Did they see it?" (I see value to this but I'm not sure how thi fits into the bigger picture of emergency cotnacts vs sharing groups vs one offs.)

**What they need to see/know:**
- Share was delivered
- Recipient has been notified
- When/if they view it
- Option to revoke or extend

**What can go wrong:**
- Email goes to spam (When do we email someone about a video?)
- Recipient doesn't know how to view
- No feedback on whether seen
- Want to revoke but can't find option

**How we recover:**
- Clear delivery confirmation
- Simple viewing instructions in email
- View receipts
- Revoke always accessible from share details

**Share flow screens:**
```
STEP 1: Select video
┌─────────────────────────────────────────┐
│  ← Share Recording                      │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │     [VIDEO THUMBNAIL]           │   │
│  │     2:34 • Jan 15, 2:34 PM     │   │
│  └─────────────────────────────────┘   │
│                                         │
│  Sharing this video will send an        │
│  encrypted link to your recipient.      │
│  They'll need to create a Witness       │
│  account to view it.                    │
│                                         │
│            [Continue]                   │
└─────────────────────────────────────────┘

STEP 2: Select recipient
┌─────────────────────────────────────────┐
│  ← Who should receive this?             │
│                                         │
│  TRUSTED CONTACTS                       │
│  ┌─────────────────────────────────┐   │
│  │ Maria Santos (Sister)        ○ │   │
│  │ James Chen (Lawyer)          ○ │   │
│  └─────────────────────────────────┘   │
│                                         │
│  + Add new recipient                    │
│                                         │
│            [Continue]                   │
└─────────────────────────────────────────┘

STEP 3: Confirm
┌─────────────────────────────────────────┐
│  ← Confirm Share                        │
│                                         │
│  SHARING                                │
│  Recording from Jan 15, 2:34 PM         │
│                                         │
│  WITH                                   │
│  James Chen (jchen@lawfirm.com)        │
│                                         │
│  ACCESS                                 │
│  View only • Expires in 7 days         │
│  [Change access settings]               │
│                                         │
│  James will receive an email with       │
│  secure viewing instructions.           │
│                                         │
│            [Share]                      │
└─────────────────────────────────────────┘
```

---

### Journey 4: Recovery (New Phone to Evidence Access)

**User Goal:** Get back to my evidence after losing my phone

**Emotional Arc:** Crisis/panic → Hope → Relief → Back to protected

---

#### Stage 4.1: Crisis Context

**User's mindset:** "My phone is gone - did I lose everything?"

**What they need to see/know:**
- Their evidence is in the cloud
- They can access it from a new device
- Recovery process is straightforward
- What they'll need (email, password)

**What can go wrong:**
- Forgot they have cloud backup
- Doesn't have email/password access
- Password forgotten
- New phone is different platform

**How we recover:**
- Recovery messaging in marketing/onboarding
- Password recovery flow
- Recovery key option (set up in advance)
- Cross-platform support

---

#### Stage 4.2: Download & Login

**User's mindset:** "How do I get back in?"

**What they need to see/know:**
- Download app on new device
- Login with existing credentials
- Evidence is downloading
- Account is secure

**What can go wrong:**
- Can't find app in store
- Forgot password
- 2FA on old device
- Login errors

**How we recover:**
- Clear app name, searchable 
- Password reset via email (I'm not clear about the technical or UX flow between the standard keystores, recovery, and our own account recovery mechanisms.)
- Recovery codes for 2FA
- Clear error messages with resolution steps

---

#### Stage 4.3: Sync & Restore

**User's mindset:** "Is everything still there?"

**What they need to see/know:**
- Account recognized
- Evidence downloading (I don't think we need to download unless they specifically want to watch a vieo)
- How long it will take
- All recordings accounted for

**What can go wrong:**
- Sync is slow
- Some recordings missing
- Storage not available
- Encryption keys not restored (This is a pretty big risk. Even if data is lost, we need some good way to detect when this happens and have logging so we can fix/prevent in the future. And it must be secure so it doesn't harm the users or our business.)

**How we recover:**
- Progress indicator with ETA
- Clear listing of what's syncing
- Tiered download (metadata first, content on-demand)
- Clear explanation if anything is missing

---

#### Stage 4.4: Back to Normal

**User's mindset:** "Am I protected again?"

**What they need to see/know:**
- Recovery complete
- Ready to record again (this should have minimal dependencies, e.g. only dependency here is them being signed back into their account and having the requisit amount of storage available in the cloud, though maybe we allow infiinte on device storage with limited cloud backup. Even if, for some reason, they cannot recover their lost keys/etc, they should be able to record movign forward)
- All evidence accessible
- Trusted contacts intact

**What can go wrong:**
- Setup not complete
- Missing trusted contacts
- Old device still has access
- Unclear if fully protected

**How we recover:**
- Recovery completion confirmation
- Quick review of settings
- Option to revoke old device
- Clear "protected" state

**Recovery flow:**
```
RECOVERY SCREEN 1: Welcome back
┌─────────────────────────────────────────┐
│                                         │
│         Welcome back to Witness         │
│                                         │
│  Signed in as:                          │
│  maria.santos@email.com                 │
│                                         │
│  Your evidence is safe in the cloud.    │
│  We're now downloading your recordings  │
│  to this device.                        │
│                                         │
│  ████████░░░░░░░░░░  42%               │
│  12 of 28 recordings • ~3 min left     │
│                                         │
│  You can use the app while this         │
│  downloads in the background.           │
│                                         │
│            [Continue to App]            │
└─────────────────────────────────────────┘

RECOVERY SCREEN 2: Security check
┌─────────────────────────────────────────┐
│                                         │
│         Security Check                  │
│                                         │
│  You're signed in on a new device.      │
│                                         │
│  ⚠ Your old device may still have      │
│  access to your recordings.             │
│                                         │
│  If your phone was lost or stolen,      │
│  you should revoke access from the      │
│  old device.                            │
│                                         │
│  [Revoke old device access]             │
│                                         │
│  [Keep old device access]               │
│                                         │
└─────────────────────────────────────────┘
```
(should our langauge be stronger? If your old device was lost or stolen, revoke access. Your cloud videos are saved if keys were recovered, which we will know. If they weren't, then we will also know and can advise the risks either way)
---

## 4. Information Architecture

### Navigation Model: Hub and Spoke with Recording Primacy

The app is organized around a simple mental model:
- **Home (Hub):** Ready to record, quick access to library
- **Library (Spoke):** All recordings, organized by time
- **Recording Detail (Spoke):** Single recording with actions
- **Settings (Spoke):** Account, contacts, preferences

Recording is always one tap away from any screen.

### Screen Hierarchy

```
HOME (Ready State)
├── Recording Mode
│   └── Post-Recording Confirmation
│
├── Library
│   ├── Recording Detail
│   │   ├── Share Flow
│   │   │   └── Share Confirmation
│   │   ├── Playback
│   │   └── Delete Confirmation
│   │
│   └── Filters/Search (optional, v2)
│
├── Settings
│   ├── Account
│   │   ├── Email/Password
│   │   ├── Subscription
│   │   └── Delete Account
│   │
│   ├── Trusted Contacts
│   │   ├── Add Contact
│   │   └── Manage Contact
│   │
│   ├── Privacy & Security
│   │   ├── What We Know About You
│   │   ├── Export Data
│   │   └── Encryption Explanation
│   │
│   ├── Storage
│   │   ├── Usage
│   │   └── Manage Local Storage
│   │
│   └── About
│       ├── Security Audits
│       ├── Open Source
│       └── Contact Support
│
└── Onboarding (first run only)
    ├── Value Proposition
    ├── Account Creation
    ├── Permissions
    ├── Encryption Explanation
    ├── Trusted Contact Setup
    └── Ready Confirmation
```
(what about sharing feedback with us, requesting help, sharing logs -- if needed, legal stuff like declaring what licenses we are using, etc)

### Primary Navigation

**Tab Bar (Bottom):**
```
[Record]     [Library]     [Settings]
   🔴          📁             ⚙
```

- **Record** returns to home/ready state
- **Library** shows all recordings
- **Settings** shows all settings

**Why this structure:**
- Record is always visible, always one tap
- Library is obvious and familiar pattern
- Settings is standard location
- No hamburger menus or hidden navigation

### Information Priority by Screen

**Home/Ready:**
1. Record button (dominant)
2. Status indicators (ready, storage, sync)
3. Quick access to last recording
4. Navigation to library/settings

**Recording:**
1. Recording indicator
2. Duration
3. Sync status
4. Stop button

**Library:**
1. Recordings (chronological, recent first)
2. Sync status per recording
3. Quick actions (share, view)
4. Storage usage (if we allow infinite local and limited cloud, we probably need to clarify which storage we are taling about. Side bar, are there easy ways for users to store those encrypted videos in other data stores so they only keep critical stuff in the cloud? -> possible feature, not high priority, just something to remember)

**Recording Detail:**
1. Video playback
2. Metadata (date, duration, size)
3. Sync status
4. Actions (share, delete)
5. Share history

---

## 5. Screen Inventory

### Complete Screen List

#### Onboarding Screens (First Run)
| Screen | Purpose | Priority |
|--------|---------|----------|
| Welcome/Splash | Brand introduction | MVP |
| Value Proposition | Explain core value | MVP |
| Account Creation | Email/password signup | MVP |
| Camera Permission | Request camera access | MVP |
| Microphone Permission | Request mic access | MVP |
| Location Permission | Optional location access | MVP |
| Notification Permission | Request notification access | MVP | (what is this for?)
| Encryption Explanation | Build trust | MVP | (why encryptio nbefore trusted contact setup?)
| Trusted Contact Setup | Add first contact | MVP |
| Ready Confirmation | Setup complete | MVP |

#### Core App Screens
| Screen | Purpose | Priority |
|--------|---------|----------|
| Home/Ready State | Main screen, ready to record | MVP |
| Recording Active | While recording | MVP |
| Recording Active (Offline) | Recording without connection | MVP |
| Recording Active (Slow) | Recording with poor connection | MVP | (there will probably be variations of this where what we are uploading is, at a minimum just audio, but wht we store locally is the full quality video)
| Post-Recording Confirmation | After stopping | MVP |
| Library | List of recordings | MVP | (I'm not sure if important, but for videos in the library, do we need some way to show provenance/proof that it is legit, incase someone finds a way to inject stuff that isn't "legit" to our knowledge? UX and Security eng question) (what UX does someone see videos shared w/ them vs ones they recorded? Sidebar -> how do we prevent people from using us as their secure possibly storage by just generating many many accounts. Worried about abuse. need security engineer input balanced with UX consideration)
| Library (Empty) | First time, no recordings | MVP |
| Recording Detail | Single recording view | MVP |
| Video Playback | Full screen playback | MVP |
| Delete Confirmation | Confirm deletion | MVP | (need some passcode that can't be bypassed with biometrics to delete from the cloud or locally. Maybe it's required once and cached while the app "folder" is in the foreground but must be done again to delete if the app is backgrounded or goes to another screen)

#### Share Flow Screens (we have a misalignment on shares ahead of the time vs shares after the fact. This seems focused on shares after the fact. Let's focus Alpha/Beta/MVP on shares before the fact. We will need to consider whether users get notified of every video that gets uploaded/made available vs only after some trigger so they don't get spammed but also don't forget to check if their person gets detained of "disappears")
| Screen | Purpose | Priority |
|--------|---------|----------|
| Share Initiation | Select what to share | MVP |
| Recipient Selection | Choose who receives | MVP |
| Add New Recipient | Enter email for new recipient | MVP |
| Share Options | Access settings | V1.1 |
| Share Confirmation | Review before send | MVP |
| Share Success | Confirmation of send | MVP | (what about confiramtion of acceptance vs fail due to error or timeout, for example? Why success is send vs status of share request -- sent, accepted, rejected, timeout, error)
| Share Failed | Error state | MVP |
| Share History | List of shares for a recording | V1.1 | 

#### Settings Screens
| Screen | Purpose | Priority |
|--------|---------|----------|
| Settings Home | List of settings categories | MVP |
| Account Settings | Email, password, subscription | MVP |
| Subscription/Upgrade | Payment flow | MVP | (Let's differentiate between MVP and Beta. Many of these MVP pieces are high value for Beta, but subscription is not one of them)
| Trusted Contacts | Manage contacts | MVP |
| Add Trusted Contact | Add new contact | MVP |
| Edit Trusted Contact | Modify existing | MVP |
| Privacy & Security | Data controls | MVP |
| What We Know | Transparency screen | MVP |
| Storage Settings | Usage and management | MVP |
| About | Version, links, support | MVP |

#### Recovery Screens
| Screen | Purpose | Priority |
|--------|---------|----------|
| Login | Existing user login | MVP |
| Password Reset | Request reset | MVP |
| Password Reset Confirmation | Check email | MVP | 
| Recovery Sync | Downloading evidence | MVP | (to get access to videos during recovery, they need to both get access to the account, and then to their mobile devices keystore, backedup in wahtever tool they need. Also, again, only download when they explicitly ask for it, based on user intention like clicking on a video in the media list. No need to preload.)
| Security Check | Review device access | MVP |
| Recovery Complete | Back to normal | MVP | (what about other devices w/ access/revocation?)

#### Error & Empty States (Engineering team, what are all the failure, bug, and edge cases we need to handle and consider for the UX?)
| Screen | Purpose | Priority |
|--------|---------|----------|
| No Internet (Recording) | Offline recording guidance | MVP |
| Storage Full | Can't record more | MVP |
| Upload Failed | Retry options | MVP |
| Generic Error | Unexpected error | MVP |
| Library Empty | No recordings yet | MVP |
| Trusted Contacts Empty | No contacts added | MVP |

#### Widget & Quick Actions
| Element | Purpose | Priority |
|---------|---------|----------|
| Home Screen Widget | One-tap record | V1.1 |
| Lock Screen Widget | Record from lock screen | V1.1 |
| Control Center Toggle | Quick access | V1.1 |

---
(this got me thinking, one possible MVP, or post MVP enhancement, is the app records and stores everything, but the cloud is analogous to a circular buffer, with chunking what we delete to save writes/reads/ops. Thoughts?)
## 6. Key Screen Wireframes

### 6.1 Home/Ready Screen

This is the most important screen. User opens app and sees this.

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│                                         │
│               witness                   │
│                                         │
│                                         │
│                                         │
│                                         │
│           ╭─────────────╮              │
│           │             │              │
│           │             │              │
│           │      ●      │              │
│           │    (REC)    │              │
│           │             │              │
│           │             │              │
│           ╰─────────────╯              │
│                                         │
│          Tap to start recording         │
│                                         │
│                                         │
│   ✓ Ready                  📱 6.2 GB   │
│   ☁ Connected              available   │
│                                         │
├─────────────────────────────────────────┤
│                                         │
│   [●]           [📁]           [⚙]     │
│  Record        Library       Settings   │
│                                         │
└─────────────────────────────────────────┘
```

**Key elements:**
- **Record button:** Large, centered, unmistakable (80pt diameter minimum)
- **Status line:** Ready/Connected status, storage available
- **Tab bar:** Record (current), Library, Settings
- **Brand:** Subtle, doesn't compete with function

**States:**
- Ready (green indicator)
- Uploading previous (shows progress)
- Offline (yellow indicator, "Will upload when connected")
- Storage low (warning)
- Storage full (blocked)

---

### 6.2 Recording Screen

Maximum clarity under stress. Minimal elements.

```
┌─────────────────────────────────────────┐
│ ● 9:41                    ● REC   📶 🔋│
├─────────────────────────────────────────┤
│                                         │
│                                         │
│                                         │
│    ╔═════════════════════════════════╗  │
│    ║                                 ║  │
│    ║                                 ║  │
│    ║                                 ║  │
│    ║      [CAMERA VIEWFINDER]       ║  │
│    ║                                 ║  │
│    ║                                 ║  │
│    ║                                 ║  │
│    ║                                 ║  │
│    ╚═════════════════════════════════╝  │
│                                         │
├─────────────────────────────────────────┤
│                                         │
│   ● RECORDING              2:34        │
│                                         │
│   ☁ Secured through 2:28               │
│   ████████████████░░░░  85%            │
│                                         │
│              ╭─────────╮               │
│              │    ■    │               │
│              │  STOP   │               │
│              ╰─────────╯               │
│      Hold to stop recording            │
│                                         │
└─────────────────────────────────────────┘
```

**Key elements:**
- **Recording indicator:** Red dot + "RECORDING" text, top and bottom
- **Timer:** Clear, prominent
- **Sync status:** What's secured in cloud, progress bar
- **Stop button:** Requires hold (prevent accidental stop)
- **Camera view:** As large as possible

**Visual hierarchy:**
1. Recording indicator (red, pulsing)
2. Timer
3. Sync status
4. Stop button

**What's NOT on this screen:**
- Library access
- Settings
- Sharing
- Anything that distracts

(What camera features ments might we need here, like zoom, or other faetuers that are high value when recording? What priority?)
---

### 6.3 Recording Screen - Offline State

```
┌─────────────────────────────────────────┐
│ ● 9:41                    ● REC      🔋│
├─────────────────────────────────────────┤
│                                         │
│    ╔═════════════════════════════════╗  │
│    ║                                 ║  │
│    ║      [CAMERA VIEWFINDER]       ║  │
│    ║                                 ║  │
│    ╚═════════════════════════════════╝  │
│                                         │
├─────────────────────────────────────────┤
│                                         │
│   ● RECORDING              2:34        │
│                                         │
│   📱 Saving to phone                    │
│   ┌─────────────────────────────────┐  │
│   │ No connection                    │  │
│   │ Video is being saved locally.   │  │
│   │ Will upload when back online.   │  │
│   └─────────────────────────────────┘  │
│                                         │
│              ╭─────────╮               │
│              │    ■    │               │
│              │  STOP   │               │
│              ╰─────────╯               │
│      Hold to stop recording            │
│                                         │
└─────────────────────────────────────────┘
```

**Key message:** Recording is safe. Will upload later. Don't panic.

---

### 6.4 Post-Recording Confirmation

The moment of truth. Did it work?

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│                                         │
│              ✓ SAVED                    │
│                                         │
│   ┌─────────────────────────────────┐  │
│   │                                 │  │
│   │      [VIDEO THUMBNAIL]         │  │
│   │           ▶                    │  │
│   │                                 │  │
│   └─────────────────────────────────┘  │
│                                         │
│   2:34  •  156 MB  •  Today 2:34 PM    │
│                                         │
│   ─────────────────────────────────    │
│                                         │
│   📱 Saved on this phone          ✓    │
│                                         │
│   ☁ Uploaded to cloud             ✓    │
│                                         │
│   ─────────────────────────────────    │
│                                         │
│   ╭─────────────────────────────────╮  │
│   │          Share                  │  │
│   ╰─────────────────────────────────╯  │
│                                         │
│   [View Recording]    [Record Again]   │
│                                         │
└─────────────────────────────────────────┘
```
(starting another recodring should be quick and easy from thsi UI incase it was an accident. Share shouldn't look like a necessary task, but an optionk, as this is already available to their trusted contacts if the yset it up correctly. This is a place to reinforce that behavior if its not or to reinforce the safety that it is available but they can pick others if desired. I'm not even sure ifs hare here is very high value, but it might be interestin in non emergency cases -> post-mvp this is also where we can integrate with partner organizations where they can share with attorneys, non profits, media, others, or maybe discovery legal representation)

**Upload in progress variant:**
```
│   ☁ Uploading to cloud...       67%    │
│     Will continue in background        │
```

**Key elements:**
- **Success confirmation:** Large checkmark, "SAVED"
- **Thumbnail:** Visual proof of what was captured
- **Dual backup status:** Phone AND cloud, both confirmed
- **Primary action:** Share
- **Secondary actions:** View, Record Again

---

### 6.5 Library Screen

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│                                         │
│   Library                    6.2 GB    │
│                              used      │
│                                         │
│   TODAY                                │
│   ┌────────┬────────────────────────┐  │
│   │ [thumb]│ 2:34                   │  │
│   │   ▶    │ Today 2:34 PM         │  │
│   │        │ 📱 ☁ ✓                │  │
│   └────────┴────────────────────────┘  │
│                                         │
│   YESTERDAY                            │
│   ┌────────┬────────────────────────┐  │
│   │ [thumb]│ 5:12                   │  │
│   │   ▶    │ Yesterday 11:20 AM    │  │
│   │        │ 📱 ☁ ✓                │  │
│   └────────┴────────────────────────┘  │
│   ┌────────┬────────────────────────┐  │
│   │ [thumb]│ 1:45                   │  │
│   │   ▶    │ Yesterday 9:03 AM     │  │
│   │        │ 📱 ☁ ✓                │  │
│   └────────┴────────────────────────┘  │
│                                         │
│   JANUARY 13                           │
│   ┌────────┬────────────────────────┐  │
│   │ [thumb]│ 3:22                   │  │
│   │   ▶    │ Jan 13, 4:15 PM       │  │
│   │        │ 📱 ☁ ⏳               │  │
│   └────────┴────────────────────────┘  │
│                                         │
├─────────────────────────────────────────┤
│   [●]           [📁]           [⚙]     │
│  Record        Library       Settings   │
└─────────────────────────────────────────┘
```

**Key elements:**
- **Chronological organization:** Most recent first
- **Thumbnail + metadata:** Visual preview, duration, timestamp
- **Sync status icons:** 📱 (local), ☁ (cloud), ✓ (synced), ⏳ (pending)
- **Storage usage:** Visible at top
- **Record button:** Always accessible in nav

**Status legend:**
- 📱 ☁ ✓ = Saved locally and to cloud
- 📱 ☁ ⏳ = Saved locally, uploading to cloud
- 📱 = Local only (offline)
- ☁ ✓ = Cloud only (local purged to save space)

---

### 6.6 Recording Detail Screen

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│ ← Back                                  │
│                                         │
│   ┌─────────────────────────────────┐  │
│   │                                 │  │
│   │      [VIDEO PLAYER]            │  │
│   │           ▶                    │  │
│   │       advancement bar           │  │
│   │                                 │  │
│   └─────────────────────────────────┘  │
│                                         │
│   Recording                            │
│   Today 2:34 PM • 2:34 • 156 MB       │
│                                         │
│   ─────────────────────────────────    │
│   STATUS                               │
│   📱 Saved on phone               ✓    │
│   ☁ Saved to cloud               ✓    │
│   ─────────────────────────────────    │
│                                         │
│   SHARING                              │
│   Shared with 1 person                 │
│   James Chen • Jan 15 • View-only     │
│   [See all shares]                     │
│   ─────────────────────────────────    │
│                                         │
│   ╭─────────────────────────────────╮  │
│   │            Share                │  │
│   ╰─────────────────────────────────╯  │
│                                         │
│   [Delete Recording]                   │
│                                         │
└─────────────────────────────────────────┘
```

**Key elements:**
- **Video player:** Primary visual
- **Metadata:** Timestamp, duration, size
- **Sync status:** Both local and cloud
- **Share history:** Who has access
- **Actions:** Share (primary), Delete (secondary/danger)

---

### 6.7 Settings Screen

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│                                         │
│   Settings                             │
│                                         │
│   ACCOUNT                              │
│   ┌─────────────────────────────────┐  │
│   │ maria.santos@email.com      ▶ │  │
│   │ Free plan • 2 GB limit        │  │
│   └─────────────────────────────────┘  │
│                                         │
│   ╭─────────────────────────────────╮  │
│   │     Upgrade to Standard         │  │
│   │     $3/mo • 20 GB • Unlimited  │  │
│   ╰─────────────────────────────────╯  │
│                                         │
│   TRUSTED CONTACTS                     │
│   ┌─────────────────────────────────┐  │
│   │ 2 contacts                   ▶ │  │
│   └─────────────────────────────────┘  │
│                                         │
│   PRIVACY & SECURITY                   │
│   ┌─────────────────────────────────┐  │
│   │ What Witness knows about you ▶ │  │
│   │ Encryption explanation       ▶ │  │
│   │ Export your data            ▶ │  │
│   └─────────────────────────────────┘  │
│                                         │
│   STORAGE                              │
│   ┌─────────────────────────────────┐  │
│   │ 1.3 GB of 2 GB used          ▶ │  │
│   │ ██████████░░░░░░░░  65%        │  │
│   └─────────────────────────────────┘  │
│                                         │
│   ABOUT                                │
│   ┌─────────────────────────────────┐  │
│   │ Version 1.0.0               ▶ │  │
│   │ Contact support             ▶ │  │
│   └─────────────────────────────────┘  │
│                                         │
├─────────────────────────────────────────┤
│   [●]           [📁]           [⚙]     │
│  Record        Library       Settings   │
└─────────────────────────────────────────┘
```

---

### 6.8 Trusted Contacts Screen

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│ ← Settings                             │
│                                         │
│   Trusted Contacts                     │
│                                         │
│   These people can receive your        │
│   recordings when you share them,      │
│   and will be notified if you         │
│   trigger an emergency alert.          │
│                                         │
│   ┌─────────────────────────────────┐  │
│   │ 👤 Maria Santos               ▶ │  │
│   │    maria.santos@email.com       │  │
│   │    Sister                       │  │
│   └─────────────────────────────────┘  │
│   ┌─────────────────────────────────┐  │
│   │ 👤 James Chen                 ▶ │  │
│   │    jchen@lawfirm.com            │  │
│   │    Lawyer                       │  │
│   └─────────────────────────────────┘  │
│                                         │
│   ╭─────────────────────────────────╮  │
│   │      + Add Trusted Contact      │  │
│   ╰─────────────────────────────────╯  │
│                                         │
│   ─────────────────────────────────    │
│   Free plan: 3 contacts maximum        │
│   Upgrade for unlimited contacts       │
│                                         │
└─────────────────────────────────────────┘
```

---

### 6.9 "What We Know" Transparency Screen

Critical for trust-building.

```
┌─────────────────────────────────────────┐
│ ● 9:41                           📶 🔋 │
├─────────────────────────────────────────┤
│ ← Privacy & Security                   │
│                                         │
│   What Witness Knows About You         │
│                                         │
│   We believe you deserve to know       │
│   exactly what data we have.           │
│                                         │
│   ─────────────────────────────────    │
│   WHAT WE CAN SEE                      │
│   ─────────────────────────────────    │
│                                         │
│   Email address                        │
│   maria.santos@email.com               │
│                                         │
│   Account created                      │
│   January 10, 2026                     │
│                                         │
│   Storage used                         │
│   1.3 GB across 5 recordings           │
│                                         │
│   People you've shared with            │
│   2 recipients                         │
│                                         │
│   ─────────────────────────────────    │
│   WHAT WE CANNOT SEE                   │
│   ─────────────────────────────────    │
│                                         │
│   ✗ Your video content                 │
│   ✗ What you recorded                  │
│   ✗ When you recorded                  │
│   ✗ Where you recorded                 │
│   ✗ Audio from your recordings         │
│                                         │
│   Your recordings are encrypted on     │
│   your device before upload. We        │
│   store encrypted files we cannot      │
│   decrypt.                             │
│                                         │
│   [Learn more about our encryption]    │
│                                         │
│   ─────────────────────────────────    │
│   IF SUBPOENAED                        │
│   ─────────────────────────────────    │
│                                         │
│   If a government demands your data:   │
│   • We provide: email, storage usage,  │
│     share recipients                   │
│   • We provide: encrypted video files  │
│     (which we cannot decrypt)          │
│   • We cannot provide: your actual     │
│     video content                      │
│                                         │
│   [Read our transparency report]       │
│                                         │
└─────────────────────────────────────────┘
```

---

## 7. Competitive Analysis

### 7.1 Signal (Secure Messaging)

**What they do well:**

1. **Visual security indicators**
   - Lock icon on secure conversations
   - "Signal message" label in text field when secure
   - Safety numbers for verification (QR code)

2. **Trust through transparency**
   - Open source code
   - Regular security audits
   - Clear explanation of encryption

3. **Familiar interface**
   - Looks like standard messaging apps
   - No learning curve for basic functions
   - Encryption is invisible until you look for it

**What we should learn:**
- Security should be default, not a toggle
- Make encryption invisible for normal use, verifiable for paranoid users
- Familiar patterns reduce trust barriers
- Open source builds credibility with tech-savvy users

**Adaptation for Witness:**
- Default to encrypted upload (no "secure recording" toggle)
- Show encryption proof on demand (not in face constantly)
- Recording interface should feel like normal camera
- Consider open-sourcing encryption layer

---

### 7.2 Apple Voice Memos (Simple Recording)

**What they do well:**

1. **Instant recording**
   - Big red button
   - One tap to start
   - No configuration needed

2. **Minimal UI while recording**
   - Waveform visualization
   - Timer
   - Stop button
   - Nothing else

3. **Local-first design**
   - Works offline
   - iCloud sync is background/optional
   - Never blocks recording

**What we should learn:**
- Record button should be unmistakable
- Recording UI should show only essentials
- Never let sync status block recording
- Waveform/visual feedback confirms recording is working

**Adaptation for Witness:**
- Match or exceed Voice Memos simplicity for recording
- Add sync status but keep it secondary to recording status
- Visual feedback during recording (camera view, not waveform)
- Recording continues regardless of network

---

### 7.3 Google Photos (Backup Status) (for this, we also need to make sure android fits android and iOS fits iOS, it should feel premium native, and consistent)

**What they do well:**

1. **Persistent backup indicator**
   - Blue dotted circle around profile during backup
   - "Backing Up" label with item count
   - Checkmark cloud icon on synced items

2. **Background sync**
   - Uploads continue when app is closed
   - Resumes automatically
   - Notifications when complete

3. **Clear per-item status**
   - Synced items have cloud icon
   - Pending items are distinguishable
   - Progress visible for active uploads

**What we should learn:**
- Backup progress should be visible but not intrusive
- Per-item sync status is important
- Background upload with notification is expected
- Profile/avatar area can show sync status

**Adaptation for Witness:**
- Show clear progress during and after recording
- Each recording shows sync status in library
- Background upload continues when app closed
- Notification when upload completes

---

### 7.4 ProtonMail (Security Communication)

**What they do well:**

1. **Trust through jurisdiction**
   - Swiss privacy laws prominently mentioned
   - Clear explanation of legal protections
   - Transparency reports published

2. **Familiar email UX**
   - Inbox, folders, compose - standard patterns
   - Security happens in background
   - No learning curve for basic email

3. **Layered security explanation**
   - Simple version for regular users
   - Technical details for those who want them
   - Third-party audits cited

4. **Easy onboarding**
   - Migration from Gmail is smooth
   - No extensive training required
   - Works immediately

**What we should learn:**
- Jurisdiction and legal framework matter for trust
- Familiar patterns are more important than novel security UX
- Layer explanation depth (simple default, detail available)
- Smooth migration from existing tools

**Adaptation for Witness:**
- Clear explanation of our legal situation (US company, E2E encryption)
- Recording UX should match native camera as much as possible
- Simple encryption explanation with "learn more" for detail
- Consider "import from camera roll" for existing evidence

---

### 7.5 ACLU Mobile Justice (Direct Competitor - Discontinued)

**What they did:**

1. **Core features**
   - Video recording with automatic upload to ACLU
   - "Witness" alerts to notify nearby users
   - Incident reporting
   - Know Your Rights information

2. **Problems/Lessons**
   - Discontinued in February 2025 (sustainability issue)
   - Tied to specific organization (ACLU)
   - Not E2E encrypted
   - Regional fragmentation (different apps per state)

**What we should learn:**
- Market exists (650,000 downloads before shutdown)
- Sustainability requires business model (ACLU couldn't maintain)
- E2E encryption is a differentiator they didn't have
- "Witness alert" feature was popular - notify nearby users

**Adaptation for Witness:**
- Sustainable pricing model (freemium, not donation-dependent) (Don\'t need to say this, but strategically, if we can't continue to fund, their data is still accessible, and the storage costs are not particularly high so we can give a long warning before we actually have to delete, such that users have time to access)
- E2E encryption as core differentiator
- Consider "witness nearby" alert feature (v2) (what do you mean?)
- National, not regional

---

### 7.6 Cop Watch & Legal Equalizer (Niche Competitors)

**What they do:**

1. **Cop Watch**
   - Auto-record on launch
   - Auto-upload to iCloud
   - Siri integration for hands-free start

2. **Legal Equalizer**
   - Live Zoom feature for family to watch
   - Stream to cloud
   - Emergency contacts notified
   - Lawyer finder integration

**What we should learn:**
- Auto-record on launch is valuable for emergencies
- Live viewing by family is compelling (not E2E compatible though)
- Emergency contact notification is expected
- Lawyer integration could be valuable partnership

**Adaptation for Witness:**
- Consider "record on launch" option (we should do this, maybe an "automation" or toggle, or shortcut/widget?)
- Emergency alerts to trusted contacts (yes. This is a main concern of our users. However, we need to think through how to do this reliably, prviately, resliiently, and cheaply)
- Live viewing conflicts with E2E - need to decide priority
- Lawyer network is future feature

---

### 7.7 Panic Button Apps (Emergency UX Patterns)

**Patterns from SaferWatch, Rave Panic Button, etc.:**

1. **Activation design**
   - Large, obvious button
   - Two-step activation (prevent accidents): press + hold, or double-tap
   - 5-second cancel window
   - Works from lock screen

2. **Stress-optimized UX**
   - Minimal cognitive load
   - Works one-handed
   - Clear visual confirmation
   - Audio/haptic feedback

3. **Discreet modes**
   - Screen can stay off
   - No visible/audible indicators to others
   - Subtle activation methods

**What we should learn:**
- Two-step activation prevents accidents without slowing emergencies
- Cancel window is important for false activations
- One-handed, eyes-free operation is critical
- Discreet mode may be necessary in some situations

**Adaptation for Witness:**
- Hold-to-stop (not tap) prevents accidental stop
- Consider hold-to-start option for deliberate recording
- Recording indicator could be toggleable (discreet mode)
- Haptic feedback on start/stop

---

## 8. Open Questions & Recommendations

### 8.1 Questions for Product Owner

#### Priority: High

**Q1: Footage vs. Alerting - Which is primary?**

User research suggests family alerting may be as important as footage survival. This affects core UX.

**Options:**
- A) Footage primary, alerting secondary (current assumption)
- B) Alerting primary, footage secondary
- C) Equal weight to both
- D) User chooses their priority in settings

**Recommendation:** Start with A (footage primary) but build alerting as first post-MVP feature. Validate with user testing which resonates more.

(We should start with footage, as realistically, family won't be able to do anything in the immediate moment, 99% of the time, but there should be some mechanism to alert family, but we also don't want to create notification spam if users are using our app t orecord constantly at a protest. Maybe a user config or action they ca ntake while recording, or another option hotkey/shortcut -> samea s the click to record, basically it's yoru emergency button notify contacts and start recording.)
---

**Q2: Live viewing by trusted contacts?**

Legal Equalizer offers live Zoom viewing. This is compelling but conflicts with E2E encryption.

**Options:**
- A) No live viewing (maintain E2E purity)
- B) Optional live viewing (user can choose to break E2E for specific shares)
- C) Delayed near-live (encrypted chunks available to contacts ~30 seconds behind)

**Recommendation:** A for MVP. Consider C for v2. Live viewing is a different product.
(I mean, the videos are uploading in 500ms chunks and available immediately to those with access, as watching goes by chunk. It will likely stop once the downloaded chunks finish, as the others weren't available when the watching started. Post-mvp we can add some capabilitiy here)
---

**Q3: "Witness nearby" alert feature?**

ACLU Mobile Justice had this. It notifies other app users when someone starts recording.

**Trade-offs:**
- Pro: Solidarity, more witnesses, deterrence
- Con: Privacy concern, could alert hostile parties, battery drain

**Recommendation:** Not for MVP. Revisit with activist user testing.

(post-mvp, we have an idea for broadcasting over BLE to share identity information so that videos recorded within a general place/time could be discovered in the backend and released to approved people to help with investigations, but we need to be careful to not become the mechanism that peopel use to monitor our users)
---

**Q4: Discreet recording mode?**

Some users may need to record without visible indicators (recording light, screen activity).

**Trade-offs:**
- Pro: Safety in certain situations
- Con: Ethical concerns, may violate recording laws in some jurisdictions

**Recommendation:** Not for MVP. This needs careful legal and ethical review.

---

#### Priority: Medium

**Q5: Location metadata - default on or off?**

Location can prove where evidence was captured but also exposes user location.

**Options:**
- A) Off by default, user enables
- B) On by default, user disables
- C) Ask during onboarding

**Recommendation:** A (off by default). Privacy-conscious users are our core market.

(why not on by default, we can't access anyway, but provides evidentiary value if they need it.)
---

**Q6: Video quality options?**

Higher quality = more storage cost, slower upload. Lower quality = faster, cheaper, but less useful as evidence.

**Options:**
- A) Fixed quality (1080p)
- B) User selects quality
- C) Adaptive based on network/storage

**Recommendation:** A for MVP (1080p is standard for evidence). Add adaptive in v2.

(addaptive is mostly a fallback in case of poor internet. Higher than 1080p would absoltuely be a premium offering that requires $)
---

**Q7: Recovery key vs. trusted contact recovery?**

If user forgets password, how do they recover?

**Options:**
- A) Recovery key (user responsibility)
- B) Trusted contact can approve recovery
- C) Both options available

**Recommendation:** C. Recovery key for paranoid users, trusted contact for less technical users.

Start with A. B for the future. Post-MVP.

---

### 8.2 Questions Requiring User Testing

| Question | Test Method | Success Metric |
|----------|-------------|----------------|
| Do users understand "secured" status during recording? | Usability test | >90% correct interpretation |
| Can users start recording in <3 seconds from app launch? | Timed task | Mean <3s, no user >5s |
| Do users trust our encryption explanation? | Post-test survey | >4/5 trust rating |
| Do users know their evidence is safe after recording? | Comprehension test | >90% correct |
| Is hold-to-stop intuitive or frustrating? | A/B test | No increase in abandonment |
| Do users find share flow clear? | Task completion | >95% success rate |
| Can users recover on new device without help? | Unmoderated test | >80% success rate |

---

### 8.3 Technical Constraints on UX

| UX Feature | Technical Constraint | Impact |
|------------|---------------------|--------|
| "Secured" status | Must wait for server confirmation | ~2-3 second delay after chunk upload | (don't we know once it uploads? We don' twant to scare users here or make them think it is very slow, but we also don't want to overpromise. This is critical)
| Background upload | iOS limits background execution | Upload may pause; need user expectation setting |
| Instant recording | Camera initialization takes time | May need "standby" mode for true instant | (Need to quantify and make a principled decision on pros/cons/risks of having vs not having)
| E2E encryption | Recipients must have accounts | No anonymous viewing links | (Security and architect team, we explored some options for keeping users fully anonymous. We might need to reassess where we go for MVP, how far down that road is needed)
| Recovery | Encryption keys needed | Recovery key or trusted contact escrow required | 

---

### 8.4 Recommended Design Sprints

**Sprint 1: Recording Flow (1 week)**
- Prototype: Home → Recording → Confirmation
- Test with 5-8 users
- Key question: Is sync status understandable?

**Sprint 2: Onboarding & Trust (1 week)**
- Prototype: Full onboarding flow
- Test with 5-8 users
- Key question: Do users trust the app?

**Sprint 3: Sharing Flow (1 week)**
- Prototype: Recording → Share → Confirmation
- Test with 5-8 users (senders and recipients)
- Key question: Is share flow secure enough without being cumbersome?

**Sprint 4: Recovery Flow (1 week)**
- Prototype: New device → Login → Restore
- Test with 5-8 users (simulate crisis)
- Key question: Can stressed users recover?

---

### 8.5 Visual Design Recommendations

**Color System:**
- **Red:** Recording active (immediate attention)
- **Green:** Secured/synced (safe, complete)
- **Yellow/Amber:** Warning, pending, attention needed
- **Blue:** Information, neutral action
- **High contrast:** Works in bright sunlight

**Typography:**
- High readability in stress
- Minimum 16pt for body text
- Bold for status indicators
- No thin weights

**Touch Targets:**
- Minimum 44pt x 44pt (Apple HIG)
- Record button: 80pt minimum
- Generous spacing between targets

**Iconography:**
- Simple, universal icons
- No ambiguity (test with users)
- Consistent with platform conventions

---

### 8.6 Accessibility Requirements

| Requirement | Implementation |
|-------------|----------------|
| Screen reader | Full VoiceOver/TalkBack support |
| Color blind | Don't rely on color alone; use icons + labels |
| Motor impairment | Large targets, one-handed operation |
| Cognitive | Simple language, clear hierarchy |
| Low vision | High contrast, scalable text |
| Hearing | Visual confirmation for audio events |

(Spanish is a huge portion of our user base. We must design for localization, and MVP with Spanish and English options).

---

## Appendix A: Design Principles Comparison

| Principle | Original (Brief) | Refined (This Document) |
|-----------|------------------|------------------------|
| 1 | Certainty Over Cleverness | Certainty Under Stress |
| 2 | Ready When You Need It | Ready Before You Need It |
| 3 | Your Evidence, Your Control | Your Evidence, Your Control |
| 4 | Trust Is Earned | Trust Is Earned, Not Assumed |
| 5 | Works When It Matters | Works When Nothing Else Does |

**Changes:** Strengthened language, added specificity, made them more actionable for design decisions.

---

## Appendix B: Research Sources

### Competitive Analysis
- [Signal UI/UX Review](https://createbytes.com/insights/signal-ui-ux-review-is-it-just-a-trend)
- [Signal Review 2026](https://cyberinsider.com/secure-encrypted-messaging-apps/signal/)
- [ProtonMail Review 2026](https://www.devproblems.com/protonmail-review/)
- [Google Photos Backup Redesign](https://9to5google.com/2025/08/05/google-photos-backup-redesign/)
- [ACLU Mobile Justice Wikipedia](https://en.wikipedia.org/wiki/ACLU_Mobile_Justice)
- [Apps for Police Recording](https://www.klf-law.com/blog/7-apps-for-police-recording-and-public-protection)

### UX Best Practices
- [Mobile App Onboarding Guide 2026](https://vwo.com/blog/mobile-app-onboarding-guide/)
- [Mobile Onboarding Best Practices 2026](https://www.designstudiouiux.com/blog/mobile-app-onboarding-best-practices/)
- [Mobile UX Design Trends 2025-2026](https://spdload.com/blog/mobile-app-ui-ux-design-trends/)
- [Progress Indicator Design](https://lollypop.design/blog/2025/november/progress-indicator-design/)
- [Panic Button Apps 2025](https://safetyculture.com/apps/panic-button-app/)

### Platform Guidelines
- [iOS Quick Launch Camera](https://www.igeeksblog.com/how-to-quick-launch-camera-on-iphone/)
- [Mobile Recorder Design Patterns](https://mobbin.com/explore/mobile/screens/audio-video-recorder)

---

*Document complete. Ready for product owner review and user testing.*
