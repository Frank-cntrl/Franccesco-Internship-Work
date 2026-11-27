# [SUPERSEDED] Architecture Decisions — 2026-02-06

**Status**: SUPERSEDED — See `docs/specs/architecture-overview.md` for the canonical architecture reference. Valid decisions from this session are included in Section 12; superseded decisions are explicitly marked in Section 12.4.

**Context:** Session reviewing video lifecycle, metadata privacy, signing architecture, upload resilience, and library sharing model.

---

## Decision 1: Library Key Generated at Registration

**Status:** APPROVED
**Task:** #103

Generate library key at registration/first login, not at first share creation. Every video from day one has a wrapped_library_key. Eliminates the "user records 5 videos then shares for the first time and old videos have no wrapped key" problem entirely.

---

## Decision 2: Send wrapped_library_key + Metadata at createVideo()

**Status:** APPROVED
**Task:** #102

Move critical data from completeVideo() to createVideo():
- `createVideo()` sends: `{client_id, wrapped_library_key, encrypted_metadata}` where metadata = GPS + timestamp (no thumbnail)
- `completeVideo()` updates: encrypted_metadata (now with thumbnail) + marks status = 'complete'
- No PATCH endpoint — simplified to two calls total

**Why:** If phone is destroyed mid-recording, share recipients already have decryption key and location/time from createVideo(). This is a distress signal built into the recording action.

**Resilience:** createVideo() and chunk uploads both retry on network failure. createVideo() uses same retry pattern as chunks (queue locally, retry on network restoration, WorkManager resumes after app restart).

**Timing on recording start:** Zero impact. Library key wrap <1ms, metadata encrypt <2ms. createVideo() is already async.

---

## Decision 3: Remove Completion Gate for Viewing

**Status:** APPROVED
**Task:** #102

Backend /access endpoint shows ALL videos, not just status = 'complete':
- Videos with 0 chunks: show in list (metadata only — location + time = distress signal), not playable
- Videos with ≥1 chunk: playable, may be incomplete
- Videos with status = 'complete': fully recorded

This means a phone destroyed mid-recording produces viewable evidence for share recipients.

---

## Decision 4: Remove created_at from API Responses

**Status:** APPROVED
**Task:** #101

- Drop `created_at` from SELECT in both `/videos` and `/access` endpoints
- Drop `created_at` from ORDER BY too — client sorts after decrypting metadata timestamp
- Web viewer uses `metadata.timestamp` for display
- Android library list decrypts encrypted_metadata for date display (currently parses client_id string)

Also: **Randomize client_id format.** Current format `20260201-143052-a7b3-m0800` leaks recording date, time, and timezone. Change to random identifier. client_id is only used as a key-lookup identifier — doesn't need to be human-readable.

---

## Decision 5: Dual Signing Architecture

**Status:** APPROVED
**Task:** #100

Two signatures per chunk, same Ed25519 key pair:

**Outside (encrypted layer):**
- SHA-256 hash of encrypted chunk → sent as X-Chunk-Hash
- Ed25519 signature of that hash → sent as X-Chunk-Signature
- Server verifies on upload (has user's public key)
- Purpose: proves this encrypted blob came from this device, not tampered in transit

**Inside (plaintext layer — NEW):**
- SHA-256 hash of plaintext chunk (video bytes + provenance data)
- Ed25519 signature of that hash → stored in provenance data
- Purpose: proves content authenticity for export/evidence use in court

**Plaintext hash chain (NEW, replaces encrypted hash chain):**
- Each chunk's provenance includes the previous chunk's plaintext hash
- Proves: ordering, continuity, completeness — no chunks removed, reordered, or inserted
- Verifiable by anyone with the decryption key

**Dropped:** Encrypted hash chain (prevChunkHash of encrypted form). Redundant because:
- AES-GCM auth tag already detects tampering on the encrypted layer
- Ordering proof is better served by plaintext hash chain (verifiable from exported content)

---

## Decision 6: Hardware Attestation (Pre-MVP, Post-Prototype)

**Status:** APPROVED — tracked, not blocking prototype
**Tasks:** #104, #105, #106

Current Ed25519 key is app-generated. Anyone could fabricate recordings. For court-admissible evidence:

1. **#104: Hardware-backed Ed25519 key** — Key generated in Keystore/StrongBox, never extractable
2. **#105: Android Key Attestation** — Google-rooted certificate chain proves key was generated in secure hardware on a specific device
3. **#106: Play Integrity API** — Proves the app binary is genuine, unmodified, from Play Store

All three required before claiming "cryptographically verified evidence." Without them, signatures prove internal consistency only ("same key signed all chunks"), not provenance ("this came from a real camera on an unmodified app").

**Timing:** Pre-MVP, not prototype. Bundled with:
- Desktop export tool (download videos to local machine)
- Verification tool (prove authenticity using standard crypto tools — openssl-compatible)

These ship together as an "Evidence Integrity" bundle. No evidence claims until the full bundle is live.

**Note:** Hardware attestation applies to the Ed25519 signing key (per-device, non-extractable). The library key (AES-256, shared with contacts) is NOT hardware-backed — it must be exportable, shareable, and recoverable by design. Different keys, different requirements.

---

## Decision 7: Single Library Key Model

**Status:** APPROVED for prototype and MVP

All share recipients use the same library key. Each share link wraps it with a different share secret, but once unwrapped, every recipient holds the same key.

**Implications:**
- Revocation = server-side access control (credential invalidation). Does NOT prevent decryption of previously-accessed content.
- A recipient who saved the library key can decrypt offline forever.
- Acceptable for trusted contacts (lawyer, partner, advocacy org). Trust assumption is baked in.

**Per-share keys deferred to post-MVP.** Would enable: revoking one share doesn't affect others cryptographically, new recordings invisible to revoked recipients. Complexity: N wraps per recording, backfill on new share, junction table. Not justified for trusted-contact model.

---

## Decision 8: Incomplete Video UX

**Status:** APPROVED

| State | Card Display | Playback |
|-------|-------------|----------|
| 0 chunks, metadata only | Location + time, no play button, "Incomplete" badge | Not playable |
| ≥1 chunk, not complete | Thumbnail (if available), "Incomplete" badge | Plays available footage, "End of available footage" post-roll |
| Complete | Normal display | Normal playback |

Key principle: **"Incomplete"** describes what WE know, not what happened to them. We don't say "Recording interrupted" because they could still be recording.

---

## Decision 9: No Backward Compatibility Concerns

**Status:** CONFIRMED

Pre-prototype stage. No users, no old app versions in the wild. Breaking changes are free. Ignore backward compat for all tasks.

---

## Decision 10: Thumbnail Timing

**Status:** APPROVED

Thumbnail only set if completeVideo() fires. No PATCH endpoint for incremental metadata updates.

**Documented risk:** Incomplete recordings (phone destroyed mid-stream) show GPS + timestamp in the share list but no thumbnail. Acceptable — the critical data (location, time, decryption key) is already there from createVideo().

---

## Decision 11: Share Link Scope

**Status:** ACKNOWLEDGED — needs UI clarity

Share links are per-user (library-level). One link = access to ALL videos from that user, past and future. This is correct for the trusted contact use case but the UI must make the scope unmistakably clear.

Current share button is on the video player screen, implying per-video sharing. Either:
- Move share management to a dedicated "Trusted Contacts" screen (clarifies it's about people, not videos)
- Or add explicit copy: "Grant access to your full video library"

---

## Decision 12: Priority Stack

**Prototype:** record → share → resilience → recovery → alert
**Post-prototype, pre-MVP:** #104-106 + export tool + verification tool (Evidence Integrity bundle), #100 (plaintext signing + hash chain)
**After prototype:** Push notifications/SMS is next priority, then recovery

---

## Decision 13: Social Graph Exposure — Accepted

**Status:** APPROVED for prototype and MVP

The server knows share relationships (owner_id ↔ claimed_by_user_id in shares table). A subpoena reveals who someone's trusted contacts are. Fixing this would require blind tokens or zero-knowledge proofs — research-level complexity.

Acceptable because trusted contacts are family/lawyer — relationships that are already known or legally protected. Revisit only if product expands to activist networks where contact identity itself is sensitive.

---

## Decision 14: Metadata Schema — Versioned JSON

**Status:** APPROVED

encrypted_metadata is JSON with `v: 1` from day one. All fields except `v` are optional. Add new fields freely. Parsers handle missing fields as null/default.

v1 canonical fields:
```json
{
  "v": 1,
  "timestamp": 1738800000000,
  "lat": 40.7128,
  "lon": -74.0060,
  "accuracy": 8.5,
  "deviceId": "...",
  "thumbnail": "base64..."
}
```

Start immediately — all encrypted_metadata blobs must include `v` field.

---

## Decision 15: GPS Observability

**Status:** APPROVED

Track anonymized metric: "% of recordings where GPS was null at createVideo() time." No location data in telemetry — just boolean `had_fix: yes/no` plus cold/warm start flag. Data-driven decision on whether GPS gap needs a PATCH endpoint later.

---

## Decision 16: GPS Spoofing — Documented Limitation

**Status:** ACKNOWLEDGED

Signatures prove "the app reported these coordinates," not "the phone was physically here." GPS can be spoofed on rooted devices. Hardware attestation (#106, Play Integrity) raises the bar. External GPS spoofer hardware remains a theoretical attack. Documented, not solved.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-02-06 | Initial creation — 12 decisions from session review |
