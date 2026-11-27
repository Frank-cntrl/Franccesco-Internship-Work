# Vault Key Persistence Across Sessions

**Status:** Draft — awaiting review
**Date:** 2026-02-13
**Branch:** phase3/ios-app

---

## Problem

Witness encrypts every video chunk with a key derived from the user's library key. Today, that library key is randomly generated on every app launch and never saved. If the app is killed or restarted, every video recorded in the prior session becomes permanently undecryptable. For an app whose entire purpose is preserving evidence, this is a ship-blocking defect.

### Current behavior

1. `AppDependencies.init()` creates a fresh `CryptoVault`
2. Generates a random 32-byte library key
3. Calls `initializeFromRecovery` — which returns a `CacheBundle`
4. Discards the `CacheBundle` (`_ =`)
5. Next app launch: new random key, old videos undecryptable

### What already exists in Rust

- `initialize_from_recovery` — first-time bootstrap, returns `CacheBundle` (cache_key + encrypted library key) for the platform to persist
- `initialize_from_cache` — subsequent launches, takes `CacheBundle` from Keychain, restores the library key
- Both paths are fully implemented. The iOS app just doesn't use them.

---

## Registration Flow (Key Lifecycle)

Key creation is part of account setup, not UI rendering. The full sequence:

1. User enters email/password → taps "Sign Up"
2. Server validates input, checks email uniqueness
3. Server creates account → sends confirmation email (beta gating)
4. User is accepted/confirmed
5. **Generate library key** (random 32 bytes)
6. **Generate recovery code** → wrap library key → recovery blob
7. **Upload recovery blob to server** (tied to this account)
8. **Show recovery code to user** (they save it in password manager)
9. **Save CacheBundle to Keychain** (scoped by userId)
10. User can now record

Steps 5-9 are the "key setup" phase. If any step fails, the user retries — they cannot proceed to recording until key setup completes.

### Login Flow (Returning User, Same Device)

1. User enters email/password → taps "Log In"
2. Server validates → returns tokens + userId
3. Check Keychain for CacheBundle scoped to this userId
4. **If found** → `initializeFromCache` → vault ready → recording enabled
5. **If not found** → check server for recovery blob (see below)

### Login Flow (Returning User, New Device / Lost Keys)

1. Login succeeds → no CacheBundle in Keychain for this userId
2. App asks server: does this user have a recovery blob?
3. **If yes** → recovery code entry UI → `initializeFromRecovery` → save CacheBundle → vault ready
4. **If no** → key setup never completed (E-10) → re-run key setup from step 5 above

### How the Server Knows Key Setup Status

The recovery blob on the server IS the proof. No separate flag needed:

- **Recovery blob exists** → user completed key setup. Returning user flow.
- **No recovery blob** → key setup never finished. Re-run setup.

This handles the edge case where key setup fails mid-way (E-10): user registers, app crashes before recovery blob upload completes. On next login, server has no blob → app shows key setup flow again. No permanent damage, no stuck state.

### E-10: Key Setup Fails After Registration

Key generation itself (random bytes) effectively can't fail. The realistic failures are:

- **Keychain write fails** — extremely rare (corrupted Keychain, entitlement issue)
- **Recovery blob upload fails** — network error, retryable immediately
- **App crashes mid-setup** — re-run on next login (server has no blob → restart setup)

**Likelihood:** Very low. User would need to lose network immediately after registration AND be unable to retry AND close the app. Even then, next login re-runs setup with no data loss (no videos exist yet — user hasn't recorded anything).

**UX:** Retry in-place. If repeated failures, show "Unable to complete setup. Please restart the app and try again." User is blocked from recording but has not lost any data.

---

## User Stories

### US-1: Reopen app, videos still play

> As a user who recorded a video, closed the app, and reopened it, I expect my videos to play back — because the whole point is that my evidence is preserved.

**Acceptance criteria:**
- [ ] Videos recorded in session N are playable in session N+1, N+2, etc.
- [ ] Works across: app kill (swipe away), device reboot, OS-initiated background termination
- [ ] No user action required — persistence is invisible

### US-2: Log out and log back in, same device

> As a user who logs out and logs back in to the same account, I expect my previously recorded videos to still be playable.

**Acceptance criteria:**
- [ ] Logout clears key material from memory (`vault.clear()`)
- [ ] Login restores the ability to decrypt videos recorded by that account
- [ ] No recovery code entry required for same-device re-login

### US-3: Different user logs in on my device

> As a user who shares a device (or whose device is seized), I expect that a different account logging in cannot access my encrypted videos.

**Acceptance criteria:**
- [ ] User B logging in after User A logs out gets their own independent library key
- [ ] User B cannot see or play User A's videos (different library key, decryption fails gracefully)
- [ ] User B sees a clear state (empty video list or "cannot decrypt"), not a crash or garbled output

### US-4: Brand new user, registration

> As a first-time user who just registered and was accepted, I expect to complete key setup (see recovery code, save it) and then record immediately.

**Acceptance criteria:**
- [ ] Key setup runs after registration is accepted — not before, not during UI rendering
- [ ] Recovery code is shown and user acknowledges saving it before proceeding
- [ ] Library key + recovery blob are persisted (Keychain + server) before recording is available
- [ ] If key setup fails, user retries in-place — no data at risk (nothing recorded yet)
- [ ] User cannot reach the recording screen until key setup completes

### US-5: App update

> As an existing user updating the app, I expect my videos to still play.

**Acceptance criteria:**
- [ ] App update preserves Keychain entries (iOS default, but must not be broken by migration code)
- [ ] No user-facing migration step

---

## Edge Cases

### E-1: Keychain write fails during key setup (resolved)

Causes: disk full, Keychain corrupted, entitlement misconfiguration.

**Resolution:** Key setup happens at registration time, before the user has any content. Failure = retry in-place. User is blocked from recording but has lost nothing. See E-10 in Registration Flow and OQ-1.

### E-2: Keychain read fails on app launch

Keychain returns nil for a user who previously had keys. Causes: device restored without Keychain, iOS bug, entitlement change after app update.

**Impact:** Videos exist on server but can't be decrypted. Unrecoverable without recovery code (which we don't have yet).

**UX question:** What do we show? Options:
- Videos greyed out with "Recovery required" text. A button takes them to the recovery screen
- Empty list with explanation
- Normal list, error on playback attempt

### E-3: Cached key data is corrupted

`initializeFromCache` fails — blob or cache_key is damaged in Keychain.

**Impact:** Same as E-2. Library key is gone. This is where the recovery code flow (D5/D7) eventually matters.

### E-4: App reinstall

**iOS Keychain items survive app uninstall by default.** Unlike app sandbox data, Keychain entries persist unless the app explicitly deletes them or the device is erased. This means:

- Uninstall + reinstall: Keychain keys are still there. User logs in, vault restores from cache. Videos play.
- Factory reset / device erase: Keychain is wiped. Keys are gone without recovery code.

**First-run detection:** Because Keychain survives uninstall but UserDefaults doesn't, a reinstalled app may find Keychain entries from a previous install with no matching app state. This is normal — the login flow will match the user to their existing Keychain-scoped keys.

**Intentional cleanup:** If a user wants to fully wipe their Witness data from a device, deleting the app alone is not sufficient. This is a feature, not a bug — it protects evidence. But it should be documented, and a "delete my data from this device" option in Settings could address it later.

Sources: [Apple Developer Forums — iOS Keychain persistence](https://developer.apple.com/forums/thread/36442), [react-native-keychain issue #87](https://github.com/oblador/react-native-keychain/issues/87)

### E-5: Rapid login/logout cycling

User A logs in, records, logs out. User B logs in, logs out. User A logs back in.

**Requirements:**
- User A's cached keys survive the full cycle
- User B's key creation does not overwrite User A's cached keys
- Keychain keys must be scoped per user ID

### E-6: Background upload after process kill

App is backgrounded mid-upload. iOS kills the process. On next launch, UploadManager calls `resumePendingUploads()`.

**Requirement:** Vault must be initialized from Keychain *before* UploadManager resumes, so chunk encryption context (video key derivation) is available.

### E-7: iCloud Keychain sync

Vault keys must NOT sync to other devices. Different device = different vault (current architecture).

**Requirement:** Keychain items use `kSecAttrSynchronizable: false` (the default, but must be explicit).

### E-8: Two accounts on one device, one has keys, one doesn't

User A has persisted keys from previous sessions. User B logs in for the first time on this device.

**Requirement:** New key generation for B must not read, overwrite, or interfere with A's stored keys.

### E-9: Keychain accessibility level

Determines when the OS allows Keychain reads:

| Level | When available | Survives reboot | Syncs |
|---|---|---|---|
| `AfterFirstUnlockThisDeviceOnly` | After first unlock | Yes | No |
| `WhenUnlockedThisDeviceOnly` | Only while unlocked | Yes | No |

**Consideration:** `AfterFirstUnlock` supports background upload resume after device reboot (before user unlocks). `WhenUnlocked` is more restrictive but means keys are inaccessible while phone is locked (relevant if device is seized while locked).

---

## Open Questions

### OQ-1: Resolved — key setup failure blocks recording (E-1, E-10)

Key setup happens after registration, before the user has any content. If it fails:

- No videos exist yet — nothing at risk
- User retries in-place (retry button)
- If repeated failures: "Unable to complete setup. Please restart the app and try again."
- User is blocked from recording but has lost nothing

This is not a "block vs. warn" tradeoff because there's no urgency — the user just finished a registration form, they're not mid-encounter. The "warn + allow" option was based on a wrong mental model where key setup could fail while the user is trying to record. With keys generated at registration time, that can't happen.

**Remaining edge case:** What if Keychain degrades AFTER initial setup (keys were persisted, then Keychain becomes unreadable on a later launch)? That's OQ-4a — a read failure, not a write failure. Handled separately.

### OQ-2: Keep or delete Keychain keys on logout? (US-2 vs US-3)

**If we delete keys on logout:** The user needs a recovery code to restore access on re-login. We don't have recovery code entry UI yet. So deleting keys on logout = permanent evidence loss for any user who logs out. This is unacceptable until recovery code flow exists.

**If we keep keys on logout:** Re-login restores access automatically (Keychain scoped by userId, `initializeFromCache` succeeds). Keys sit in the device Keychain protected by the device passcode. Another user logging in gets their own scoped keys and cannot access the first user's.

**How Signal handles this:** Signal doesn't have login/logout — your device IS your identity. If you uninstall without backup, messages are gone. Signal's [Secure Backups](https://support.signal.org/hc/en-us/articles/9708267671322-Signal-Secure-Backups) feature uses a recovery key that "never leaves your device and is never shared with Signal's servers. Without your unique recovery key, no one (including Signal) can read, decrypt, or restore any of the data." If the recovery key is lost, the backup is permanently inaccessible. Signal accepts this tradeoff because their threat model prioritizes forward secrecy over evidence preservation.

**Witness is different from Signal here.** Signal's messages are ephemeral by design — losing them is a feature. Witness videos are evidence — losing them defeats the entire purpose. This means we must be more conservative about key deletion than Signal is.

**Recommendation:** Keep keys on logout. Delete them only when:
1. Recovery code flow exists AND user has confirmed they have their code, OR
2. User explicitly chooses "delete my data from this device" in Settings

### OQ-3: Keychain accessibility level? (E-9)

| Level | Keys available | Background upload after reboot | Seized phone (locked) | Seized phone (unlocked) |
|---|---|---|---|---|
| `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` | After first unlock until device restart | Yes (once user has unlocked once) | Keys accessible to forensic tools with device access | Keys accessible |
| `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` | Only while device is unlocked | No — upload stalls until user unlocks | Keys NOT accessible (Keychain locked) | Keys accessible |

**Tradeoff is evidence preservation vs. seizure resistance:**

- `AfterFirstUnlock`: Background uploads resume after reboot without user interaction. If user is arrested mid-recording, phone reboots, and someone unlocks it later — uploads can finish getting evidence to the server. But: if a forensic tool accesses the device after first unlock, Keychain items are readable.

- `WhenUnlocked`: Stronger seizure resistance — a locked phone yields no Keychain access. But: background uploads break after any reboot until the user manually unlocks. If the user is detained and can't unlock their phone, pending uploads never complete and evidence never reaches the server.

**The harder question:** Which is more likely to protect evidence — ensuring uploads complete (favors `AfterFirstUnlock`), or ensuring key material is inaccessible on a seized device (favors `WhenUnlocked`)? If the video is already uploaded to the server, the device keys matter less. If the video hasn't uploaded yet, the device keys matter more but `WhenUnlocked` also prevents the upload from completing.

### OQ-4: Failure modes for key recovery — three distinct scenarios (E-2, E-3, E-4)

These are three different failures with different causes and different UX implications:

**4a. Keys can't be READ from Keychain (keys exist but are inaccessible)**
- Cause: Keychain access error, entitlement change after app update, accessibility level prevents access (phone locked + `WhenUnlocked`)
- May be transient — could succeed on retry or after device unlock
- UX: "Unable to load encryption keys. Please try again." Retry button. Don't destroy anything.

**4b. Keys can't be WRITTEN to Keychain (new user, Keychain write fails)**
- Cause: disk full, Keychain corrupted, sandboxing issue
- This is OQ-1. Keys exist in memory but can't be persisted.
- UX: See OQ-1 decision.

**4c. Keys genuinely don't exist (new device, factory reset, first-ever login)**
- Cause: expected first-time setup, or device was erased
- Not an error — this is the normal "generate new keys" path
- UX: Invisible. App generates keys, persists to Keychain, user records.
- For the case where the user previously had an account with videos: those videos are on the server but undecryptable without recovery code. This is the scenario recovery code entry UI (D5/D7) eventually solves.

**Key distinction:** 4a and 4b are errors that need handling. 4c is expected behavior that needs no error UI — but does need the recovery code flow eventually for users who had a prior device.

---

## Out of Scope

- Recovery code display/entry UI (D5/D7 onboarding flow)
- Cross-device key recovery
- PIN-based key derivation (D7/D8)
- Vault key migration for videos recorded with old scaffold keys (those are already unrecoverable)
