# Stress UX Principles

**Purpose:** Design principles for interfaces used under duress. All user-facing code must follow these principles.

---

## Context

Witness is used during police encounters, ICE stops, and other high-stress situations where:
- User may be physically restrained or threatened
- User cannot look at screen continuously
- User may have only one hand available
- User's fine motor control may be impaired by stress
- User needs certainty that evidence is being preserved
- Every second of delay could mean lost evidence

---

## Core Principles

### 1. One-Tap Critical Actions

**Rule:** Any safety-critical action must complete in one tap.

| Action | Maximum Taps | Notes |
|--------|--------------|-------|
| Start recording | 1 | From any screen state |
| Stop recording | 1 | Cannot accidentally stop |
| Trigger emergency alert | 1 | Pre-configured contacts |
| Check sync status | 0 | Always visible |

**Anti-patterns:**
- Confirmation dialogs before recording starts
- Multi-step wizards for critical functions
- "Are you sure?" prompts during emergencies

### 2. Glanceable Status

**Rule:** Critical status must be readable in <1 second at arm's length.

**Required indicators:**
| Status | Visual Treatment |
|--------|------------------|
| Recording active | Large pulsing red indicator, minimum 48dp |
| Syncing to cloud | Animated upload indicator |
| Fully synced | Green checkmark, timestamp |
| Offline/error | Orange warning, clear text |

**Requirements:**
- High contrast (WCAG AAA for critical indicators)
- No reliance on color alone (icons + color)
- Readable in bright sunlight
- Status visible without scrolling

### 3. No Decisions Under Stress

**Rule:** All configuration happens BEFORE the stressful moment.

**Pre-configure (during setup):**
- Trusted contacts
- Auto-upload settings
- Emergency alert message
- Video quality preferences

**Never ask during recording:**
- "Where do you want to save this?"
- "Who should receive this?"
- "What quality setting?"

### 4. Fail-Safe Defaults

**Rule:** When in doubt, preserve evidence.

| Scenario | Fail-Safe Behavior |
|----------|-------------------|
| Network lost during recording | Continue recording locally, queue upload |
| Storage nearly full | Warn but keep recording, compress if needed |
| App backgrounded | Continue recording in foreground service |
| Phone locked | Continue recording |
| Battery critical | Warn but keep recording until dead |

**Anti-patterns:**
- Stopping recording on error
- Deleting local copy after upload "succeeds"
- Requiring user action to resume after interruption

### 5. Trust Indicators

**Rule:** User must be able to verify their evidence is safe.

**Required feedback:**
- Chunk-by-chunk upload confirmation
- Clear distinction: "uploaded" vs "uploading" vs "queued"
- Timestamp of last successful sync
- Total evidence secured (time/size)

**Anti-patterns:**
- Vague "syncing..." without progress
- Optimistic UI that shows success before confirmation
- Hiding sync failures to avoid "alarming" user

---

## Touch Target Requirements

All interactive elements must meet these minimums:

| Element Type | Minimum Size | Spacing |
|--------------|--------------|---------|
| Primary actions (record, stop) | 72x72dp | 16dp |
| Secondary actions | 48x48dp | 8dp |
| Text buttons | 48dp height | 8dp |

---

## Accessibility Requirements

- **One-handed operation:** All critical functions reachable with thumb in bottom 2/3 of screen
- **Screen reader:** All status indicators have contentDescription
- **Motor impairment:** No gestures required for critical functions (taps only)
- **Vision:** Minimum 4.5:1 contrast ratio, 7:1 for critical status

---

## Testing Scenarios

Test all UX under simulated stress conditions:

| Scenario | Test Method |
|----------|-------------|
| One-handed operation | Dominant hand only, phone at awkward angle |
| Cannot look at screen | Audio feedback, peripheral vision only |
| Interrupted attention | Start task, look away 10s, resume |
| Shaking hands | Simulate tremor, verify tap targets work |
| Bright sunlight | Maximum brightness, verify readability |

---

## Implementation Checklist

Before shipping any user-facing feature:

- [ ] Critical actions require only 1 tap
- [ ] Status visible without interaction
- [ ] No confirmation dialogs on critical paths
- [ ] All settings pre-configurable
- [ ] Fail-safe behavior on all error paths
- [ ] Touch targets meet minimum sizes
- [ ] Tested with one-handed operation
- [ ] Tested with simulated attention interruption
