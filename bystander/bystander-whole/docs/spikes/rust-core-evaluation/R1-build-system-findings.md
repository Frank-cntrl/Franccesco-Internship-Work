# R1: Build System Integration — Research Findings

**Researched:** 2026-02-10
**Question:** How does a Rust mobile library integrate with Gradle (Android) and Xcode (iOS) build systems?
**Informs:** DQ3 (build system complexity), spike question SQ5

---

## Executive Summary

Build system integration for Rust on mobile is a **manageable problem with well-worn paths**, but it is not a "solved" problem in the way that KMP/Gradle is solved. The Android side is more mature than iOS. There are multiple viable approaches for both platforms, but each requires some shell scripting, manual configuration, and awareness of platform-specific quirks. The strongest signal comes from production precedents: Signal, 1Password, and Mozilla all ship Rust to Android and iOS from a single codebase, proving the pipeline works at scale. For a one-person team, the build system adds meaningful but bounded one-time setup cost, with low ongoing maintenance.

**Assessment: Manageable friction, not a red flag.** The build system should not be the deciding factor between Rust and KMP.

---

## 1. Android: Rust + Gradle Integration

### Available Approaches (ranked by relevance to Witness)

#### Option A: Gobley Gradle Plugins (recommended for evaluation)

**What it is:** A set of Gradle plugins (`dev.gobley.cargo` + `dev.gobley.uniffi`) that automate the entire Rust-to-Android build pipeline within Gradle, specifically designed for Kotlin Multiplatform projects using UniFFI.

**How it works:**
- Apply two plugins in `build.gradle.kts`
- The Cargo plugin automatically detects Android NDK version from the `android {}` block
- Reads `abiFilters` to determine target architectures
- Sets environment variables (`ANDROID_HOME`, `CC_<target>`) automatically
- The UniFFI plugin generates Kotlin bindings from the Rust library
- Build triggers cargo compilation as part of normal `./gradlew assembleDebug`

**Maturity:**
- Version 0.3.7 (as of late 2024/early 2025), 305 GitHub stars, 6 contributors, 13 releases
- Active development: bug fixes every 2-3 weeks during 2024
- Pre-1.0 but functional for production use
- Supports Android, Kotlin/JVM, Kotlin/Native, and iOS targets via KMP
- **Risk:** Pre-1.0 means API may change. Small contributor base means bus factor risk.

**Configuration (minimal example):**
```kotlin
plugins {
    id("dev.gobley.cargo") version "0.3.7"
    id("dev.gobley.uniffi") version "0.3.7"
}
```

```toml
# Cargo.toml
[lib]
crate-type = ["cdylib", "staticlib"]

[dependencies]
uniffi = "0.29.4"
```

**Source:** [Gobley Getting Started Tutorial](https://gobley.dev/docs/tutorial/), [Gobley Cargo Plugin](https://gobley.dev/docs/gradle-plugins/cargo/), [Gobley GitHub](https://github.com/gobley/gobley)

#### Option B: cargo-ndk + cargo-ndk-android-gradle (Gradle plugin)

**What it is:** A two-part approach. `cargo-ndk` is a cargo subcommand that handles NDK environment setup. `cargo-ndk-android-gradle` is a Gradle plugin that calls `cargo ndk` during the Gradle build.

**How it works:**
- `cargo-ndk` (CLI tool): 896 GitHub stars, v4.1.2 (August 2025), 23 contributors, actively maintained
- `cargo-ndk-android-gradle` (Gradle plugin): Wraps cargo-ndk calls, adds `buildCargoNdkDebug`/`buildCargoNdkRelease` tasks that run automatically during `assembleDebug`/`assembleRelease`
- NDK path auto-detected from Android Studio installation or `ANDROID_NDK_HOME`

**Key detail:** This does NOT generate UniFFI bindings. It only compiles the Rust library. You'd need a separate step for UniFFI binding generation.

**Maturity:**
- `cargo-ndk` is well-maintained (v4.1.2, Aug 2025)
- The Gradle plugin (`willir/cargo-ndk-android-gradle`) is less actively maintained
- NDK minimum: r19c, tested through current NDK versions
- No known major breakage with recent NDK updates

**Source:** [cargo-ndk GitHub](https://github.com/bbqsrc/cargo-ndk), [cargo-ndk-android-gradle GitHub](https://github.com/willir/cargo-ndk-android-gradle)

#### Option C: Mozilla rust-android-gradle

**What it is:** Mozilla's own Gradle plugin for building Rust libraries for Android. Used internally by Mozilla's application-services.

**How it works:**
- Configures `module`, `libname`, and `targets` in Gradle
- Compiled libraries are automatically added to `jniLibs` source sets
- Supports NDK 19+ with prebuilt toolchains

**Maturity:** v0.9.6, 143 commits, 52 open issues, 14 PRs. Maintained but with a backlog.

**Source:** [mozilla/rust-android-gradle GitHub](https://github.com/mozilla/rust-android-gradle)

#### Option D: Custom Gradle Task (manual)

**What it is:** Write a custom Gradle `Exec` task that runs `cargo ndk build`, then copy `.so` files to `app/src/main/jniLibs/<abi>/`.

**Advantages:** Full control, no plugin dependency, easy to understand.
**Disadvantages:** More boilerplate, manual UniFFI step.

**This is what Signal does** — they use custom build scripts rather than off-the-shelf Gradle plugins.

**Source:** [Integrating Rust in Android (LogRocket)](https://blog.logrocket.com/integrating-rust-module-android-app/)

### Android Summary

| Approach | UniFFI built-in? | Maintenance | Maturity | Best for |
|----------|-----------------|-------------|----------|----------|
| Gobley | Yes | Active (pre-1.0) | Beta | KMP projects, lowest friction |
| cargo-ndk + plugin | No | Good (CLI), OK (plugin) | Stable | JNI-only projects |
| Mozilla plugin | No | Maintained w/ backlog | Stable | Mozilla ecosystem |
| Custom task | No | Self-maintained | N/A | Full control, Signal-like |

**For Witness:** Gobley is the most promising because it handles both Cargo builds AND UniFFI binding generation in Gradle. If Gobley's pre-1.0 status proves problematic during the spike, fall back to cargo-ndk CLI + custom Gradle task + manual UniFFI step.

---

## 2. iOS: Rust + Xcode Integration

### The Standard Approach (2025-2026)

There is no single Gradle-like plugin for iOS. The standard approach is a **shell script that:**

1. Compiles Rust for multiple iOS targets via `cargo build --target <triple>`
2. Generates Swift bindings via `uniffi-bindgen`
3. Packages everything into an XCFramework via `xcodebuild -create-xcframework`
4. The XCFramework is added to the Xcode project

### Required Build Targets

| Target | Purpose |
|--------|---------|
| `aarch64-apple-ios` | Physical devices (arm64) |
| `aarch64-apple-ios-sim` | Apple Silicon simulators |
| `x86_64-apple-ios` | Intel Mac simulators (optional, declining relevance) |

All targets are added via `rustup target add <target>`.

### XCFramework Generation

An XCFramework is Apple's bundle format for multi-architecture libraries. It replaces the older "fat binary" approach (lipo) and is the **current standard** for distributing native libraries to Xcode.

**Generation steps (from Mozilla's build-xcframework.sh and Ferrostar's CI):**

```bash
# 1. Build for each target
cargo build --lib --release --target aarch64-apple-ios
cargo build --lib --release --target aarch64-apple-ios-sim

# 2. Generate UniFFI Swift bindings
cargo run --bin uniffi-bindgen generate --library target/.../libwitness_crypto.a --language swift --out-dir bindings/

# 3. Rename modulemap (CRITICAL — must be module.modulemap)
mv bindings/witnessFFI.modulemap bindings/module.modulemap

# 4. Create XCFramework
xcodebuild -create-xcframework \
  -library target/aarch64-apple-ios/release/libwitness_crypto.a \
  -headers bindings/ \
  -library target/aarch64-apple-ios-sim/release/libwitness_crypto.a \
  -headers bindings/ \
  -output WitnessCrypto.xcframework
```

### Available Automation Tools

#### cargo xcframework (Cargo plugin)
- Creates XCFrameworks directly from Cargo
- Configured via `[package.metadata.xcframework]` in Cargo.toml
- **WARNING:** The README states "This has not yet been thoroughly tested. Use at your own risk."
- 16 GitHub stars, 64 commits. Small project.
- **Not recommended** due to immaturity and warning.

**Source:** [xcframework crate](https://crates.io/crates/xcframework), [GitHub](https://github.com/human-solutions/xcframework)

#### cargo-xcode
- Generates Xcode project files from Cargo.toml
- Supports Universal Binaries and cross-compilation for iOS/tvOS/macOS/watchOS
- v1.11.0

**Source:** [cargo-xcode crate](https://crates.io/crates/cargo-xcode)

#### Custom shell script (recommended)
- This is what **Signal**, **Mozilla**, and **Ferrostar** all use
- ~50-80 lines of bash
- Full control over the build process
- Easily integrated as an Xcode "Run Script" build phase or run manually before Xcode builds

### iOS-Specific Pain Points

1. **modulemap naming:** The file MUST be named `module.modulemap`. UniFFI generates it with a different name. Missing this causes silent failures. One developer reported 1.5 weeks debugging this single issue.

2. **Simulator architecture complexity:** Apple Silicon Macs run simulators on arm64 (same as devices), requiring the separate `aarch64-apple-ios-sim` target. If you also need Intel simulator support, you must use `lipo` to create a fat binary combining x86_64 and arm64-sim before creating the XCFramework.

3. **No official Xcode build phase integration:** Ferrostar explicitly chose a standalone script over an Xcode build phase due to "overall flakiness of the Xcode build process" causing recursive/infinite build loops.

4. **Swift Package Manager integration is tricky:** SPM binary targets require checksums that can only be computed after the build completes (chicken-and-egg). SPM sometimes fails to see C headers in bundled XCFrameworks. Ferrostar and Mozilla both had to work around SPM quirks.

5. **Build size:** A Rust library adds ~32MB to the project by default. Release builds with `strip` and `opt-level = "s"` reduce this significantly.

6. **No vetting tooling:** There is no tool to validate whether an XCFramework is correctly formed. Errors surface as opaque build failures in Xcode.

**Sources:** [Setting up UniFFI for iOS](https://codethoughts.io/posts/2024-06-24-setting-up-uniffi-for-ios-simulators-and-watchos/), [Multiplatform Rust on iOS (Tjeerd)](https://mobilesystemdesign.substack.com/p/multiplatform-with-rust-on-ios-2c4), [Ferrostar iOS Packaging](https://stadiamaps.com/news/ferrostar-building-a-cross-platform-navigation-sdk-in-rust-part-2/), [Rust XCFramework issue #79408](https://github.com/rust-lang/rust/issues/79408), [Mozilla Swift Package Manager design](https://mozilla.github.io/application-services/book/design/swift-package-manager.html)

### iOS Integration via Gobley (alternative path)

If using Gobley with a KMP project that targets iOS, Gobley claims to handle iOS builds by reading Xcode environment variables and automatically determining build variants. The Cargo plugin documentation states: "Gobley will read environment variables set by Xcode and automatically determine the value for nativeVariant."

**However:** Gobley's iOS support is less well-documented than its Android support. The initial GitHub README extraction listed supported platforms as "Android, Kotlin/JVM, and Kotlin/Native" — iOS support may be implicit through Kotlin/Native's iOS backend. This needs spike validation.

**Source:** [Gobley Cargo Plugin docs](https://gobley.dev/docs/gradle-plugins/cargo/)

---

## 3. CI Pipeline: Single Rust Source to Both Platforms

### What the Pipeline Looks Like

Both platforms can build from a single Rust source. A typical GitHub Actions pipeline:

**Android job (runs on ubuntu-latest):**
1. Install Rust toolchain + Android targets (`rustup target add aarch64-linux-android x86_64-linux-android`)
2. Install cargo-ndk
3. Set `ANDROID_NDK_HOME`
4. Run `cargo ndk -t arm64-v8a -t x86_64 build --release`
5. Run UniFFI bindgen for Kotlin
6. Gradle build + test

**iOS job (runs on macos-latest):**
1. Install Rust toolchain + iOS targets (`rustup target add aarch64-apple-ios aarch64-apple-ios-sim`)
2. Run `cargo build --release` for each iOS target
3. Run UniFFI bindgen for Swift
4. Create XCFramework
5. Xcode build + test

**Key insight:** The Android and iOS jobs can run in parallel since they share the same Rust source but have different target triples.

### Available CI Tools

- **taiki-e/setup-cross-toolchain-action:** GitHub Action for easy cross-compilation toolchain setup
- **cross:** Docker-based cross-compilation tool (useful for Android on Linux CI runners)
- Standard `rustup target add` works for all needed targets on macOS runners

### Example Projects with CI

- [uniffi-rs-fullstack-examples](https://github.com/imWildCat/uniffi-rs-fullstack-examples): Demonstrates CI for Android + iOS from Rust, includes GitHub Actions workflows
- [rust-ios-android](https://github.com/kennytm/rust-ios-android): Example project for building a library for iOS + Android in Rust
- [rust-cross-platform-mobile](https://github.com/xajik/rust-cross-platform-mobile): Cross-platform mobile solution with shell script automation

### Production CI References

- **Mozilla application-services:** Uses `build-xcframework.sh` for iOS, Gradle plugins for Android, both from the same Rust codebase. Supports CI builds across multiple megazord variants.
- **Signal libsignal:** Publishes prebuilt binaries to Maven Central (Android) and provides CocoaPods integration (iOS). CI builds all platform artifacts from the Rust source.
- **1Password:** Deploys Rust to Android, iOS, macOS, Windows, and WASM from a single core. Uses custom TypeShare tool for FFI type generation.

**Sources:** [Cross-compiling Rust in GitHub Actions](https://blog.urth.org/2023/03/05/cross-compiling-rust-projects-in-github-actions/), [Cross-platform Rust CI/CD pipeline](https://ahmedjama.com/blog/2025/12/cross-platform-rust-pipeline-github-actions/), [uniffi-rs-fullstack-examples](https://github.com/imWildCat/uniffi-rs-fullstack-examples)

---

## 4. Practical Complexity: Rust+UniFFI vs KMP/Gradle-Only

### KMP/Gradle-Only Complexity

KMP is NOT zero build complexity. Key pain points documented by the community:

- **iOS build times:** KMP iOS builds were notoriously slow. Some developers reported 20+ minute builds before optimization, reducible to <2 minutes with configuration tuning (memory settings, architecture filtering, static vs dynamic frameworks).
- **Memory requirements:** KMP iOS builds are memory-intensive. `org.gradle.jvmargs=-Xmx6g` is commonly needed.
- **Gradle configuration complexity:** Managing dependencies and build configurations for multiple targets in KMP is "a significant step up from standard Android development."
- **Xcode integration still required:** KMP still needs Xcode to build the iOS app. The KMP shared module is consumed as a framework in Xcode.

**Sources:** [KMP iOS Build Fix (20min to fast)](https://medium.com/@houssembababendermel/how-i-fixed-my-kmp-ios-build-from-20-minute-builds-to-lightning-fast-c4f0f5c102b0), [Touchlab: Build Only What You Need](https://touchlab.co/touchlab-build-only-what-you-need), [KMP Scalability Challenges](https://proandroiddev.com/kotlin-multiplatform-scalability-challenges-on-a-large-project-b3140e12da9d)

### Rust+UniFFI Additional Complexity Over KMP

| Dimension | KMP | Rust+UniFFI | Delta |
|-----------|-----|-------------|-------|
| Android build integration | Native Gradle | Gradle plugin (Gobley) or custom task + cargo-ndk | +1 plugin or +20 lines Gradle |
| iOS build integration | KMP framework via Gradle | Shell script (~60-80 lines) + XCFramework | +1 script |
| Binding generation | Automatic (KMP compiler) | UniFFI (automatic or manual step) | Comparable with Gobley |
| Toolchain setup | JDK + Kotlin | JDK + Kotlin + Rust + cargo-ndk | +Rust toolchain |
| CI pipeline | Gradle tasks | Gradle + shell script | +1 CI step for iOS |
| Build time (incremental) | KMP iOS: slow (historically) | Rust incremental: typically <30s for code changes | Comparable or Rust faster |
| Debugging across boundary | Kotlin only | Rust + Kotlin/Swift + FFI layer | Harder |
| # of things that can break | Gradle + Kotlin compiler + KMP plugin | Gradle + Rust compiler + NDK + cargo-ndk + UniFFI + XCFramework | More moving parts |

### Honest Assessment of Additional Moving Parts

Rust+UniFFI adds:
1. **Rust toolchain** (managed by rustup, generally stable)
2. **cargo-ndk** or equivalent (well-maintained, v4.1.2)
3. **UniFFI** (Mozilla-maintained, v0.29+, active development)
4. **iOS build script** (~60-80 lines of bash)
5. **XCFramework generation** (standard Apple tooling, but quirky)

KMP has its own complexity:
1. KMP Gradle plugin (JetBrains-maintained, rapid changes)
2. Kotlin/Native compiler (historically slow, improving)
3. iOS framework generation (via KMP, also quirky)
4. CryptoKit Swift wrapper (~50-100 lines per KMP spike findings)
5. expect/actual declarations for platform crypto

**Net:** Rust adds approximately 1-2 additional tools and one shell script over KMP. But KMP has its own build complexity pain that is well-documented. Neither path is zero-friction.

---

## 5. Production Precedents

### Signal (libsignal)
- **Architecture:** Rust core, custom JNI bindings for Java/Android, custom Swift bindings for iOS
- **Build system:** Custom build scripts (NOT off-the-shelf plugins). Uses Rust nightly. Requires Clang, CMake, Make, protoc, Python 3.9+.
- **FFI:** Custom codegen via `cbindgen` + Python scripts. They do NOT use UniFFI.
- **Why custom:** Signal's FFI needs are complex (async, callbacks, complex type hierarchies). UniFFI likely couldn't handle their full surface area.
- **Relevance:** Signal's crypto surface is much larger than Witness's. Witness needs ~5 functions exposed (AES-GCM, HKDF, Ed25519, X25519, chunk packaging). UniFFI can handle this.

**Source:** [signalapp/libsignal GitHub](https://github.com/signalapp/libsignal)

### 1Password
- **Architecture:** Rust "headless app" (~63% of codebase), thin native UI layers
- **FFI:** Custom TypeShare tool for type sharing. Uses Neon for Node.js bridge.
- **Libraries:** ring, Tokio, Hyper/Reqwest
- **Scale:** Ships to Android, iOS, macOS, Windows, Linux, browser extensions, WASM
- **Relevance:** Proves Rust-to-mobile works at massive scale. But 1Password has a large team with dedicated "Core Platform squad." Not directly comparable to 1-person team.

**Source:** [Rust in Production: 1Password (Serokell)](https://serokell.io/blog/rust-in-production-1password), [1Password 8: The Story So Far](https://blog.1password.com/1password-8-the-story-so-far/)

### Mozilla application-services
- **Architecture:** "Megazord" pattern — all Rust components compiled into single .so (Android) or .xcframework (iOS)
- **Android:** Individual component AARs depend on shared megazord AAR
- **iOS:** `build-xcframework.sh` script (~200 lines) builds for 3 iOS targets, generates UniFFI Swift bindings, creates XCFramework
- **Uses UniFFI:** Yes, Mozilla created UniFFI specifically for this use case
- **Relevance:** Closest architectural precedent for a UniFFI-based Rust mobile library. Their build scripts are public and well-documented.

**Source:** [Mozilla Megazords](https://mozilla.github.io/application-services/book/design/megazords.html), [build-xcframework.sh](https://github.com/mozilla/application-services/blob/main/megazords/ios-rust/build-xcframework.sh), [Swift Package Manager design](https://mozilla.github.io/application-services/book/design/swift-package-manager.html)

### Ferrostar (cross-platform navigation SDK)
- **Architecture:** Rust core, UniFFI bindings to Swift and Kotlin
- **iOS:** Custom shell script, publishes XCFramework via GitHub releases with SPM integration
- **Pain points:** SPM binary target checksums (chicken-and-egg), Xcode build phase flakiness
- **Lesson:** "Simple, reliable shell script" preferred over Xcode build phase integration

**Source:** [Ferrostar iOS Packaging](https://stadiamaps.com/news/ferrostar-building-a-cross-platform-navigation-sdk-in-rust-part-2/)

---

## 6. Known Risks and Mitigations

### Risk: NDK version updates break cargo-ndk
- **Evidence:** No major breakage reported in cargo-ndk issues for NDK r25-r27. The tool has evolved from v0.x to v4.1.2 through NDK changes.
- **Mitigation:** Pin NDK version in CI and `local.properties`. cargo-ndk auto-detects NDK.
- **Assessment:** Low risk.

### Risk: Xcode version updates break XCFramework generation
- **Evidence:** Mozilla acknowledges "building the xcframework by hand...does risk diverging from the expected format if Apple changes the details of xcframeworks in future Xcode releases."
- **Mitigation:** XCFramework is an Apple-standard format unlikely to change fundamentally. Apple's `xcodebuild -create-xcframework` command is the official generation tool.
- **Assessment:** Low-medium risk. XCFramework is Apple's investment direction.

### Risk: UniFFI has a breaking change or becomes unmaintained
- **Evidence:** UniFFI is maintained by Mozilla, used in Firefox components. Latest version 0.30.0. Still pre-1.0.
- **Mitigation:** UniFFI's generated code is simple wrapper functions. If UniFFI dies, manual JNI + C interop are well-understood fallback paths. The Rust core doesn't change.
- **Assessment:** Low risk (Mozilla depends on it).

### Risk: Gobley Gradle plugin is too immature
- **Evidence:** Pre-1.0, 6 contributors, small community.
- **Mitigation:** Gobley is a convenience layer. Fall back to cargo-ndk CLI + custom Gradle task + manual UniFFI step. This is more boilerplate but fully self-controlled.
- **Assessment:** Medium risk, but recoverable.

### Risk: Build complexity compounds for solo developer
- **Evidence:** Multiple expert sources note that Rust mobile examples are "outdated and incomplete" and that "getting Rust to work on mobile isn't as easy as 'just pressing build.'"
- **Mitigation:** (1) The spike will validate the exact build steps before committing to this path. (2) Once set up, the build is reproducible and scriptable. (3) AI agents handle boilerplate well. (4) Signal, Mozilla, Ferrostar all provide open-source reference implementations.
- **Assessment:** Medium risk for initial setup, low risk for ongoing maintenance.

---

## 7. Assessment: Solved Problem, Manageable Friction, or Red Flag?

**Verdict: Manageable friction.**

Breaking it down:

- **Android build integration: Solved.** Multiple well-maintained paths (Gobley, cargo-ndk, Mozilla plugin, custom task). All integrate with Gradle's build lifecycle. No major NDK compatibility issues reported.

- **iOS build integration: Mostly solved, with quirks.** XCFramework generation works and is the standard approach. But it requires a shell script, has non-obvious gotchas (modulemap naming, simulator architecture), and Xcode integration is flaky enough that production teams prefer standalone scripts.

- **CI pipeline: Solved.** Both platforms build from a single Rust source. GitHub Actions works. Android on Linux runners, iOS on macOS runners, running in parallel.

- **Ongoing maintenance: Low.** Once the build pipeline is set up and validated, it doesn't need frequent attention. NDK and Xcode updates have not historically broken the Rust build path.

- **Compared to KMP:** Rust+UniFFI adds ~1-2 tools and one shell script. KMP has its own build complexity (slow iOS builds, memory-hungry Gradle, KMP plugin quirks). The delta is real but not large.

### What this means for the spike (SQ5)

The spike should:
1. Test Gobley first for the Android path (lowest friction if it works)
2. Have cargo-ndk + custom Gradle task as fallback
3. Use a shell script for iOS XCFramework generation (this is the standard, proven approach)
4. Document all steps for reproducibility
5. Measure clean build time and incremental build time
6. Test on both real device and simulator targets

### What this means for the platform decision

The build system should NOT be a deciding factor between Rust and KMP. Both have build complexity. Rust's is different in character (more tools, shell script for iOS) but comparable in magnitude. The platform decision should rest on the crypto/security advantages (key zeroing, ring library, audit story) and the team's development velocity with each language.

---

## Sources

### Tools and Plugins
- [cargo-ndk GitHub](https://github.com/bbqsrc/cargo-ndk) — v4.1.2, 896 stars, actively maintained
- [cargo-ndk-android-gradle GitHub](https://github.com/willir/cargo-ndk-android-gradle) — Gradle plugin wrapping cargo-ndk
- [Gobley](https://gobley.dev/) — Rust-KMP Gradle plugins, v0.3.7, 305 stars
- [Gobley GitHub](https://github.com/gobley/gobley) — Source and releases
- [Mozilla rust-android-gradle](https://github.com/mozilla/rust-android-gradle) — v0.9.6
- [xcframework crate](https://crates.io/crates/xcframework) — Cargo plugin (experimental)
- [cargo-xcode crate](https://crates.io/crates/cargo-xcode) — v1.11.0

### Official Documentation
- [UniFFI Gradle Integration](https://mozilla.github.io/uniffi-rs/latest/kotlin/gradle.html) — Mozilla's official guide
- [Mozilla Megazords Design](https://mozilla.github.io/application-services/book/design/megazords.html)
- [Mozilla Swift Package Manager Design](https://mozilla.github.io/application-services/book/design/swift-package-manager.html)
- [Mozilla build-xcframework.sh](https://github.com/mozilla/application-services/blob/main/megazords/ios-rust/build-xcframework.sh)

### Production Precedents
- [signalapp/libsignal GitHub](https://github.com/signalapp/libsignal) — Signal's Rust crypto library
- [Rust in Production: 1Password](https://serokell.io/blog/rust-in-production-1password) — 1Password's Rust architecture
- [1Password 8: The Story So Far](https://blog.1password.com/1password-8-the-story-so-far/) — Build approach overview
- [Ferrostar iOS Packaging](https://stadiamaps.com/news/ferrostar-building-a-cross-platform-navigation-sdk-in-rust-part-2/) — Rust SDK iOS distribution

### Tutorials and Guides
- [Multiplatform Rust on iOS (Tjeerd in 't Veen)](https://mobilesystemdesign.substack.com/p/multiplatform-with-rust-on-ios-2c4)
- [Setting up UniFFI for iOS, Simulators, and watchOS](https://codethoughts.io/posts/2024-06-24-setting-up-uniffi-for-ios-simulators-and-watchos/)
- [Rust in Android Development: Kotlin Integration 2025](https://markaicode.com/rust-kotlin-integration-2025/)
- [Rust+Kotlin Multiplatform (yoo.be)](https://yoo.be/rust-kotlin-multiplatform/)
- [Rust for Mobile: Strategic Addition](https://mobilesystemdesign.substack.com/p/rust-for-mobile-the-strategic-addition)

### Build Complexity Comparisons
- [KMP iOS Build Fix](https://medium.com/@houssembababendermel/how-i-fixed-my-kmp-ios-build-from-20-minute-builds-to-lightning-fast-c4f0f5c102b0) — KMP's own iOS build pain
- [KMP Scalability Challenges](https://proandroiddev.com/kotlin-multiplatform-scalability-challenges-on-a-large-project-b3140e12da9d)
- [Touchlab: Build Only What You Need](https://touchlab.co/touchlab-build-only-what-you-need)
- [Cross-platform Rust CI/CD pipeline](https://ahmedjama.com/blog/2025/12/cross-platform-rust-pipeline-github-actions/)

### Example Projects
- [uniffi-rs-fullstack-examples](https://github.com/imWildCat/uniffi-rs-fullstack-examples) — Rust for Android+iOS with CI
- [rust-ios-android](https://github.com/kennytm/rust-ios-android) — Example cross-platform Rust library
- [rust-cross-platform-mobile](https://github.com/xajik/rust-cross-platform-mobile) — Cross-platform mobile with Rust
