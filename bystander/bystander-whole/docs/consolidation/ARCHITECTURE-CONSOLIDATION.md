# Architecture Consolidation

**Status:** In Progress
**Task:** #112
**Date:** 2026-02-07

---

## Purpose

Walk through each architectural topic with conflicting documentation, make a definitive decision, and record which docs need updating.

## How to Use This Doc

For each topic:
1. Review the **Current State** (what different docs say)
2. Review the **Code Reality** (what's actually implemented)
3. Make a **Decision**
4. List **Doc Updates** required

---

## Topic 1: Key Hierarchy

### Current State (Docs Say)

| Source | Model |
|--------|-------|
| **technical-spec.md** | Password → Argon2id → Master Key → Video Keys |
| **SECURITY-MODEL.md** | Password → Argon2id → Master Key (re-derived each login) |
| **KEY-RECOVERY-DECISIONS.md** | 256-bit random Library Key → Video Keys (no password derivation) |
| **LIBRARY-SHARING-IMPLEMENTATION.md** | Library Key generated, wraps video keys for sharing |

### Code Reality (after merge)

| Component | Implementation |
|-----------|----------------|
| `MasterKeyManager.kt` | Argon2id password derivation |
| `SecureKeyStorage.kt` | Wraps video keys with master key |
| `LibraryVideoKeyStorage.kt` | NEW - library key storage |
| `ManifestManager.kt` | NEW - generates/manages library key |
| `VideoKeyStorageFactory.kt` | NEW - chooses storage based on library key availability |

### Questions to Resolve

1. Is library key a REPLACEMENT for master key, or ADDITIVE?
2. Does password still derive a key? For what purpose?
3. What wraps video keys: master key, library key, or both?

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| | |

---

## Topic 2: Recovery Mechanism

### Current State (Docs Say)

| Source | Mechanism |
|--------|-----------|
| **SECURITY-MODEL.md** | Recovery key (256-bit, base58) shown once, user must save |
| **technical-spec.md** | "Optionally escrow Video Key to cloud (encrypted, for recovery/sharing)" |
| **KEY-RECOVERY-DECISIONS.md** | Block Store + social recovery via contacts. NO recovery key. |
| **ARCHITECTURE.md** | Social recovery via trusted contacts |

### Code Reality

| Component | Implementation |
|-----------|----------------|
| **RecoveryKeyManager.kt** | Exists - generates recovery key |
| **RecoveryKeyDisplayActivity.kt** | UI to display recovery key to user |
| **Block Store** | NOT implemented |
| **Social recovery** | Library sharing exists, can be used for recovery |

### Questions to Resolve

1. Do we keep the recovery key mechanism?
2. When do we implement Block Store?
3. Is library sharing the same as social recovery, or separate?

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| | |

---

## Topic 3: Sharing Models

### Current State (Docs Say)

| Source | Model |
|--------|-------|
| **TRUSTED-CONTACTS-SPEC.md** | Per-video key wrapping with contact's X25519 public key |
| **LIBRARY-SHARING-IMPLEMENTATION.md** | Share library key via URL secret, contact decrypts all videos |
| **048-web-viewer-auth-design.md** | Email verification + share claiming (web viewer) |

### Code Reality (after merge)

| Component | Implementation |
|-----------|----------------|
| **WrappedKeyUploader.kt** | Per-video wrapped keys to trusted contact inboxes |
| **LibrarySharesApiClient.kt** | NEW - library sharing via URL secret |
| **SharesApiClient.kt** | Web shares with email hash verification |

### Questions to Resolve

1. Are these three separate features or should they converge?
2. Which is the primary sharing model going forward?
3. Does "Trusted Contacts" still mean what TRUSTED-CONTACTS-SPEC.md says?

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| | |

---

## Topic 4: Web Viewer Purpose

### Current State (Docs Say)

| Source | Purpose |
|--------|---------|
| **KEY-RECOVERY-ARCHITECTURE.md** (superseded) | User logs into web to access their videos |
| **KEY-RECOVERY-DECISIONS.md** | "Web Viewer = Contacts Only. User does NOT log into web viewer" |
| **048-web-viewer-auth-design.md** | Web viewer for share recipients |

### Code Reality

| Component | Implementation |
|-----------|----------------|
| **Web viewer** | Has login page + library share claiming |
| **Backend** | Has /auth routes + /library-shares routes |

### Questions to Resolve

1. Should users EVER log into the web viewer?
2. If not, should we remove web login capability?

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| | |

---

## Topic 5: Key Escrow

### Current State (Docs Say)

| Source | Position |
|--------|----------|
| **technical-spec.md** (diagram) | Shows "Key Escrow" service in backend |
| **technical-spec.md** (text) | "Optionally escrow Video Key to cloud" |
| **ARCHITECTURE.md** | "Cannot be key escrow" - explicit constraint |
| **KEY-RECOVERY-DECISIONS.md** | "No password-derived encryption on server" |

### Code Reality

No key escrow implemented. Server stores:
- Encrypted video chunks (can't decrypt)
- Wrapped video keys (can't decrypt)
- No plaintext keys

### Questions to Resolve

1. Confirm: We do NOT do key escrow, ever?
2. Is "wrapped key stored on server" considered escrow? (No - we can't unwrap)

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| technical-spec.md | Remove "Key Escrow" from diagram |

---

## Topic 6: Master Key Terminology

### Current State (Docs/Code Say)

The term "master key" means different things:

| Context | Meaning |
|---------|---------|
| **SecureKeyStorage.kt** | Keystore-backed key (`witness_master_key` alias) for wrapping |
| **MasterKeyManager.kt** | Password-derived key (Argon2id) |
| **SessionKeyHolder.kt** | In-memory session key (password-derived) |
| **KEY-RECOVERY-DECISIONS.md** | "Library key IS the master key" |

### Questions to Resolve

1. What do we call each key?
2. Proposed terminology:
   - **Session key**: Password-derived, in-memory only
   - **Keystore key**: Hardware-backed, for local encryption
   - **Library key**: 256-bit random, shared with contacts, wraps video keys

### Decision

```
[ ] PENDING - needs discussion
```

**Decision:**


**Rationale:**


### Doc Updates Required

| Doc | Change |
|-----|--------|
| | |

---

## Summary: Decisions Made

| Topic | Decision | Date |
|-------|----------|------|
| 1. Key Hierarchy | | |
| 2. Recovery Mechanism | | |
| 3. Sharing Models | | |
| 4. Web Viewer Purpose | | |
| 5. Key Escrow | | |
| 6. Master Key Terminology | | |

---

## Post-Decision: Doc Updates

### Docs to Update

| Doc | Updates | Owner | Status |
|-----|---------|-------|--------|
| ARCHITECTURE.md | | | |
| SECURITY-MODEL.md | | | |
| technical-spec.md | | | |

### Docs to Archive

| Doc | Replacement | Status |
|-----|-------------|--------|
| KEY-RECOVERY-ARCHITECTURE.md | KEY-RECOVERY-DECISIONS.md | |
| KEY-RECOVERY-MVP-SPEC.md | KEY-RECOVERY-DECISIONS.md | |
| web-viewer-architecture.md | 048-web-viewer-auth-design.md | |

---

## Authority Hierarchy (Post-Consolidation)

```
ARCHITECTURE.md          ← System design, threat model
    ↓
SECURITY-MODEL.md        ← Security properties, what we protect
    ↓
Feature Specs (docs/specs/)
    ├── KEY-RECOVERY-DECISIONS.md
    ├── LIBRARY-SHARING-IMPLEMENTATION.md
    ├── TRUSTED-CONTACTS-SPEC.md
    ├── EMAIL-VERIFICATION-SPEC.md
    └── ...
    ↓
Task Specs (docs/tasks/)  ← Implementation details
```
