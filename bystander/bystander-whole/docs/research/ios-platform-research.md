# iOS Platform Research — Task 0.2a

**Date:** 2026-02-10
**Status:** Research only — no code produced

---

## R1: UniFFI Swift Binding Maturity

**Finding:** UniFFI generates production-quality Swift bindings. It is used in production by Mozilla (Firefox iOS, Firefox Focus) via the `application-services` library. Swift is a first-class target. UniFFI is not yet at 1.0 but Mozilla considers it "developed enough for production use."

Signal does **not** use UniFFI — Signal's `libsignal` uses a custom C FFI bridge with hand-written Swift wrappers. However, Signal's bridge predates UniFFI's maturity, and Mozilla's use at comparable scale validates UniFFI for Witness.

**Key evidence:**
- Mozilla's `application-services` ships UniFFI-generated Swift bindings via `MozillaRustComponents.xcframework.zip` as a Swift Package binary dependency. Firefox iOS consumes this in production. ([mozilla/application-services](https://github.com/mozilla/application-services))
- Swift type mappings are natural: `Vec<u8>` maps to `Data`, records become Swift structs, enums become Swift enums, interfaces become a protocol + concrete class. ([UniFFI Swift overview](https://mozilla.github.io/uniffi-rs/latest/swift/overview.html))
- Async support exists: Rust `async fn` converts to Swift `async`/`await`. Partial Swift 6 support (async code doesn't conform to `Sendable`). ([UniFFI docs](https://mozilla.github.io/uniffi-rs/0.28/futures.html))

**Implications for Witness:**
1. `Vec<u8>` to `Data` mapping is ideal for the chunk encryption pipeline — video segment `Data` from AVFoundation passes directly through UniFFI.
2. Mozilla's XCFramework + SPM pattern is our distribution model.
3. Signal's custom FFI is not a red flag — they predate UniFFI maturity and have extreme performance requirements.

**Risks:** Swift 6 Sendable gap for async code. No 1.0 release (pin versions). Build complexity for XCFramework cross-compilation.

---

## R2: AVFoundation Chunk Pipeline Patterns

**Finding:** iOS 14+ introduced fragmented MPEG-4 output in `AVAssetWriter`. Configure it with `outputFileTypeProfile = .mpeg4AppleHLS` and `preferredOutputSegmentInterval`, and it delivers each segment as a `Data` object via the `didOutputSegmentData` delegate callback. This is a complete, playable MP4 fragment that can be independently encrypted and uploaded.

**Key evidence:**
- WWDC20 Session 10011: [Author fragmented MPEG-4 content with AVAssetWriter](https://developer.apple.com/videos/play/wwdc2020/10011/)
- Delegate: `assetWriter(_:didOutputSegmentData:segmentType:segmentReport:)` delivers `Data` containing raw segment bytes. ([Apple docs](https://developer.apple.com/documentation/avfoundation/avassetwriterdelegate/3546592-assetwriter))
- Known memory leak pre-iOS 16.4: the `Data` object leaked when bridged to Swift. Fixed by Apple. Workaround: implement delegate in Objective-C. ([Nonstrict](https://nonstrict.eu/blog/2023/avassetwriter-leaks-segment-data/))

**Pipeline for Witness:** `AVCaptureSession` → `CMSampleBuffer` → `AVAssetWriter` (fragmented MP4) → `didOutputSegmentData` (`Data`) → UniFFI `encrypt_chunk()` → temp file → `URLSession` background upload.

**Implications:** Direct match to architecture. No raw NAL unit extraction needed. Parity with Android's `MediaMuxer` approach.

**Risks:** Memory leak requires ObjC delegate shim on iOS 15.x. Segment timing is approximate (aligned to sync samples). CMAF profile has known crash issues — use HLS profile instead.

---

## R3: CryptoKit Ed25519 Availability

**Finding:** CryptoKit's `Curve25519.Signing` is **software-only**. The Secure Enclave only supports P-256. This means CryptoKit will not interfere with our Rust-based Ed25519 — we are free to do all Ed25519/X25519 in Rust.

**Key evidence:**
- `Curve25519.Signing.PrivateKey` available iOS 13.0+. ([Apple docs](https://developer.apple.com/documentation/cryptokit/curve25519/signing))
- Secure Enclave limited to P-256. Curve25519 keys cannot be stored in Secure Enclave. ([Apple docs: SecureEnclave](https://developer.apple.com/documentation/cryptokit/secureenclave))

**Critical implication:** D3 says the signing key should be "hardware-bound, non-extractable." On iOS, hardware-bound means Secure Enclave, which means P-256 only. The device key algorithm will differ by platform: P-256 on iOS, Ed25519 on Android. The server must accept both. This is the biggest open architectural question for the iOS spike.

---

## R4: URLSession Background Upload Patterns

**Finding:** `URLSession.background` supports uploads that survive app suspension/termination via the `nsurlsessiond` system daemon. Two hard constraints: **file-based uploads only** (not in-memory `Data`) and **delegate-based APIs only** (no completion handlers).

**Key evidence:**
- File-based only: must use `uploadTask(with:fromFile:)`. ([Apple docs](https://developer.apple.com/documentation/foundation/urlsessionuploadtask))
- System termination: uploads continue via `nsurlsessiond`. App woken via `handleEventsForBackgroundURLSession`. ([Apple Developer Forums](https://developer.apple.com/forums/thread/10239))
- Force-quit: all tasks cancelled with `NSURLErrorCancelled`. ([van der Lee](https://www.avanderlee.com/swift/urlsession-common-pitfalls-with-background-download-upload-tasks/))
- Resumable uploads: iOS 17+ only. ([WWDC23](https://developer.apple.com/videos/play/wwdc2023/10006/))

**Implications:** Pipeline is encrypt → write temp file → background upload → delete temp file on success. Chunk size (6-10s) keeps individual uploads small, reducing cancellation risk. Parity with Android's `WorkManager` approach.

**Risks:** No guaranteed timing. Multipart form data requires writing entire body to file. Need temp file cleanup on app launch.

---

## R5: iOS Keychain Best Practices

**Finding:** Two-tier Keychain protection is needed. Auth tokens use `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (accessible during background uploads). Cache key uses `kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly` (maximum protection, destroyed if passcode removed). All items use `ThisDeviceOnly` to prevent backup extraction.

**Key evidence:**
- Protection class hierarchy documented in [Apple Security Guide](https://support.apple.com/guide/security/keychain-data-protection-secb0694df1a/web)
- `AfterFirstUnlock` recommended for background-accessible items. ([Apple Developer Forums](https://developer.apple.com/forums/thread/674831))
- `WhenPasscodeSet` items destroyed if device passcode removed. ([Apple Security Guide](https://support.apple.com/guide/security/keychain-data-protection-secb0694df1a/web))

**Recommended strategy:**

| Data | Protection Class |
|------|-----------------|
| JWT auth token | `AfterFirstUnlockThisDeviceOnly` |
| Cache key (vault bootstrap) | `WhenPasscodeSetThisDeviceOnly` |
| PIN session token | `WhenUnlockedThisDeviceOnly` |

**Risks:** Passcode removal destroys cache key (correct behavior for security app). Post-reboot uploads fail until first unlock.

---

## R6: Minimum iOS Version Analysis

**Finding: iOS 15+ is validated as the correct floor.** It provides all required APIs, covers ~97%+ of active iOS devices, and drops only devices from 2015 (iPhone 6s) and earlier. iOS 15 supports the same device set as iOS 14 but adds native Swift Concurrency — zero device loss vs iOS 14.

**Key evidence:**
- All required APIs available at iOS 15: AVAssetWriter fragmented MP4 (iOS 14+), CryptoKit Curve25519 (iOS 13+), URLSession background (iOS 7+), Swift Concurrency native (iOS 15+).
- iOS 15.x holds ~2-3% of active devices (January 2026). These are iPhone 6s, 7, SE 1st gen stuck at iOS 15. ([TelemetryDeck](https://telemetrydeck.com/survey/apple/iOS/majorSystemVersions/), [StatCounter](https://gs.statcounter.com/ios-version-market-share/))
- iOS 16 dropped iPhone 7/7 Plus. iOS 17 dropped iPhone 8/8 Plus/X. ([Wikipedia](https://en.wikipedia.org/wiki/IOS_16), [Wikipedia](https://en.wikipedia.org/wiki/IOS_17))
- Android floor (API 28) covers ~98%. iOS 15 floor covers ~97%+. Comparable.

**Recommendation: Do not go to iOS 16+** unless a compelling technical reason emerges during the spike. The iPhone 7 is still used in communities that Witness serves.

---

## Summary: Open Questions for iOS Spike

1. **Device key algorithm on iOS** — Secure Enclave only does P-256. Options: P-256 device key on iOS (simplest), software Ed25519 wrapped by SE P-256, or redefine "hardware-bound."
2. **XCFramework build pipeline** — cross-compilation and packaging setup. Mozilla's `build-xcframework.sh` is the reference.
3. **Objective-C delegate shim** — for AVAssetWriter segment data memory leak on iOS 15.x.
4. **Background upload queue persistence** — track uploaded chunks across app terminations (likely SQLite).
