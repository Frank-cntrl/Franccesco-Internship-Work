## Test Rationale: 3.1 -- Xcode project + xcframework integration

**Spec requirements tested:**
- Xcode project builds -> testCryptoVaultConstruction (compile-time) + testAllExpectedFreeFunctionsExist
- Swift can import and use CryptoVault -> testCryptoVaultConstruction, testWitnessCoreFFIModuleImportable
- Basic vault operations work from Swift -> testGenerateSigningKeypair, testSignMessage, testGenerateX25519Keypair, testGenerateRecoveryCode, testDataRoundTripThroughFFI

**Invariants tested (D24):**
- D24 (Rust shared crypto core via UniFFI) -> testCryptoVaultConstruction: CryptoVault constructible from Swift
- D24 -> testDataRoundTripThroughFFI: Vec<u8>/Data round-trip verified via sign+verify
- D24 -> testLargeDataThroughFFI: 256KB data passes through FFI without truncation
- D24 -> testEmptyDataThroughFFI: empty data passes through FFI correctly
- D24 -> testErrorPropagationAcrossFFI: WitnessError maps to Swift throwable
- D24 -> testSigningAlgorithmEnumAvailable: UniFFI enum types available (including P256 for D29)

**Edge cases tested:**
- Empty input -> testValidateRecoveryCodeRejectsEmpty, testEmptyDataThroughFFI
- Garbage input -> testValidateRecoveryCodeRejectsGarbage, testInitializeFromRecoveryWithBadDataFails
- Large data -> testLargeDataThroughFFI (256KB)
- Missing state (no keypair) -> testSignWithoutKeypairFails, testGenerateVideoKeyRequiresInitialization
- Multiple instances -> testMultipleVaultInstancesAreIndependent
- Error types across FFI -> testErrorPropagationAcrossFFI, testWitnessErrorTypeAvailable
- Tampered data -> testTamperedMessageFailsVerification
- Deployment target -> testMinimumDeploymentTarget

**Edge cases NOT tested (with justification):**
- Camera pipeline -> Not in scope for 3.1 (that's 3.3)
- Network operations -> Not in scope for 3.1 (that's 3.4)
- Keychain storage -> Not in scope for 3.1 (that's 3.2)
- Physical device behavior -> Simulator tests only; device testing is Phase 3 verification
- Concurrent FFI calls -> Rust vault uses Mutex internally; concurrency safety is tested in Rust tests
- Memory pressure -> Platform-level concern, not testable at unit level
- App lifecycle (background/foreground) -> Not relevant to xcframework linking
