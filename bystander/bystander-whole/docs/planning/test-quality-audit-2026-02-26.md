# iOS Test Quality Audit — 2026-02-26

> **Ephemeral artifact.** Delete once all issues are resolved. Not a permanent doc.

## Framework

Six dimensions, weighted for mission-critical evidence software:

| Dimension | Weight | What it measures |
|-----------|--------|-----------------|
| **Crypto Fidelity** | Critical | Real crypto ops vs mocked away |
| **Failure Mode Coverage** | Critical | Error paths, silent failures, degradation modes |
| **Mock Realism** | High | Do mocks preserve behavioral contracts, or lie? |
| **Assertion Depth** | High | Byte equality / crypto verification vs "not nil" |
| **State Machine Coverage** | Medium | All transitions including illegal and recovery |
| **Concurrency Correctness** | Medium | Race conditions, lock correctness, ordering |

### Grading

- **A**: Real crypto, real persistence, real error paths. Negative tests prove rejection.
- **B**: Real crypto or real persistence. Most error paths. Minor mock gaps.
- **C**: Heavy mocking but structurally correct. Happy path + some errors. Mock may diverge.
- **D**: Mocks hide real behavior. Major error paths untested. Shallow assertions.
- **F**: Tests verify the mock, not the system.

---

## Current Scores

| Area | Score | Tests | Key strength / Key weakness |
|------|-------|-------|-----------------------------|
| VaultManager | **A** | 22 | Real FFI + Keychain, byte round-trips / minor edge gaps |
| CryptoVaultIntegration | **A** | 23 | Tampered message negative test / no encrypt/decrypt at this level |
| SharingFlowIntegration | **A** | 8 | 2-vault roundtrip, cross-vault isolation / no claim flow integration |
| RecoveryCodeEntry | **A-** | 14 | Real wrong-code crypto test, 10+ error paths / token provider gap |
| ChunkStateStore | **B+** | 28 | Real file I/O, crash survival / corruption + disk-full untested |
| WrappedKeys | **B+** | 7 | Real X25519 keypairs / no unwrap at unit level |
| AppRoute | **A** | 11 | Pure function, zero mocks, truth table / — |
| ContactStore | **B** | 18 | Good CRUD + sync / corrupted keychain silently wipes contacts |
| AuthFlow | **B** | 66 | Real VaultManager + TokenManager / weak concurrency test |
| Onboarding | **B-** | 50 | Good flow coverage / PIN tests hit a no-op, phantom test |
| AddContactVM | **B** | 12 | Good URL/bundle construction / can't verify hash correctness |
| ClaimInvite | **B** | 17 | Good error coverage / server inboxId mismatch untested |
| UploadPipeline | **C+** | 72 | Extensive / **parallel implementation problem** |
| VideoService | **C** | 10 | Good for tested endpoints / half the API surface untested |
| ContactsAPIClient | **C** | 7 | URLProtocol pattern / claimInbox has zero HTTP tests |
| SharedVideosVM | **C-** | 9 | VideoService HTTP tested / ViewModel methods untested |
| TokenProvider | **B-** | 9 | Stampede prevention / keychain failure = permanent auth loss |
| APIClient | **D** | 7 | Signing tested / zero response handling tests |
| NetworkMonitor | **D** | 7 | Mock-only / real NWPathMonitor untested |
| DeviceSigner | **C** | 5 | Indirect coverage / **mock returns wrong signature format** |

**Overall: B-**

---

## Issues

### CRITICAL — Silent evidence loss or security failure

| # | Issue | Location | Impact |
|---|-------|----------|--------|
| **C1** | **Parallel implementation in upload tests.** `simulateUploadResponse()` duplicates `urlSession(_:task:didCompleteWithError:)` logic rather than driving the real delegate. Real delegate retry scheduling, taskMap cleanup, error handling never exercised. | UploadPipelineTests.swift | All 72 upload tests pass while production uploads silently fail if delegate diverges. |
| **C2** | **`submitUploadTask()` token fetch failure = silent evidence loss.** Chunk stays `.persisted` with no retry scheduled. | UploadManager.swift:~580 | Permanently orphaned chunk. |
| **C3** | **Token rotation + keychain write failure = permanent auth loss.** New tokens lost but server already invalidated old refresh token. | TokenProvider.swift | User locked out permanently. |
| **C4** | **MockDeviceSigner returns DER; production returns P1363 (raw r‖s).** | CameraRecordingTests:136 vs DeviceSigner:69 | Mock lies about signature format. |

### HIGH — Significant coverage or realism gap

| # | Issue | Location | Impact |
|---|-------|----------|--------|
| **H1** | **APIClient zero response handling tests.** `perform<T>()` handles 400/401/409/5xx. None tested. | APIClient.swift | Error mapping bugs affect every API call. |
| **H2** | **`claimInbox` endpoint zero HTTP-level tests.** Body, auth, sig, response — all untested at network layer. | ContactsAPIClient.swift | Claim flow is security-critical key exchange. |
| **H3** | **ChunkUploadTask `try?` swallows file-not-found and signing failures.** Malformed request sent silently. | ChunkUploadTask.swift | Evidence uploads with missing hash/sig headers. |
| **H4** | **Server inboxId mismatch in ClaimInviteVM untested.** Credentials stored under server's ID if it differs. | ClaimInviteViewModel:178-183 | Buggy/compromised server redirects claims. |
| **H5** | **Corrupted keychain JSON silently wipes contacts.** `loadContacts()` returns `[]` on decode failure. | ContactStore.swift | All contacts vanish silently. |
| **H6** | **`signRequest` silently swallows signing failures** in ContactsAPIClient and APIClient. Requests proceed unsigned. | ContactsAPIClient:180, APIClient | Security boundary degrades silently. |
| **H7** | **Orphaned server resources on local persistence failure.** API succeeds, `contactStore.addContact()` throws — unreachable inbox on server. | AddContactViewModel.swift | No way to revoke orphaned inbox. |

### MEDIUM — Weakens confidence or masks bugs

| # | Issue | Location | Impact |
|---|-------|----------|--------|
| **M1** | Concurrent refresh guard test weak (asserts >=1, not <5) | AuthFlowTests.swift | Guard could be removed, test passes |
| **M2** | Timing-dependent async tests (`Task.sleep` 500ms) | UploadPipelineTests.swift | Flaky on CI |
| **M3** | `testOnboardingStateSurvisBackground` is phantom test | OnboardingTests.swift | Asserts same property twice, no state change |
| **M4** | AppDependenciesTests has 1 test, header claims more | AppDependenciesTests.swift | Wiring class barely tested |
| **M5** | ChunkStateStore corruption → silent state loss | ChunkStateStore.swift | All pending uploads vanish after partial write |
| **M6** | Multi-chunk video playback untested (all tests use 1 chunk) | SharedVideosTests.swift | Off-by-one in reassembly loop undetectable |
| **M7** | `ChunkProcessor.processSegment()` not directly unit-tested | CameraRecordingTests.swift | Pipeline orchestration only tested indirectly |
| **M8** | Half of VideoService API surface untested | VideoServiceTests.swift | listRecordings, getVideoDetail, downloadChunk, downloadAndDecryptVideo |
| **M9** | SharedVideosViewModel methods untested at unit level | SharedVideosTests.swift | loadVideos, startPlayback, error states |
| **M10** | PIN tests exercise a no-op (`APIPINService.storePin()` is empty) | OnboardingServices.swift | Known D20 deferral |

### LOW

| # | Issue | Location |
|---|-------|----------|
| **L1** | `transitionToNeedsRecovery()` untested | VaultManagerTests |
| **L2** | Real NetworkMonitor untested | NetworkMonitorTests |
| **L3** | No concurrent KeychainManager test | KeychainDataTests |
| **L4** | No test for refresh with nil refresh token | AuthFlowTests |
| **L5** | Keychain protection attrs not programmatically verified in most files | Various |

### Untested Source Files

- `ContactListView.swift` / `ContactListViewModel.swift`
- `OnboardingServices.swift` (production impls, all mocked)
- `Data+Base64URL.swift` (used everywhere, never directly tested)
- View files: LoginView, SignupView, RecoveryCodeView, PermissionsView, PINSetupView, WitnessApp

---

## Fix Priority

### Before M2 validation
1. **C1**: Test real URLSession delegate path or refactor simulate to call real delegate
2. **C2**: Add retry when token fetch fails in submitUploadTask
3. **H1**: APIClient response handling tests
4. **H3**: Replace `try?` in ChunkUploadTask with `try` + explicit error handling

### Before beta
5. **C3**: Handle keychain write failure during token refresh
6. **C4**: Fix MockDeviceSigner to return `.rawRepresentation` (P1363)
7. **H2**: HTTP-level tests for claimInbox
8. **H5/M5**: Corrupted persistence recovery paths

---

## Quantitative Metrics — Baseline (2026-02-26)

### Headline Numbers

| Metric | Value | Notes |
|--------|-------|-------|
| **Source LOC** (non-generated) | 9,993 | 52 files |
| **Test LOC** | 13,971 | 26 files |
| **Test:Source ratio** | 1.40:1 | Healthy (>1.0 target) |
| **Test methods** | 526 | |
| **Total assertions** | 1,236 | |
| **Assertions per test** | 2.35 | Low. Target ≥3.0 for mission-critical. |
| **Source functions** | 311 | 224 public/internal |
| **Mock classes** | 17 | |
| **Real FFI calls in tests** | 360 | Strong crypto fidelity signal |
| **URLProtocol test classes** | 7 | Real HTTP path testing |

### KPI 1: Error Path Coverage

Measures: *What % of error-handling code has a corresponding test?*

| Indicator | Count | Notes |
|-----------|-------|-------|
| `catch` blocks in source | 64 | |
| `catch` blocks with zero test coverage | **30** | See inventory below |
| `try?` (silent swallow) in source | 37 | |
| `try?` with zero test coverage | **14** | |
| `guard…else` in source | 132 | |
| Test names containing error/fail/invalid/etc | 119 | |
| `XCTAssertThrowsError` calls | 22 | |

**Error path coverage: 53%** (34 of 64 catch blocks have some test exercising the error path)

**Silent swallow coverage: 62%** (23 of 37 `try?` have some test for the nil/failure case)

**Target (M2): Error path coverage ≥70%. Silent swallow coverage ≥80%.**
**Target (Beta): Error path coverage ≥85%. Zero untested `try?` in upload/crypto paths.**

#### Untested `catch` blocks (30)

```
AuthViewModel.swift         — logoutLocally (×4), refreshAccessToken (×3)
RecordView.swift            — setupPipeline, wrapKeysForActiveContacts (×3)
CameraManager.swift         — toggleCamera (×2)
DeviceSigner.swift          — loadOrCreateSecureEnclaveKey
ContactStore.swift          — syncPendingContacts, saveContacts (×2)
ClaimInviteViewModel.swift  — claimInvite (×2)
SharedVideosViewModel.swift — loadVideos, startPlayback (×2)
ContactsAPIClient.swift     — signRequest
SharedVideosView.swift      — setupPlayer
VideoPlayerView.swift       — setupPlayer
VideoListViewModel.swift    — loadVideos (×3)
APIClient.swift             — perform<T>
```

#### Untested `try?` locations (14)

```
ClaimInviteViewModel.swift:125   — keychainManager.getData (already-claimed check)
ContactListViewModel.swift:56    — keychainManager.getData (load index)
ContactListViewModel.swift:64    — keychainManager.getData (load credential)
ContactListViewModel.swift:111   — keychainManager.getData (existing index)
ContactListViewModel.swift:120   — keychainManager.setData (save index)
VaultManager.swift:175           — keychainManager.getData (X25519 exists check)
VaultManager.swift:192           — keychainManager.getData (get X25519 pubkey)
TokenManager.swift:57            — keychainManager.get (access token)
TokenManager.swift:61            — keychainManager.get (refresh token)
TokenManager.swift:65            — keychainManager.get (userId)
TokenManager.swift:78            — keychainManager.get (expiry)
TokenManager.swift:89            — keychainManager.get (expiry)
ChunkUploadTask.swift:44         — deviceSigner?.sign (signing failure)
ChunkStateStore.swift:339        — decoder.decode (migration fallback)
```

### KPI 2: Assertion Depth

Measures: *What % of assertions verify meaningful properties vs shallow checks?*

| Assertion type | Count | Quality tier |
|----------------|-------|-------------|
| `XCTAssertEqual` | 643 (52%) | **Strong** — exact value match |
| `XCTAssertTrue/False` | 268 (22%) | **Medium** — boolean property check |
| `XCTAssertNotNil` | 97 (8%) | **Weak** — only proves existence |
| `XCTAssertNil` | 76 (6%) | **Medium** — proves absence |
| `XCTAssertThrowsError` | 22 (2%) | **Strong** — error path verification |
| `XCTAssertGreater*` | 20 (2%) | **Medium** — range check |
| `XCTFail` (in catch/switch) | 90 (7%) | **Strong** — negative path enforcement |
| `XCTAssertNoThrow` | 2 (<1%) | **Weak** — only proves no crash |

**Assertion depth score: 61% strong, 30% medium, 9% weak**

**Target (M2): Weak assertions ≤7%. Review each `XCTAssertNotNil` — can it be `XCTAssertEqual`?**
**Target (Beta): Weak assertions ≤5%.**

### KPI 3: Crypto Fidelity

Measures: *What % of crypto-touching tests use real Rust FFI vs mocks?*

| Indicator | Value |
|-----------|-------|
| Real FFI calls in test files | 360 |
| Mock crypto classes | 1 (MockDeviceSigner) |
| Tests using real CryptoVault | VaultManagerTests, CryptoVaultIntegrationTests, WrappedKeyTests, SharingFlowIntegrationTests, RecoveryCodeEntryTests, AuthViewModelTests, CameraRecordingTests |
| Tests using mocked crypto | CameraRecordingTests (MockDeviceSigner only) |
| Known mock fidelity violation | **1** (C4: DER vs P1363 format mismatch) |

**Crypto fidelity: 95%+** — Nearly all crypto tests use real Rust FFI. One mock format violation.

**Target (M2): Fix C4 (MockDeviceSigner format). 0 known mock fidelity violations.**

### KPI 4: File Coverage

Measures: *What % of source files have any corresponding test?*

| Indicator | Count |
|-----------|-------|
| Source files (non-generated) | 52 |
| Source files with ≥1 test reference | 42 |
| Source files with zero test reference | **10** |

**File coverage: 81%** (42/52)

Untested files:
- `ContactListView.swift` / `ContactListViewModel.swift` — ViewModel has 5 `try?` calls
- `OnboardingServices.swift` — production protocol impls
- `Data+Base64URL.swift` — used in every sharing path
- View files (6) — LoginView, SignupView, RecoveryCodeView, PermissionsView, PINSetupView, WitnessApp

**Target (M2): ≥85% (test ContactListViewModel, Data+Base64URL)**
**Target (Beta): ≥90%**

### KPI 5: Dark Pattern Count

Measures: *How many tests give false confidence?*

| Pattern | Count | Examples |
|---------|-------|---------|
| **Phantom tests** (assertions with no behavior change) | 1 | M3: testOnboardingStateSurvisBackground |
| **Mock format lies** (mock output ≠ production output) | 1 | C4: DER vs P1363 |
| **Parallel implementations** (test reimplements production logic) | 1 | C1: simulateUploadResponse vs real delegate |
| **Overcounted test headers** (header claims tests that don't exist) | 1 | M4: AppDependenciesTests |
| **No-op production code** (test exercises empty method) | 1 | M10: APIPINService.storePin |

**Dark pattern count: 5**

**Target (M2): ≤2 (fix C1, C4, M3)**
**Target (Beta): 0**

### KPI 6: Line Coverage (xcodebuild + xccov)

Measured: `xcodebuild test -enableCodeCoverage YES`, parsed via `xcrun xccov view --report --json`.

#### Headline

| Scope | Coverage | Lines |
|-------|----------|-------|
| **All source** (excl generated) | **38.2%** | 3,779 / 9,888 |
| **View layer** (SwiftUI, 17 files) | **8.9%** | 433 / 4,844 |
| **Logic layer** (non-View, 32 files) | **66.3%** | 3,346 / 5,044 |
| **Critical-path files** (18 files) | **76.7%** | 2,820 / 3,678 |

The 38.2% headline is misleading — 49% of source lines are in SwiftUI views which are inherently 0% in unit tests. The **logic layer at 66.3%** and **critical-path at 76.7%** are the actionable numbers.

#### Distribution (32 logic-layer files)

| Bucket | Count | Files |
|--------|-------|-------|
| **0%** | 2 | CameraManager, ProvenanceBuilder |
| **1–49%** | 5 | OnboardingServices (10%), DeviceSigner (15%), ContactListViewModel (19%), RecordingSession (32%), VideoService (42%) |
| **50–79%** | 5 | APIClient (58%), Protocols (62%), SharedVideosVM (67%), VideoPlayerVM (68%), VideoListVM (71%) |
| **80–99%** | 12 | OnboardingVM→ChunkStateStore (75%–97%) |
| **100%** | 8 | RecoveryCodeEntryVM, Data+Base64URL, TokenProvider, RecoveryCodeFormatter, ChunkUploadTask, ChunkProcessor, PINValidator, WitnessApp |

#### Critical-path files below 80%

| File | Coverage | Lines missed | Audit issue |
|------|----------|-------------|-------------|
| DeviceSigner.swift | **15.2%** | 106/125 | C4, indirect-only testing |
| RecordingSession.swift | **32.4%** | 192/284 | M7, not directly tested |
| VideoService.swift | **42.1%** | 206/356 | M8, half API surface untested |
| APIClient.swift | **58.4%** | 67/161 | H1, zero response handling tests |
| SharedVideosViewModel.swift | **66.7%** | 29/87 | M9, ViewModel methods untested |

**Target (M2): Logic layer ≥75%. Critical-path ≥85%. Zero critical files below 50%.**
**Target (Beta): Logic layer ≥85%. Critical-path ≥90%.**

---

## Summary Scorecard

| # | Metric | Type | Baseline | M2 Target | Beta Target |
|---|--------|------|----------|-----------|-------------|
| | **CRITICAL WEIGHT** | | | | |
| 1 | Crypto fidelity | Qual | **A** (95%+) | A (100%) | A (100%) |
| 2 | Mock format violations | Quant | **1** | 0 | 0 |
| 3 | Error path coverage | Quant | **53%** (34/64) | ≥70% | ≥85% |
| 4 | Silent swallow coverage | Quant | **62%** (23/37) | ≥80% | 100% upload/crypto |
| 5 | Failure mode coverage | Qual | **C+** | B+ | A- |
| 6 | Critical issues open | Quant | **4** | 0 | 0 |
| 7 | High issues open | Quant | **7** | ≤3 | 0 |
| | **HIGH WEIGHT** | | | | |
| 8 | Mock realism | Qual | **B-** | B+ | A- |
| 9 | Dark pattern count | Quant | **5** | ≤2 | 0 |
| 10 | Assertion depth (% strong) | Quant | **61%** | ≥65% | ≥70% |
| 11 | Assertion depth (% weak) | Quant | **9%** | ≤7% | ≤5% |
| 12 | Assertions per test | Quant | **2.35** | ≥2.8 | ≥3.0 |
| | **MEDIUM WEIGHT** | | | | |
| 13 | State machine coverage | Qual | **B+** | A- | A |
| 14 | Concurrency correctness | Qual | **D+** | C+ | B |
| 15 | File coverage (test refs) | Quant | **81%** (42/52) | ≥85% | ≥90% |
| 16 | Test:source LOC ratio | Quant | **1.40:1** | ≥1.4:1 | ≥1.5:1 |
| 17 | Line coverage — logic layer | Quant | **66.3%** | ≥75% | ≥85% |
| 18 | Line coverage — critical path | Quant | **76.7%** | ≥85% | ≥90% |
| 19 | Critical files below 50% | Quant | **4** | 0 | 0 |
| | **COMPOSITE** | | | | |
| 20 | Areas rated A or A- | Quant | **5**/20 | ≥7/20 | ≥10/20 |
| 21 | Areas rated D or below | Quant | **2**/20 | 0/20 | 0/20 |
| 22 | Medium issues open | Quant | **10** | ≤5 | ≤2 |
| 23 | Overall grade | Qual | **B-** | B+ | A- |

### How to re-measure

```bash
# Run tests with coverage
cd witness-validation/ios
xcodebuild test -scheme Witness \
  -destination 'platform=iOS Simulator,name=iPhone 16,OS=18.6' \
  -enableCodeCoverage YES \
  -resultBundlePath /tmp/witness-coverage.xcresult

# Extract coverage report
xcrun xccov view --report --json /tmp/witness-coverage.xcresult | python3 -c "
import json, sys; data = json.load(sys.stdin)
for t in data['targets']:
  for f in t['files']:
    n = f['path'].split('/')[-1]
    if 'Test' not in n and 'Generated' not in f['path'] and f['executableLines'] > 0:
      print(f'{f[\"lineCoverage\"]*100:6.1f}%  {f[\"coveredLines\"]:>5}/{f[\"executableLines\"]:<5}  {n}')
"
```
