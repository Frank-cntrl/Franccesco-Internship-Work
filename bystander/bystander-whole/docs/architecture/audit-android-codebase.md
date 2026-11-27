# Android Codebase System Audit

**Date:** 2026-02-07
**Source:** Phase 2 system audit - Android codebase
**Agent:** Claude Opus 4.6
**Files read:** ~80 Kotlin source files + build config + manifest + 60 test files

## New Gaps Found: 13

### CRITICAL (2)

**NEW-1: Session master key survives without password re-entry**
- `SecureKeyStorage.kt`, `AuthenticatedActivity.kt`, `LoginActivity.kt`
- Master key encrypted with Keystore-backed key and persisted to EncryptedSharedPreferences
- App re-open from recents restores master key WITHOUT password
- Architecture docs say "held in memory only" — code contradicts this
- Effective security boundary is device lock screen, not user password
- Cellebrite on unlocked device gets master key without password knowledge

**NEW-2: Zero certificate pinning on any network client**
- Every OkHttpClient instance (5+), no `network_security_config.xml`
- All HTTPS trusts system certificate store
- MITM by rogue WiFi, IMSI catcher, corporate MDM, or installed root CA exposes everything
- In protest/police encounter environments, network control is a realistic adversary capability

### HIGH (4)

**NEW-3:** InboxKeyStorage never zeros X25519 private keys after use — memory forensics risk
**NEW-5:** `fallbackToDestructiveMigration()` — any Room schema change DROPS all tables, losing all video metadata and upload state
**NEW-6:** `android:allowBackup="true"` — ADB backup extracts SharedPreferences, Room DB, cached files. Lint marks it fatal but build passes.
**NEW-12:** Recovery key wrapping uses SHA-256 (no salt, no iterations) instead of Argon2id — bypasses key stretching

### MEDIUM (5)

**NEW-4:** 5 competing OkHttpClient instances — connection pool fragmentation, battery/memory waste
**NEW-7:** Library sharing feature flag permanently disabled but contact flow creates library shares — shares are useless since video keys never wrapped with library key
**NEW-8:** Two competing X25519 key management systems with different security properties
**NEW-10:** DiagnosticLogger warnings/errors always log in release (Log.w/Log.e survive ProGuard)
**NEW-11:** No FLAG_SECURE on any Activity — screenshots/screen recording capture recordings, contacts, PIN entry
**NEW-13:** Video deletion sends password to server for re-auth — fails offline, creates network-observable event

### LOW (1)

**NEW-9:** ProvenanceProvider stores install ID in plain SharedPreferences

## Confirmed Prior Audit Findings (7)

| Finding | Confirmation |
|---------|-------------|
| Cellebrite: allowBackup | `AndroidManifest.xml:47` — `android:allowBackup="true"` |
| Cellebrite: no cert pinning | Zero pinning across all network clients |
| Compelled decryption | Master key persists to disk, available without password |
| DV abuser: PIN weakness | `PinManager.kt` — unsalted SHA-256, 4-6 digit = max 1M values |
| PIN lockout resets on restart | `WitnessApplication.kt` — `resetFailedAttempts()` in `onCreate()` |
| No screenshot protection | No `FLAG_SECURE` on any Activity |
| Database destructive migration | `WitnessDatabase.kt:48` — `fallbackToDestructiveMigration()` |

## Crypto Implementation Findings

**Key zeroing inconsistent:** ChunkEncryptor YES, KeyManager PARTIAL, InboxKeyStorage NO, RecoveryKeyManager uses immutable String (can't zero), TrustedContactsRepository returns key as Base64 String

**HKDF info strings:** Different per purpose (correct domain separation) but not centrally documented or validated between sender/recipient

**Argon2id parameters:** 19MB/3 iterations/1 parallelism — below OWASP recommended 64MB. Mobile constraints may justify.

**Hash chain:** First chunk has no previous hash (null) — adversary could replace first chunk without breaking chain

**EdDSA verification:** Public key comes from server-provided chunk metadata — no independent verification it belongs to recording device

## Data Leakage Paths (8)

| # | Path | Severity |
|---|------|----------|
| LEAK-1 | Emergency alert GPS logged to logcat in plaintext | CRITICAL |
| LEAK-2 | DEBUG_KEY_FLOW=true logs key operations | HIGH |
| LEAK-3 | TrustedContactsRepository logs contact/inbox IDs via Log.e() | MEDIUM |
| LEAK-4 | Share token prefixes logged (8 chars) | LOW |
| LEAK-5 | Invite link contains private key in URL — visible in Intent system, share sheet | MEDIUM |
| LEAK-6 | LocalBackupManager stores chunk metadata (paths, IDs, timestamps, nonces, hashes) in plain SharedPreferences | HIGH |
| LEAK-7 | Email stored in EncryptedSharedPreferences (available when device unlocked) | LOW |
| LEAK-8 | Password sent to server for video deletion verification | MEDIUM |

## Code Quality Notes

**Strong security awareness in:** provenance inside encrypted chunks, URL fragments for keys, HMAC email verification, per-chunk HKDF, hash chain, video key sharing at recording START (seizure resilience)

**Rapid development patterns:** debug flags left on, competing implementations, inconsistent key zeroing, no network hardening, destructive DB migration
