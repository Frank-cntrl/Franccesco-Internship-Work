# Task Invariant Map

Maps each tech plan task to the D1-D28 decisions it touches, the verification layers it requires, and its autonomy level.

**Legend:**
- **Layers:** 1=Build, 2=Static, 3=Unit, 4=Invariant, 5=Property, 6=Integration, 7=Agent review, 8=Human
- **Autonomy:** AUTO=merges without the team, REVIEW=the team reads conformance, GATE=the team reads code

---

## Phase 0: Foundation

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 0.0 Test infrastructure | — | 1 | AUTO | Build scaffolding, no security decisions |
| 0.1 IS_PRODUCTION fix | — | 1-3, 7 | AUTO | Security config, not crypto |
| 0.2a iOS research | — | — | AUTO | Research only, no code |
| 0.2b iOS spike | D24, D29 | 1, 3, 6 | AUTO | Throwaway code, validates platform. D29 decided: SE P-256. |
| 0.3 Schema migration | D5, D20, D26, D27, D28 | 1-4, 6, 7 | REVIEW | Schema encodes invariants — review conformance |

## Phase 1: Rust Crypto Core

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 1.1 Rust workspace | — | 1-2 | AUTO | Build setup only |
| 1.2a Vault + library key bootstrap | D5, D6, D24 | 1-5, 7 | **GATE** | Cache key bootstrap, library key lifecycle |
| 1.2b Video key operations | D28 | 1-5, 7 | REVIEW | Random per-video keys, wrapping |
| 1.2c X25519 + lifecycle safety | D5, D24 | 1-5, 7 | REVIEW | Zeroizing, no raw key export, invariant tests |
| 1.3a Plaintext + chunk key derivation | D2, D13 | 1-4, 7 | REVIEW | Wire format, HKDF derivation |
| 1.3b Encrypt/decrypt pipeline | D28, G4 | 1-5, 7 | REVIEW | AES-256-GCM, sign-then-encrypt |
| 1.3c ProvenanceData + test vectors | D2, D13 | 1-4 | AUTO | JSON serialization, test vector generation |
| 1.4 X25519 wrapping | D8, D22, D24 | 1-5, 7 | REVIEW | Per-contact key wrapping |
| 1.5 Recovery code | D5, D6, D27 | 1-5, 7 | REVIEW | HKDF derivations, recovery code format |
| 1.6 Ed25519 signing | D1, D2, D3, D29 | 1-5, 7 | REVIEW | Software signing fallback. iOS uses SE P-256 (D29) — verification must handle both algos. |
| 1.7 UniFFI interface | ALL crypto | 1, 6, 7 | **GATE** | FFI boundary = API surface. the team reviews .udl |
| 1.8 Error handling | — (security pattern) | 1, 3-4, 7 | REVIEW | CryptoError uniformity is an invariant |
| 1.9 Fuzz targets | — | 1, 5 | AUTO | Test infrastructure, mechanical |

## Phase 2: Android Integration

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 2.1 Gradle + cargo-ndk | D24 | 1, 6 | AUTO | Build plumbing |
| 2.2 Delete Kotlin crypto | D5 | 1, 3 | AUTO | Removing code, compile errors guide |
| 2.3a VaultManager + first login | D5, D6 | 1-4, 6, 7 | REVIEW | Recovery code → vault init, CacheBundle persistence |
| 2.3b Cache bootstrap path | D5, D24 | 1-4, 6 | REVIEW | ESP → JNI → Rust handoff, managed memory |
| 2.3c Lifecycle events | D5, D6 | 1, 3-4 | AUTO | Logout/deletion/rotation — well-specified |
| 2.4 Recording pipeline | D2, D13, D28, G4 | 1, 3-4, 6 | AUTO | Wiring existing pipeline to Rust; invariant tests from 1.3 cover crypto |
| 2.5 Signing consolidation | D1, D2, D3 | 1, 3, 6 | AUTO | Routing to Rust or HW Keystore |
| 2.6 Playback adaptation | D28 | 1, 3, 6 | AUTO | Wiring existing playback to Rust |
| 2.7 Camera toggle | — | 1, 3 | AUTO | Pure UI feature |

## Phase 3: iOS App

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 3.1 Xcode + xcframework | D24 | 1, 6 | AUTO | Build plumbing |
| 3.2 Auth flow | — | 1, 3 | AUTO | Standard auth, no crypto decisions |
| 3.3 Camera + recording | D2, D13, D28, D29, G4 | 1, 3, 6 | AUTO | Mirrors Android; Rust handles crypto. iOS signing uses SE P-256 (D29). |
| 3.4 Upload pipeline | — | 1, 3 | AUTO | Platform networking |
| 3.5 Playback | D28 | 1, 3 | AUTO | Mirrors Android |
| 3.6 Onboarding | — | 1, 3 | AUTO | UI flow |

## Phase 4: Sharing

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 4.1a Inbox creation + claiming | D8, D22, D25 | 1, 3-4, 7 | REVIEW | Oracle-safe errors, capability-based access |
| 4.1b Inbox data + revocation | D8, D22 | 1, 3-4 | AUTO | Capability-based read, forward-only revoke |
| 4.2 HMAC migration | — | 1, 3, 7 | AUTO | Removing client secret exposure |
| 4.3 Android per-contact wrapping | D8, D22, D24 | 1, 3-4, 6 | AUTO | Uses Rust vault; invariant tests from 1.4 cover crypto |
| 4.4 Android invite flow | — | 1, 3 | AUTO | UI + deep links |
| 4.5 iOS sharing flows | D8, D22, D24 | 1, 3-4, 6 | AUTO | Mirrors Android |
| 4.6 Revocation | D11 | 1, 3-4 | AUTO | Forward-only, well-specified |

## Phase 5: PIN + Recovery

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 5.1a PIN middleware + rate limiting | D20 | 1, 3-4, 7 | REVIEW | Lockout escalation, hard lock at 10 |
| 5.1b PIN session token | D20, D26 | 1, 3-4, 7 | REVIEW | Token lifecycle, scope, invalidation |
| 5.1c PIN reset + endpoint mapping | D20, D26, D27 | 1, 3-4, 7 | REVIEW | D27 reset flow, full middleware table |
| 5.2 Device key signature | D16 | 1, 3-4 | AUTO | Straightforward signature verification |
| 5.3a Backend delete endpoint | D16, D20, D26 | 1, 3-4, 7 | REVIEW | Three-factor gate |
| 5.3b Platform delete UI | D16, D20, D26 | 1, 3 | AUTO | Confirmation dialog + server call |
| 5.4 Recovery blob endpoints | D6, D27, G2 | 1, 3-4, 7 | REVIEW | blob_auth_token for new-device recovery |
| 5.5 PIN setup + entry | D20, D26 | 1, 3-4 | AUTO | UI + server calls; invariants tested at 5.1 |
| 5.6a J0 recovery display + tokens | D5, D6, D27 | 1, 3-4 | REVIEW | Token derivation during registration |
| 5.6b J6 new device recovery | D5, D6, D27 | 1, 3-4, 6 | REVIEW | Recovery flow, G2 blob auth |
| 5.7 Sign-out flow | D20, R31 | 1, 3-4 | AUTO | Well-specified, tests verify behavior |
| 5.8 Contact backup blob | D6 | 1, 3 | AUTO | Encrypted blob lifecycle |

## Phase 6: Quick-Start, Export, Background

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 6.0 Hold-to-stop | — | 1, 3 | AUTO | UI interaction, safety-critical but testable |
| 6.1 Quick-start widget | D23 | 1, 3 | AUTO | Spike may be needed (SP1) |
| 6.2 Export MP4 | — | 1, 3 | AUTO | Decrypt + mux, no security decisions |
| 6.3 Background behavior | — | 1, 3 | AUTO | Platform lifecycle |

## Phase 7: Integration + Validation

| Task | Invariants | Layers | Autonomy | Notes |
|------|-----------|--------|----------|-------|
| 7.1 Cross-platform sharing | D8, D22, D24 | 6 | **GATE** | The key M1 validation. the team hands-on |
| 7.2 Journey verification | ALL | 1-7 | REVIEW | Full J0-J8 walkthrough |
| 7.3 Crypto correctness | ALL crypto | 4-5 | REVIEW | Test vector verification |
| 7.4 Performance profiling | — | — | AUTO | Measurement, not security |

---

## Summary

| Autonomy | Count | % |
|----------|-------|---|
| AUTO | 36 | 60% |
| REVIEW | 21 | 35% |
| GATE | 3 | 5% |

**Total tasks: 60** (decomposed from original 49)

**GATE tasks (the team reviews code):**
1. 1.2a Vault + library key bootstrap — core key material lifecycle API
2. 1.7 UniFFI interface — FFI boundary definition
3. 7.1 Cross-platform sharing — the M1 validation test

**REVIEW tasks (the team reads conformance, ~2 min each):**
Schema, crypto modules, vault bootstrap, sharing endpoints, PIN/recovery flows.

**AUTO tasks (no the team):**
Build setup, UI, platform wiring, research, spikes, test vectors, most integration.
