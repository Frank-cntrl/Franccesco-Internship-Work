# Spike: Rust Toolchain Validation + Argon2id Memory Ceiling

**Date:** 2026-02-10
**Status:** In Progress
**Branch:** spike/rust-argon2-validation (if needed)
**PRD:** docs/prd/2026-02-09-prototype-prd.md

## Context

Two independent validation tasks that can run in parallel with the R1-R9 platform research:

1. **Workers Argon2id memory ceiling:** We use m=19MB based on OWASP's "lighter" recommendation, not empirical testing. Workers paid plan has 128MB total. We may be able to go higher, making password hashes 2-3x harder to brute-force. Per D5=B password protects zero key material, but API access enables evidence deletion (D16+D20 protect against this, so Argon2id is defense-in-depth).

2. **Rust toolchain + basic compilation:** Before the Rust feasibility spike (SQ1-SQ6), we need the toolchain installed and verified. This also answers the most basic question: can Rust + UniFFI compile for mobile targets at all? If this fails, the full spike is unnecessary.

3. **JDK 21 + Rust installation:** Prerequisites for all development. Fresh Mac, nothing installed.

## Validation Goal

Spike is complete when:
- We know the practical Argon2id memory ceiling on Cloudflare Workers (exact MB value where it OOMs)
- JDK 21 and Rust toolchain are installed with Android/iOS cross-compilation targets
- We can confirm whether a trivial Rust function exposed via UniFFI is callable from Kotlin (Android) and Swift (iOS)

## Approach

### Task 1: Argon2id Memory Ceiling (30 min)
- Deploy a test Worker that runs Argon2id at increasing memory params: 19MB, 32MB, 46MB, 64MB, 96MB
- Use the existing `argon2-wasm-edge` package (same as production code)
- Record: success/failure, execution time, memory usage at each level
- No worktree needed — can test with wrangler directly from existing backend

### Task 2: Install JDK 21 + Rust Toolchain (15-30 min)
- `brew install openjdk@21`
- Install Rust via rustup
- Add targets: aarch64-linux-android, x86_64-linux-android, aarch64-apple-ios, aarch64-apple-ios-sim
- Install cargo-ndk for Android NDK integration
- Verify: `rustc --version`, `cargo --version`, target list

### Task 3: Basic Rust → UniFFI → Mobile Compilation (2-4 hrs)
- Create minimal Rust library with one UniFFI-exposed function (e.g., `fn add(a: u32, b: u32) -> u32`)
- Generate Kotlin and Swift bindings via UniFFI
- Compile for all 4 mobile targets
- Verify bindings are loadable (at minimum, compile succeeds and bindings are generated)
- If time permits: call the function from an Android project

## Progress

[Starting execution]

## Spike Code
**Worktree:** TBD (may not need one for tasks 1-2)
**Branch:** spike/rust-argon2-validation (if needed)
**Prototypes:** N/A
**Variants:** N/A
**Reusable:** Task 2 output (installed toolchain) is permanent. Task 3 code is throwaway.
