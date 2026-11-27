# iOS Test Scorecard

Updated after every merge to `phase4/sharing` (and eventually `main`).

---

## Latest: 2026-02-26 — Post W1–W9, W9b, W10b

**Commit:** `c0cd162` on `phase4/sharing`

### Counts

| Metric | Value | Previous | Delta |
|--------|-------|----------|-------|
| Tests | 635 | 521 | +114 |
| Failures | 0 | 0 | — |
| XCTAssertNotNil | 20 | 81 | -61 |
| Test files | 28 | 22 | +6 |

### Coverage (logic layer = excl views, hardware, generated)

| Scope | Coverage | Previous | Target |
|-------|----------|----------|--------|
| Logic layer (30 files) | 84.7% | ~76% | >=85% |
| Critical path (13 files) | 93.7% | ~77% | >=85% |
| Overall (50 files) | 74.3% | — | — |

### Critical path files

| File | Coverage | Lines | Notes |
|------|----------|-------|-------|
| ContactStore.swift | 100.0% | 106 | |
| ChunkProcessor.swift | 100.0% | 46 | |
| ChunkUploadTask.swift | 100.0% | 52 | |
| TokenProvider.swift | 100.0% | 62 | |
| TokenManager.swift | 100.0% | 59 | |
| ChunkStateStore.swift | 99.2% | 255 | |
| SharedVideosViewModel.swift | 98.9% | 87 | |
| ContactsAPIClient.swift | 94.9% | 136 | |
| UploadManager.swift | 94.0% | 1137 | Largest file |
| APIClient.swift | 92.9% | 156 | |
| AuthViewModel.swift | 91.1% | 293 | |
| VideoService.swift | 83.7% | 356 | |
| VaultManager.swift | 86.4% | 154 | |

### Below-target files (logic layer, <60%)

| File | Coverage | Lines | Plan |
|------|----------|-------|------|
| ProvenanceBuilder.swift | 0.0% | 80 | W11 |
| OnboardingServices.swift | 10.3% | 87 | W11 |
| RecordingSession.swift | 32.4% | 284 | W11 |

### Excluded from logic layer

| Category | Files | Lines | Reason |
|----------|-------|-------|--------|
| SwiftUI views | 18 | ~4,300 | Not unit-testable |
| Hardware-dependent | 2 (CameraManager, DeviceSigner) | 663 | Requires real device/SE |
| Generated | 1 (witness_core.swift) | 1,018 | UniFFI output |

### Qualitative Grades

| Dimension | Grade | Notes |
|-----------|-------|-------|
| Crypto Fidelity | **A** | Real Rust FFI throughout. MockDeviceSigner P1363 fixed. |
| Failure Mode Coverage | **B+** | 12 new error-path tests (W10b). signRequest throws on failure. |
| Mock Realism | **B+** | simulateUploadResponse killed. URLProtocol tests added. |
| Assertion Depth | **A-** | 81->20 XCTAssertNotNil. XCTUnwrap + follow-up assertions. |
| State Machine Coverage | **A-** | Illegal state transitions tested. RecordingSession 32% holds back A. |
| Concurrency Correctness | **C+** | Task.sleep replaced with XCTestExpectation. No stress tests yet. |
| **Overall** | **B+** | Was B-. Target A- after W11. |

### Issues Resolved This Cycle

| ID | Severity | Issue | Resolution |
|----|----------|-------|------------|
| C1 | Critical | simulateUploadResponse parallel impl | Replaced with real delegate invocation |
| C2 | Critical | Token fetch failure silently drops chunks | Retry + deferred scheduling |
| C3 | Critical | Keychain write failure = permanent auth loss | Save-then-delete atomicity |
| C4 | Critical | MockDeviceSigner DER vs P1363 format | Fixed to P1363 (64 bytes) |
| H1 | High | APIClient zero response tests | 9 response tests added (W10b) |
| H2 | High | claimInbox untested at HTTP level | URLProtocol tests added |
| H3 | High | ChunkUploadTask try? swallows errors | Changed to throws |
| H4 | High | Server inboxId mismatch untested | Test added |
| H5 | High | Corrupted keychain wipes contacts | Recovery test added |
| H6 | High | signRequest swallows signing failure | Now throws |
| H7 | High | Orphaned server inbox on addContact failure | Test documents behavior |

### Open Issues for W11

| ID | What | Target |
|----|------|--------|
| — | RecordingSession coverage 32% | >=60% |
| — | ProvenanceBuilder coverage 0% | >=70% |
| — | OnboardingServices coverage 10% | >=50% |
| — | No concurrent stress tests | UploadManager, ChunkStateStore, URLSession delegate |
| — | TSan not yet clean | Run + fix any races |
| — | TokenProvider stampede test weak | 50 concurrent tasks, assert exactly 1 refresh |

---

## History

| Date | Commit | Tests | Logic Cov | Critical Cov | Overall Grade | What Changed |
|------|--------|-------|-----------|--------------|---------------|--------------|
| 2026-02-26 | `c0cd162` | 635 | 84.7% | 93.7% | B+ | W1–W9, W9b, W10b: +114 tests, all C/H issues resolved |
| 2026-02-26 | `1adab84` | 521 | ~76% | ~77% | B- | Baseline (pre-remediation, post-sharing) |
