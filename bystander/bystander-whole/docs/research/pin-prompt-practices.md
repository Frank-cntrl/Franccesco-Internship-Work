# Research: PIN/Biometric Prompt Standard Practices

**Date:** 2026-02-03
**Purpose:** Document industry patterns for PIN/biometric re-authentication in security-focused mobile apps and provide recommendations for Witness.

---

## Executive Summary

Industry practice varies significantly based on app sensitivity and threat model. Password managers and banking apps use the most aggressive re-authentication; messaging apps balance convenience with security. For Witness (E2E encrypted evidence app), the recommendation is a **time-based session model with action-based step-up authentication** rather than blanket re-auth on every foreground transition.

---

## Banking Apps (High Security)

### Patterns Observed

- **Session timeout:** Typically 5-15 minutes of inactivity triggers lock
- **Background handling:** Lock immediately or after very short timeout (1-5 min)
- **Re-authentication on foreground:** Yes, after timeout threshold exceeded
- **Step-up for sensitive actions:** Always required for:
  - Money transfers (especially above thresholds)
  - Adding new payees
  - Changing personal details
  - Viewing full account numbers
  - Changing security settings

### Key Insight

Banking apps implement **context-aware step-up authentication**. Low-risk actions (check balance, view recent transactions) require standard auth. High-risk actions (transfer funds, change settings) require fresh biometric verification even within an active session.

**Source:** [Entersekt Mobile Authentication Best Practices](https://www.entersekt.com/resources/blog/tpost/az0ourhhg1-mobile-authentication-four-best-practice), [Android Developer Security Guidelines](https://developer.android.com/security/fraud-prevention/authentication)

---

## Password Managers

### Bitwarden

- **Timeout options:** Immediately, 1 min, 5 min, 15 min, 30 min, 1 hour, 4 hours, custom, never
- **Timeout triggers:**
  - On system lock (device locked or screensaver)
  - On browser/app restart
  - Time-based inactivity
- **Timeout actions:** Lock (data stays on device) or Log out (data removed)
- **Enterprise controls:** Organizations can enforce maximum timeout policies
- **Default behavior:** Configurable by user

**Security note from Bitwarden:** "The Never timeout option stores your encryption key unencrypted on your device, which may hinder security."

**Source:** [Bitwarden Vault Timeout](https://bitwarden.com/help/vault-timeout/)

### 1Password

- **Presets:**
  - **Convenient:** Locks/unlocks with device lock/unlock
  - **Balanced:** Stays unlocked 8 hours (desktop) / 10 minutes (mobile)
  - **Strict:** Locks when not in use, requires unlock each time
- **Specific settings:**
  - Auto-lock on exit (configurable timing)
  - Lock when device locks
  - Unlock with device (auto-unlock for up to 10 min after device unlock)
  - Require account password (periodic full password entry)
- **Mobile-specific:** Shorter timeouts than desktop (10 min vs 8 hours)

**Source:** [1Password Unlock Settings](https://support.1password.com/unlock-auto-lock/)

### Key Insight

Password managers provide **user-configurable security levels** and distinguish between "lock" (data encrypted but cached) and "logout" (data removed). They also require periodic full password entry even when biometrics are enabled.

---

## Messaging/Privacy Apps

### Signal

- **Screen Lock:** Optional feature using device PIN/passphrase/biometrics
- **Timeout options:** Immediately, 1 min, 5 min, 15 min, 30 min, 1 hour
- **Default:** 15 minutes when enabled
- **Manual lock:** Available via notification tray (Android)
- **Notification privacy:** Option to hide message content when locked

**Source:** [Signal Screen Lock Support](https://support.signal.org/hc/en-us/articles/360007059572-Screen-Lock)

### WhatsApp

- **Fingerprint/Face lock:** Optional feature
- **Timeout options:** Immediately, 1 minute, 30 minutes, 1 hour (iOS only)
- **Default:** Immediately
- **Notification handling:** Option to show/hide content in notifications

**Source:** [WhatsApp Fingerprint Lock](https://blog.whatsapp.com/introducing-fingerprint-lock-for-android), [Pocket-lint Guide](https://www.pocket-lint.com/apps/news/whatsapp/149964-how-to-turn-on-whatsapp-fingerprint-lock-on-android-and-ios/)

### Key Insight

Messaging apps make app lock **optional** and provide granular timeout controls. They focus on preventing casual snooping rather than protecting against sophisticated attackers. The 15-minute default (Signal) represents a reasonable balance.

---

## Common Patterns Across Security-Focused Apps

| Pattern | Banking | Password Managers | Messaging | Notes |
|---------|---------|-------------------|-----------|-------|
| Background timeout | 1-5 min | Configurable | 1-60 min | Banking strictest |
| Re-auth on device lock | Yes | Optional | Optional | Depends on threat model |
| Step-up for sensitive actions | Always | Sometimes | No | Banking pattern |
| User-configurable timeout | Limited | Yes | Yes | Give users control |
| Periodic full credential entry | Yes | Yes | No | Anti-shoulder-surfing |
| Lock vs. Logout distinction | Yes | Yes | N/A | Important for UX |

### Universal Principles

1. **Time-based inactivity timeout** (not just background detection)
2. **Step-up authentication for sensitive actions** (not uniform auth level)
3. **User control over security/convenience tradeoff** (with secure defaults)
4. **Device lock integration** (optional linkage to device security events)
5. **15 minutes is common default** for moderate-security apps

---

## Step-Up Authentication: When to Re-Prompt

Step-up authentication triggers additional verification based on action sensitivity, not just time or app state.

### Industry Standard Sensitive Actions

| Action Category | Examples | Typical Requirement |
|-----------------|----------|---------------------|
| **Financial** | Transfer money, add payee | Fresh biometric + sometimes OTP |
| **Security settings** | Change PIN, change password, enable/disable 2FA | Fresh biometric |
| **Data export** | Export passwords, download data | Fresh biometric |
| **Account changes** | Change email, phone, recovery options | Fresh biometric + verification |
| **Destructive** | Delete account, clear data | Fresh biometric + confirmation |
| **Sharing** | Share sensitive content externally | Fresh biometric |

### Actions That Usually DON'T Require Step-Up

- Viewing content (already authenticated)
- In-app navigation
- Editing non-sensitive settings (notifications, themes)
- Actions within the established session context

**Source:** [Auth0 Step-Up Authentication](https://auth0.com/docs/secure/multi-factor-authentication/step-up-authentication), [Incognia Step-Up Guide](https://www.incognia.com/the-authentication-reference/what-is-step-up-authentication-and-how-does-it-work)

---

## Analysis: "Re-auth on Every Foreground" Approach

### the team's Initial Lean
> "Require PIN for secure actions any time app leaves foreground"

### Evaluation Against Industry Practice

**Arguments FOR (stricter than industry norm):**
- Witness has higher stakes than typical messaging apps (evidence integrity)
- Simple mental model for users ("background = re-authenticate")
- Protects against phone-snatching scenarios
- Evidence tampering has legal consequences

**Arguments AGAINST:**
- **No major app does this.** Even banking apps use time-based thresholds.
- **Poor UX for legitimate use.** User checking other app briefly (2 seconds) would need full re-auth.
- **Notification/multitasking penalty.** Replying to a text while recording triggers re-auth.
- **Industry consensus:** 15-30 seconds minimum threshold is standard
- **Android recommends:** 15-minute session timeout for sensitive apps

### Verdict

"Immediate re-auth on any background" is **stricter than necessary** and would harm usability without proportional security benefit. The threat model (phone snatcher) is better addressed by:

1. A **short time threshold** (30 seconds - 2 minutes)
2. **Step-up for destructive actions** regardless of session state
3. **Quick manual lock** option for users who want immediate protection

---

## Recommendation for Witness

### 1. Session Model: Time-Based with Step-Up

**Session Definition:**
- Session begins: User successfully authenticates (PIN or biometric)
- Session ends: App in background for longer than threshold, OR device screen locked for longer than threshold, OR user manually locks
- Session persists through: Brief background transitions (checking notifications, quick app switches)

**Recommended Background Threshold:**
- **Default: 1 minute**
- **Configurable: Immediately, 30 seconds, 1 minute, 5 minutes, 15 minutes**

**Rationale:**
- 1 minute balances security with usability
- Stricter than messaging apps (Signal defaults 15 min) because Witness handles evidence
- Less strict than immediate re-auth, avoiding UX problems
- User configurability respects different threat models

### 2. Device Lock Integration

**Behavior:** When device screen locks, start the background timer (same as app backgrounding).

**Rationale:** Device lock indicates user stepped away. Same security implications as backgrounding.

### 3. Secure Actions Requiring Step-Up Authentication

Even within an active session, require fresh biometric/PIN for:

| Action | Rationale |
|--------|-----------|
| **Change PIN** | Credential change = re-verify identity |
| **Delete account** | Destructive, irreversible |
| **Delete video** | Evidence destruction, legal implications |
| **Export video** | Data leaving secure container |
| **Share video externally** | Data leaving secure container |
| **Change recovery options** | Security setting modification |
| **Disable encryption** | Security downgrade |
| **View/export encryption keys** | Cryptographic material exposure |

**Actions NOT requiring step-up (within session):**
- View video list
- Play videos
- Record new video
- View settings (read-only)
- In-app navigation

### 4. Manual Lock Feature

Provide a quick-access "Lock Now" button (notification tray on Android, widget on iOS) for users who want immediate protection before handing phone to someone or in tense situations.

### 5. Implementation Notes

```
Session State Machine:
  LOCKED -> (PIN/biometric success) -> UNLOCKED
  UNLOCKED -> (background > threshold) -> LOCKED
  UNLOCKED -> (device lock > threshold) -> LOCKED
  UNLOCKED -> (manual lock) -> LOCKED
  UNLOCKED + sensitive action -> step-up prompt -> proceed/deny

Step-Up Flow:
  1. User initiates sensitive action
  2. Check: last auth timestamp < step-up threshold (recommend: 0 seconds, always re-verify)
  3. Show biometric prompt
  4. On success: proceed with action
  5. On failure: deny action, log attempt
```

### 6. Configuration UI

Settings > Security:
- **Auto-lock timeout:** [Immediately | 30 sec | 1 min | 5 min | 15 min]
- **Lock when screen locks:** [On | Off] (default: On)
- **Require PIN for sensitive actions:** [Always | When session expired] (default: Always)

---

## Summary Table

| Parameter | Recommendation | Rationale |
|-----------|----------------|-----------|
| **Default background timeout** | 1 minute | Balance security/usability for evidence app |
| **Timeout options** | Immediately to 15 min | User control over their threat model |
| **Step-up for sensitive actions** | Always (regardless of session) | Delete/export/share have permanent consequences |
| **Device lock handling** | Same as background (start timer) | Consistent security model |
| **Manual lock** | Yes, easily accessible | Support high-threat scenarios |
| **Notification while locked** | Hide video titles/content | Prevent casual snooping |

---

## References

- [Bitwarden Vault Timeout Documentation](https://bitwarden.com/help/vault-timeout/)
- [1Password Unlock and Auto-Lock Settings](https://support.1password.com/unlock-auto-lock/)
- [Signal Screen Lock Support](https://support.signal.org/hc/en-us/articles/360007059572-Screen-Lock)
- [WhatsApp Fingerprint Lock](https://blog.whatsapp.com/introducing-fingerprint-lock-for-android)
- [Auth0 Step-Up Authentication Guide](https://auth0.com/docs/secure/multi-factor-authentication/step-up-authentication)
- [Android Developer Security Guidelines](https://developer.android.com/security/fraud-prevention/authentication)
- [Incognia Step-Up Authentication](https://www.incognia.com/the-authentication-reference/what-is-step-up-authentication-and-how-does-it-work)
- [Samsung Knox Biometric Authentication](https://docs.samsungknox.com/admin/fundamentals/whitepaper/samsung-knox-mobile-security/system-security/biometric-authentication/)
