# M1 Screen Specs — Agent-Readable Reference

**Source:** `docs/design/m1-screen-reference.html` (open in browser for visual reference)
**Generated:** 2026-02-10
**Regenerate when:** The HTML source changes

> Recording state system (Section 1) is **safety-critical** — implement exactly as shown.
> Other sections are structural guidance; agents may adapt details while preserving information hierarchy and behavior.

---

## Design Tokens

### Colors
| Token | Hex | Meaning |
|-------|-----|---------|
| `--bg` | `#0C0A09` | App background |
| `--surface` | `#1C1917` | Card/elevated surface |
| `--elevated` | `#292524` | Higher elevation |
| `--border` | `#44403C` | Primary border |
| `--border-subtle` | `#292524` | Subtle divider |
| `--text-1` | `#FAFAF9` | Primary text (near-white) |
| `--text-2` | `#A8A29E` | Secondary text |
| `--text-3` | `#78716C` | Tertiary/disabled text |
| `--rec` | `#EF4444` | **RECORDING / destructive.** Only appears during active capture or destructive actions |
| `--rec-dark` | `#DC2626` | Darker recording variant |
| `--rec-glow` | `rgba(239,68,68,0.35)` | Recording glow effect |
| `--secured` | `#10B981` | Evidence secured (off-device) |
| `--secured-dim` | `rgba(16,185,129,0.15)` | Secured background tint |
| `--warning` | `#F59E0B` | In-transit / uploading / caution |
| `--warning-dim` | `rgba(245,158,11,0.15)` | Warning background tint |

### Typography
| Token | Font | Usage |
|-------|------|-------|
| `--font-display` | Literata (serif) | Display headings. Documentary tone |
| `--font-body` | DM Sans (sans-serif) | Body/UI text. Clean and readable |
| `--font-mono` | JetBrains Mono | Technical text, codes, timestamps, timers |

### Design Rules
1. Color is never decorative — if it has color, it has meaning
2. No accent color — only status: red (recording/destructive), amber (in transit), green (secured)
3. Color temperature = evidence state: red → amber → green
4. Under stress, visual beats text — don't explain, show
5. No confirmation dialogs during recording
6. Dark theme only, no light mode
7. Monospace for anything user must type or verify
8. User-facing text says "videos" (not "recordings") — "recording" only describes active capture

---

## Section 1: Recording State System [SAFETY-CRITICAL]

**Journeys:** J1
**Priority:** Safety-critical — implement exactly as shown

Four states, each distinguishable in peripheral vision. Color temperature is primary signal: neutral → red → amber → green. Motion is secondary. Text is tertiary.

### State 1: Idle
- **Top bar:** None (clean viewfinder)
- **Record button:** White ring + red filled circle (standard record affordance). 96dp. Centered above bottom nav
- **Bottom nav:** Visible (Videos, Record, Settings). Frosted glass background
- **Phone border:** Default (neutral)
- **App title:** "Witness" in display font, 50% opacity. Hidden when any state bar showing

### State 2: Recording
- **Top bar:** Full-width solid red (`#EF4444`). Pulsing white dot + "REC" + monospace timer
- **Record button:** Red ring with pulsing glow + white stop square. Hold 1 second to stop (prevents accidental interruption). During hold: white ring fills clockwise. Haptic: light tap → accelerating ticks → strong thud on completion. Early release: ring resets, recording continues
- **Bottom nav:** Hidden (maximum viewfinder)
- **Phone border:** Red
- **Flag button:** Bottom-left, 44dp circle, frosted glass. Marks recording for contact notification (D23)
- **Camera toggle:** Bottom-right, 44dp circle, frosted glass. Front/back switch

### State 3: Uploading
- **Top bar:** Amber upload bar with determinate progress track. Progress = chunks_confirmed / chunks_total. No chunk counter text — bar filling IS the signal
- **"Not recording" badge:** Below upload bar, pill shape. Redundant safety signal (primary signal: absence of red)
- **Record button:** Returns to Idle/Ready immediately. User can start new recording at any time
- **Bottom nav:** Visible again
- **Phone border:** Neutral (not amber)

### State 4: Secured
- **Top bar:** Green bar with shield icon + "Video secured". One-shot pulse animation
- **Record button:** Idle/Ready
- **Bottom nav:** Visible
- After ~5 seconds: green bar fades, returns to clean idle

### State Transitions
- **Idle → Recording:** User taps record button. Immediate. Red bar appears. No confirmation dialog
- **Recording → Uploading:** User holds stop button 1sec OR app backgrounds (auto-finalize). Red bar → amber upload bar + "Not recording" badge. Record button returns to Ready. On foreground return after background auto-stop, show Uploading state — no special screen
- **Uploading → Secured:** Last chunk confirmed by server. Amber → green. One-shot pulse
- **Secured → Idle:** After ~5 seconds, green bar fades

### SAFETY-CRITICAL NOTE
The 2→3 transition (Recording → Uploading) is the most dangerous moment. User MUST know they stopped recording. Red disappears completely. "Not recording" badge is redundant safety net.

### Record Button (exactly 2 visual states)
- **Ready:** White ring + red filled circle. Always tappable
- **Recording:** Red ring (pulsing glow) + white stop square. Hold to stop

The button returns to Ready **immediately** on stop — even while uploading. Upload/secured status shown in TOP BAR ONLY, never on the button.

### "Seconds not yet safe" solution
The amber upload bar with determinate progress track. Progress is real: bar width = chunks_confirmed/chunks_total. No timestamp text. The progress bar filling IS the answer. During live recording: total keeps growing, progress may appear slow. After stop: total fixed, bar marches to 100%.

---

## Section 2: Record Screen — Element Breakdown

**Journeys:** J1

The record screen IS the home screen. Camera viewfinder fills entire background. All UI floats on top with translucent/glass backgrounds. Minimal chrome when idle; maximum information when recording.

### Idle State Elements
1. **Record button:** 96dp (130px display). Centered horizontally, above bottom nav. White ring + red filled circle — standard record button, instantly recognizable under stress
2. **Bottom nav:** 3 tabs — Videos, Record (active), Settings. Frosted glass background. Hides during recording
3. **Viewfinder:** Full-bleed camera preview. Active, not placeholder

### Recording State Elements
1. **Red bar:** Full-width, solid red (#EF4444). Pulsing white dot + "REC" + monospace timer. Primary recording signal
2. **Phone border:** Turns red. Secondary peripheral-vision signal
3. **Stop button:** Record button becomes red circle with white stop-square. Pulsing glow ring. Hold 1 second to stop. During hold: white ring fills clockwise over 1 second. Haptic: light tap on start → accelerating ticks → strong thud on completion. Early release: ring resets, recording continues
4. **Flag button:** Bottom-left, 44dp. Marks recording for contact notification (D23). Push sent with location on next chunk upload
5. **Camera toggle:** Bottom-right, 44dp. Switches front/back. Causes brief segment finalization
6. **Bottom nav:** Hidden during recording. Maximum viewfinder area

---

## Section 3: Videos Screen

**Journeys:** J2, J3, J8

List of all videos, sorted most recent. Each item shows thumbnail, timestamp, duration, upload status. Status dots use same color system as recording states.

### Elements
1. **Title:** "Videos" in Literata display font
2. **Recording items:** Thumbnail (async-generated), date/time, duration, file size. Tap opens playback (J2). Users see file size, not chunk count
3. **Status dots:** Green = secured. Amber pulsing = uploading. Gray = local only (no network). Same color vocabulary
4. **"Local only" state:** Dimmed appearance. Warning — evidence isn't safe yet
5. **Swipe actions (not mocked):** Swipe left reveals "Export" action (UISwipeActionsConfiguration / ItemTouchHelper). Long press → Delete (confirmation dialog). Both non-discoverable — Export button in detail is primary path

### Implementation Notes
- **Shared videos from contacts (J5):** Separate "Shared with me" tab. Visually distinct. Labeled by contact name
- **Upload failure:** Gray dot + warning triangle. "Upload failed — tap to retry" in detail. Library banner: "[N] video needs attention"

---

## Section 4: Recovery Code Display

**Journeys:** J0, J6
**Priority:** Safety-critical — irreversible action

Shown during onboarding. 256-bit recovery code in Crockford Base32: 52 chars + 1 check digit = 13 groups of 4.

### Elements
1. **Grid layout:** 4 columns, 13 groups of 4 chars. Check digit (53rd) NOT shown — included in clipboard copy only. App validates on entry
2. **Copy button:** Inside code card, below grid. Subtle divider. Copies full code with dashes and check digit (A3K7-WN8P-R2FX-...-V5DH-3)
3. **"I've saved it securely":** Platform-standard alert with scrim. Trust-based — makes irreversibility explicit
4. **Confirmation alert:** Platform-native dialog. "This code won't be shown again." Red "I'm sure", safe "Go back"

### SAFETY-CRITICAL NOTE
No "skip" option. No "remind me later." Guided storage language ("somewhere secure") — not "write it down" (paper can be seized). Offers: password manager, locked note, secure file storage.

**Data loss warning:** Recovery restores only uploaded videos. If device lost before upload completes, that recording is permanently gone.

### Implementation Notes
- **Crockford Base32 excludes:** I, L, O, U. Error-tolerant: o→0, l→1, i→1
- **M1 scope:** One-time display during onboarding. No re-display, verify, or regenerate

---

## Section 5: PIN Entry

**Journeys:** J0 (setup), all PIN-gated areas
**Priority:** Safety-critical — Fifth Amendment protection

4-6 digit numeric, no biometric alternative. Server-verified. Four doors: video library, trusted contacts, sign out, change PIN.

### Screen Variants
1. **Create PIN (Onboarding):** Title "Create a PIN", subtitle "4-6 digits · No biometric — by design". Empty dots. Back/Done nav
2. **Confirm PIN (Onboarding):** Title "Confirm your PIN", subtitle "Enter it again to make sure". Filled dots. Done button active
3. **PIN Entry (Area Gate):** Title "Enter PIN to view videos" (context-specific). Cancel button. Auto-submit at stored PIN length
4. **PIN Error:** Dots turn red. Shake animation (200ms, 3 cycles, 4px horizontal). Error slot: "Wrong PIN — N attempts remaining"
5. **Lockout (attempts 6-9):** Keypad replaced with countdown timer + lock icon + warning. "Try again in X minutes"
6. **Hard Lockout (attempt 10):** "Account Locked" in red. Lock icon with X. No cancel. Single action: "Recover with recovery code". Note: "Recording and uploading are not affected"
7. **Change PIN (Settings):** "Enter current PIN" → "Create new PIN" → "Confirm new PIN"

### Implementation Notes
- **Use platform-native PIN keypad.** No custom keypad — leverage muscle memory from device lock screen
- **PIN verification:** Auto-submit when stored PIN length reached. No confirm button
- **PIN setup:** Show 4 dots initially. If user keeps typing after 4th, add dots 5 and 6. Platform-native confirm: iOS nav bar "Done", Android "Confirm" below keypad
- **Layout consistency:** Fixed-height title area (52px), dots at fixed position, fixed-height error slot (20px, always present), keypad at fixed position. Nothing moves between states
- **Lockout escalation (D20):** 5 free → 1min → 5min → 15min → 30min → 1hr. Hard lock at 10 (recovery code + new PIN)
- **Area-gate model:** Context-specific title. Once inside an area, all actions flow without re-entering PIN. Session ends on navigate away

---

## Section 6: Auth Screens

**Journeys:** J0

### Login
- Eye mark icon (48px, 70% opacity) + "Witness" in display font
- Email input, Password input, "Sign in" primary button
- "No account? Sign up" link below

### Signup
- Eye mark + "Create Account"
- Email, Password, Confirm password, "Create account" button
- "Have an account? Sign in"

### Sign Out Confirmation
- Platform-native alert over dimmed Settings
- "Sign out?" title
- Body: "Any videos that haven't finished uploading will be lost. Make sure all uploads are complete before signing out."
- Cancel / "Sign out" (red)
- Requires PIN first (D20 area gate)

### Flow Notes
- **Post-signup:** Create account → key generation (~1-2s) → recovery code → PIN setup → permissions → idle record screen
- **Post-login:** Sign in → vault initialized → idle record screen
- **Sign out:** PIN → warning if unfinished uploads → clear vault, wipe local keys. Cache bundle preserved

---

## Section 7: Quick-Start Widget + Flag Button

**Journeys:** J1, D23

### Home Screen Widget
- 180×180dp rounded rect, surface background
- Eye icon in red (48px) + "Quick Record" label
- One tap → recording starts + contacts notified

### Flag Button (During Recording)
- **Before tap:** Frosted glass circle, outline flag icon. Subtle
- **After tap:** Red-tinted background, filled red flag. Confirms contacts will be notified. Not reversible mid-recording
- **No confirmation dialog.** In a police encounter, no time for "Are you sure?" Visual change IS the confirmation

### Implementation Notes
- **What "flagged" means (D23):** Push notification to contacts with location on first chunk upload. M1: intent marked in metadata. Push delivery wired in M2
- **Widget auto-flags:** Recording via widget renders flag button pre-filled red from start

---

## Section 8: Sharing Flow

**Journeys:** J4, J5, J7

### Settings Root Screen
- Account group: Email + Sign out (chevron)
- Security group: Trusted Contacts (count badge + chevron), Change PIN (chevron)
- Storage group: Cloud usage bar (e.g., "1.2 GB / 10 GB")
- About group: Version, Legal (external link)

### Trusted Contacts List (J4)
- Title + "+" add button (top right, 32dp rounded square)
- Explainer text: "These people automatically receive access to every video you make"
- Contact rows: Avatar initial (40dp circle) + Name + Status ("Connected" green / "Invite pending" amber) + chevron
- Footer: "All your videos are automatically shared with connected contacts"

### Add Contact (Invite Generation)
- Back nav + "Add Trusted Contact" title
- Contact name field (free text label like "Mom")
- "Share invite link" primary button → OS share sheet
- "What happens" explainer card
- Privacy warning (amber): "Send this link privately. Anyone with this link can connect"
- Link format: `witness.app/invite/<locator>#<claim_bundle>`

### Claim Invite (Contact Side — J5)
- Shield icon + "[Name] trusts you" — anti-phishing (contact verifies name matches sender)
- Explainer: "When they record, you'll be able to view the videos"
- "Accept and connect" primary button
- No rejection button — close screen to decline. 72h expiry

### Contact Detail + Revoke (J7)
- Avatar (64dp) + Name + Status + "Added [date]"
- Info: "[Name] automatically receives access... has access to N videos"
- Danger zone: "Stop sharing with [Name]" — plain language. Explicitly states already-downloaded stay. "Stop sharing" red button

### Contact-Side Library (J5)
- "Shared With Me" tab in Videos
- Grouped by sharer: "From the team · 2 new"
- Status per video: "Available" / "Downloading" / "Downloaded"
- E2E note: "Videos are end-to-end encrypted. Only you can view them"

### Implementation Notes
- **Navigation:** Contacts within Settings tab (not separate tab). 3 tabs max
- **PIN gate (D20):** PIN required to enter contacts screen. All ops flow inside. Session ends on navigate away
- **Invite expiry:** 72 hours. Show expiry on pending contacts. Allow re-generating
- **Contact limit:** 3 (provisional, server-side config)
- **Data loading:** Async on launch, cached. Empty state until first fetch. Invalidated on mutations

### SAFETY-CRITICAL NOTE
Contact-side experience is critical for cross-platform validation test. If family member on iPhone can't figure out viewing without help, M1 fails.

---

## Section 10: Video Detail & Playback

**Journeys:** J2, J5

Download+decrypt model — no streaming. Cloud-only videos require download before playback.

### Video Detail (J2)
1. **Entry:** Tap from library → detail screen. Metadata, status, GPS, actions
2. **GPS (tappable):** Raw lat/long in mono font. Tap opens platform maps (Google Maps / Apple Maps). No reverse geocoding for M1
3. **Status badge:** Green dot + "Secured"
4. **Actions:** Play (primary), Export (secondary), Delete (red text link → confirmation)

### Own Video Playback (J2)
1. **Full-screen.** Video fills screen. Tap to show/hide controls
2. **Provenance badge:** "Verified · Your device" with shield icon (green)
3. **GPS:** Raw lat/long in overlay
4. **Action row:** Export, Delete. No Save (share sheet from Export includes save)

### Shared Video (Contact — J5)
1. **"Shared by [name]":** Avatar initial + name
2. **Verified badge:** Confirms signed by sharer's device
3. **Single action:** Save to device (camera roll). No delete, no export
4. **Download+decrypt model:** Video downloaded and decrypted locally before display

### Download State (Cloud-Only)
- Progress bar + percentage inline (same pattern as export). Auto-transition to playback. Retry on failure. No partial playback

### Implementation Notes
- **Scrubber:** Standard platform video scrubber
- **Rotation:** Respect video orientation. Support landscape

---

## Section 11: Recovery on New Device (J6)

### Step 1: Login
- Standard login screen on new device

### Step 2: Enter Recovery Code
- Title: "Enter Recovery Code"
- Input grid: 4 columns, 13 groups. Active cell highlighted. "Paste from clipboard" link
- "Restore" button (disabled until complete)
- "This code never leaves your device"

### Step 3: Restoring
- Spinner + "Restoring your vault"
- Checklist: Recovery code verified ✓, New signing key generated ✓, Downloading library metadata (spinner), Restoring contact keys (pending)

### Step 4: Complete
- Shield + checkmark icon (green)
- "Account recovered" + summary (videos restored, contacts restored)
- "Continue" button + "Your PIN still works"

### Implementation Notes
- **Recovery entry:** Accept typed input (4-char groups) or full paste. Crockford Base32 error-tolerant. Validate check digit client-side first
- **New device keys:** Old Ed25519 invalidated. New key in hardware Keystore/Secure Enclave. New X25519 in Rust
- **PIN transfers:** PIN hash persists server-side. Old PIN works immediately. No forced reset

---

## Section 12: Permissions & Onboarding (J0)

### Sequence
Welcome → Signup → Key Generation → Recovery Code → PIN → Permissions → Record

### Welcome Screen
- Eye icon + "Your videos, protected"
- Three feature bullets with icons: Encrypted, Backed up, Shared with trusted people
- "Set up your account" button

### Key Generation
- Spinner + "Setting up encryption" / "Generating your keys..."
- Show minimum 1 second. Auto-transitions to recovery code

### Permissions Request
- "Almost ready" + "Witness needs access to record and tag your videos"
- Camera (required, red icon), Microphone (required, red icon), Location (optional, neutral icon)
- "Grant permissions" button
- Location privacy note: "Your video location is encrypted"

### Implementation Notes
- **Camera + mic:** Block until granted. Show which is missing + Settings link if denied
- **Location:** Optional but recommended. Single GPS fix at session start (not continuous)

---

## Section 13: Export Video (J3)

### Exporting Screen
- "Preparing export" + "Decrypting and assembling video..."
- Progress bar + size/percentage (same pattern as upload and download)

### Export Ready
- Checkmark icon (green) + "Export ready" + "Standard MP4 — plays anywhere"
- "Share" primary button (→ platform share sheet) + "Done" text link

### Implementation Notes
- Plain MP4 only. No sidecar for M1
- "Share" → platform share sheet (UIActivityViewController / Intent.ACTION_SEND)
- Decrypted video is temporary — deleted after share/save completes

---

## Section 14: Delete Evidence (J8)

Deletion is permanent and irrecoverable. No separate PIN — user is already inside PIN-gated library.

### Confirmation Dialog
- Platform-native (UIAlertController / MaterialAlertDialog)
- Title: "Delete this video?"
- Body: "[date] — [duration]. This will permanently delete from cloud and all devices. Trusted contacts keep already-downloaded copies."
- Cancel / "Delete permanently" (red)

### Post-Delete
- Return to library with toast: "Video deleted permanently"

### Implementation Notes
- Long press in library or tap Delete in playback → confirmation → server deletes → toast
- "Contacts keep copies" explicitly stated in dialog

---

## Section 15: Edge States

States within existing screens, not separate screens.

### Empty Library
- Eye icon (dimmed) + "No videos yet" + "Your recordings will appear here"

### Storage Warning (80%)
- Amber banner on record screen: "Storage almost full — 9.2 GB / 10 GB used. Delete videos to free space"
- Does NOT block recording. Tap navigates to Videos for cleanup

### Storage Full (100%)
- Banner: "Storage full — delete old videos to free space"
- Uploads queued locally. Recording always works. **No auto-eviction** — user must choose what to delete

### No Contacts
- Empty state with people icon + "No trusted contacts yet" + "Add a contact" button

### Revocation Success (J7)
- Toast on contacts list: "Sarah removed. New videos won't be shared"
- Contact disappears from list (no "Revoked" badge — clean removal)
- Contact side: "Access ended by [Name]" — factual, not punitive. Already-downloaded playable

### Camera/Mic Denied (Blocking)
- Overlay card on dimmed viewfinder: "Camera access required" + "Open Settings" button
- Cannot record until granted

### Location Denied (Non-Blocking)
- Subtle banner: "Location unavailable — video won't include GPS"
- Recording proceeds normally. Video detail hides GPS row

### No Network (PIN-Gated Actions)
- Alert when user taps PIN-gated area: "No connection. Your PIN is verified by the server... Recording and uploading work offline."

### Upload Failure
- Gray dot + warning triangle. Detail: "Upload failed — tap to retry". Library banner: "[N] video needs attention"

### Invite Expired
- "Expired" amber badge on pending contact. "Resend invite" in detail

### Contact Limit Reached
- "+" button disabled (0.4 opacity). "Maximum 3 contacts. Remove a contact to add another"

### Sign-in Errors
- Inline red text: "Incorrect password" (shake), "Account not found", "No connection" (alert)

### Recovery Code Error
- Inline: "Invalid recovery code." Red text, grid border red. No lockout (256-bit entropy)

### PIN Hard Lockout
- "Account Locked" screen. Recovery code required. Recording/uploading unaffected

---

## Section-to-Journey Map

| Section | Journeys | Screens |
|---------|----------|---------|
| 1 | J1 | 4 recording states (idle, recording, uploading, secured) |
| 2 | J1 | Record screen element breakdown (idle + recording detail) |
| 3 | J2, J3, J8 | Videos list screen |
| 4 | J0, J6 | Recovery code display + confirmation |
| 5 | J0 + all | PIN create, confirm, entry, error, lockout, hard lockout, change |
| 6 | J0 | Login, signup, sign-out confirmation |
| 7 | J1, D23 | Quick-start widget, flag button |
| 8 | J4, J5, J7 | Settings, contacts, add contact, claim invite, contact detail, revoke, shared library |
| 10 | J2, J5 | Video detail, own playback, download state, shared playback |
| 11 | J6 | Recovery code entry (4 steps) |
| 12 | J0 | Welcome, key generation, permissions |
| 13 | J3 | Export progress + share |
| 14 | J8 | Delete confirmation + success |
| 15 | all | Edge states (empty, errors, warnings, denials) |
| 16 | all | Design system summary (colors, typography, rules) |

---

## Screenshots

Phone frame screenshots in `docs/design/screenshots/`. Use the Read tool to view any screenshot visually.

**To regenerate:** `node docs/design/screenshot-phones.mjs` (requires Playwright via witness-validation)

| File | Section | Screen |
|------|---------|--------|
| `s01-idle.png` | 1 | Idle state |
| `s01-recording.png` | 1 | **Recording state** |
| `s01-uploading.png` | 1 | Uploading state |
| `s01-secured.png` | 1 | Secured state |
| `s02-idle-state.png` | 2 | Record screen element breakdown (idle) |
| `s02-recording-state.png` | 2 | Record screen element breakdown (recording) |
| `s03-videos-list.png` | 3 | Videos list |
| `s04-recovery-code-display.png` | 4 | Recovery code display |
| `s04-confirmation-alert.png` | 4 | Recovery code confirmation |
| `s05-create-pin-onboarding.png` | 5 | PIN create |
| `s05-confirm-pin-onboarding.png` | 5 | PIN confirm |
| `s05-pin-entry-area-gate.png` | 5 | **PIN entry (area gate)** |
| `s05-pin-error-wrong-attempt.png` | 5 | PIN error |
| `s05-pin-lockout.png` | 5 | PIN lockout (temporary) |
| `s05-hard-lockout-10-fails.png` | 5 | **Hard lockout** |
| `s05-change-pin-settings.png` | 5 | Change PIN |
| `s06-login.png` | 6 | Login |
| `s06-signup.png` | 6 | Signup |
| `s06-sign-out-confirmation.png` | 6 | Sign-out confirmation |
| `s08-settings-root.png` | 8 | Settings |
| `s08-trusted-contacts-j4.png` | 8 | Trusted contacts list |
| `s08-add-contact-invite-link.png` | 8 | Add contact (invite link) |
| `s08-claim-invite-contact-side-j5.png` | 8 | Claim invite (contact side) |
| `s08-contact-detail-revoke-j7.png` | 8 | Contact detail + revoke |
| `s08-shared-videos-contact-side-j5.png` | 8 | Shared videos (contact side) |
| `s10-video-detail-j2.png` | 10 | Video detail |
| `s10-own-video-j2.png` | 10 | Own video playback |
| `s10-download-required-cloud-only.png` | 10 | Download required state |
| `s10-shared-video-contact-j5.png` | 10 | Shared video playback |
| `s11-step-1-login.png` | 11 | Recovery step 1: login |
| `s11-step-2-enter-recovery-code.png` | 11 | Recovery step 2: enter code |
| `s11-step-3-restoring.png` | 11 | Recovery step 3: restoring |
| `s11-step-4-complete.png` | 11 | Recovery step 4: complete |
| `s12-welcome-first-screen-after-signup.png` | 12 | Welcome screen |
| `s12-key-generation-after-signup.png` | 12 | Key generation |
| `s12-permissions-request.png` | 12 | Permissions request |
| `s13-exporting.png` | 13 | Export progress |
| `s13-export-ready-share.png` | 13 | Export ready + share |
| `s14-confirmation-dialog.png` | 14 | Delete confirmation |
| `s14-no-separate-pin-d20.png` | 14 | No separate PIN note |
| `s14-deleted.png` | 14 | Delete success |
| `s15-empty-library.png` | 15 | Empty library |
| `s15-storage-warning-record-screen.png` | 15 | Storage warning |
| `s15-no-contacts.png` | 15 | No contacts |
| `s15-revocation-success-j7.png` | 15 | Revocation success |
| `s15-camera-mic-denied.png` | 15 | Camera/mic denied |
| `s15-location-denied-recording.png` | 15 | Location denied |
| `s15-no-network-action-blocked.png` | 15 | No network |

**Not screenshotted** (no phone frames — text specs above are sufficient):
- Section 7 (widget + flag button): Uses widget mockup, not phone frame. See specs above.
- Section 16 (design system): Reference table only. See Design Tokens table above.
