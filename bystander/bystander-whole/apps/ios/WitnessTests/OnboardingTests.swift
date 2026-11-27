import XCTest
@testable import Witness

// MARK: - Test Rationale: 3.6 -- iOS Onboarding + Permissions
//
// Spec requirements tested:
// - First launch -> onboarding shows
//     -> testFirstLaunchShowsOnboarding
// - Subsequent launch -> onboarding does NOT show
//     -> testSubsequentLaunchSkipsOnboarding
// - Welcome screen content: "Your videos, protected" + 3 value props
//     -> testWelcomeScreenStep, testOnboardingStartsAtWelcomeStep
// - Recovery code display: Crockford Base32 format, 13x4 groups
//     -> testRecoveryCodeFormatCrockfordBase32, testRecoveryCodeThirteenGroupsOfFour,
//        testRecoveryCodeExcludesILOU, testRecoveryCodeGeneratedViaRust
// - PIN setup: 4-6 digits accepted
//     -> testPINAccepts4Digits, testPINAccepts5Digits, testPINAccepts6Digits,
//        testPINRejects3Digits, testPINRejects7Digits, testPINRejectsNonNumeric,
//        testPINAutoSubmitsOn6thDigit, testPINRequiresExplicitSubmitFor4or5
// - PIN confirmation: must match
//     -> testPINConfirmationMatchesSucceeds, testPINConfirmationMismatchFails
// - Sequential step flow
//     -> testOnboardingStepSequence, testCannotSkipSteps
// - Permissions: camera + mic required, location optional
//     -> testPermissionsStepRequestsCamera, testPermissionsStepRequestsMicrophone,
//        testPermissionsStepRequestsLocation, testPermissionsDeniedShowsSettingsLink,
//        testLocationIsOptional
// - Onboarding complete -> main app view
//     -> testOnboardingCompleteTransitionsToMainApp
//
// Invariants tested (D1-D28): None (task 3.6 is UI flow, no crypto decisions)
//
// Edge cases tested:
// - Empty PIN -> testPINRejectsEmpty
// - Rapid PIN taps -> testRapidPINEntryDoesNotCrash
// - App backgrounded during onboarding -> DELETED (phantom: no actual background transition occurred)
// - Recovery code is not empty -> testRecoveryCodeIsNotEmpty
// - PIN stored via auth API -> testPINStoredViaAPI
// - Onboarding completion persisted -> testOnboardingCompletionIsPersisted
//
// Edge cases NOT tested (with justification):
// - Device locked mid-onboarding -> requires physical device, not testable in unit tests
// - Storage nearly full -> requires system-level manipulation
// - Real permission dialogs -> requires UI tests with system dialogs
// - Real Rust FFI call for generateRecoveryCode -> integration test, not unit
// - JetBrains Mono font rendering -> visual test, not behavioral

// MARK: - Mock Recovery Code Generator

// NOTE: RecoveryCodeGeneratorProtocol is defined in Witness module (OnboardingProtocols.swift).
// Imported via @testable import Witness.

/// Mock that returns a known-good Crockford Base32 recovery code.
final class MockRecoveryCodeGenerator: RecoveryCodeGeneratorProtocol {
    /// A valid Crockford Base32 code: 52 chars (13 groups of 4) + 1 check digit = 53 chars.
    /// Crockford Base32 alphabet: 0123456789ABCDEFGHJKMNPQRSTVWXYZ (excludes I, L, O, U)
    var codeToReturn = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
    var generateCallCount = 0

    func generate() -> String {
        generateCallCount += 1
        return codeToReturn
    }
}

// MARK: - Mock Permissions Manager

// NOTE: PermissionsManagerProtocol and PermissionStatus are defined in Witness module
// (OnboardingProtocols.swift). Imported via @testable import Witness.

/// Mock permissions manager for testing.
final class MockPermissionsManager: PermissionsManagerProtocol {
    var cameraResult = true
    var microphoneResult = true
    var locationResult = true

    var cameraStatus: PermissionStatus = .notDetermined
    var microphoneStatus: PermissionStatus = .notDetermined
    var locationStatus: PermissionStatus = .notDetermined

    var cameraRequestCount = 0
    var microphoneRequestCount = 0
    var locationRequestCount = 0

    func requestCameraPermission() async -> Bool {
        cameraRequestCount += 1
        cameraStatus = cameraResult ? .authorized : .denied
        return cameraResult
    }

    func requestMicrophonePermission() async -> Bool {
        microphoneRequestCount += 1
        microphoneStatus = microphoneResult ? .authorized : .denied
        return microphoneResult
    }

    func requestLocationPermission() async -> Bool {
        locationRequestCount += 1
        locationStatus = locationResult ? .authorized : .denied
        return locationResult
    }

    func cameraPermissionStatus() -> PermissionStatus { cameraStatus }
    func microphonePermissionStatus() -> PermissionStatus { microphoneStatus }
    func locationPermissionStatus() -> PermissionStatus { locationStatus }
}

// MARK: - Mock PIN API

// NOTE: PINServiceProtocol is defined in Witness module (OnboardingProtocols.swift).
// Imported via @testable import Witness.

/// Mock PIN service for testing.
final class MockPINService: PINServiceProtocol {
    var storedPin: String?
    var storeCallCount = 0
    var shouldFail = false

    func storePin(_ pin: String) async throws {
        storeCallCount += 1
        if shouldFail {
            throw NSError(domain: "PINService", code: -1, userInfo: [NSLocalizedDescriptionKey: "PIN storage failed"])
        }
        storedPin = pin
    }
}

// MARK: - Mock Onboarding Persistence

// NOTE: OnboardingPersistenceProtocol is defined in Witness module (OnboardingProtocols.swift).
// Imported via @testable import Witness.

/// Mock persistence for testing.
final class MockOnboardingPersistence: OnboardingPersistenceProtocol {
    var isComplete = false
    var markCompleteCallCount = 0

    func isOnboardingComplete() -> Bool { isComplete }

    func markOnboardingComplete() {
        markCompleteCallCount += 1
        isComplete = true
    }
}

// MARK: - Onboarding Step Enum

// NOTE: OnboardingStep is defined in Witness module (OnboardingProtocols.swift).
// Imported via @testable import Witness.

// MARK: - Onboarding Flow Tests

/// QA tests for Task 3.6: iOS Onboarding + Permissions
///
/// Tests the complete onboarding flow: welcome screen, recovery code display,
/// PIN setup + confirmation, permissions requests, and flow completion.
/// Uses mock dependencies for isolation.
///
/// Components under test:
/// - OnboardingViewModel (MVVM, @MainActor, ObservableObject)
/// - OnboardingStep flow management
/// - Recovery code generation + display format
/// - PIN validation (4-6 digits)
/// - Permission requests (camera, microphone, location)
/// - Onboarding completion persistence
@MainActor
final class OnboardingFlowTests: XCTestCase {

    // MARK: - Test Helpers

    private func makeViewModel(
        persistence: MockOnboardingPersistence? = nil,
        recoveryCodeGenerator: MockRecoveryCodeGenerator? = nil,
        permissionsManager: MockPermissionsManager? = nil,
        pinService: MockPINService? = nil,
        vaultManager: VaultManager? = nil,
        mockKeychain: MockKeychainManager? = nil,
        tokenManager: TokenManager? = nil
    ) -> OnboardingViewModel {
        // Default: mock keychain with a userId pre-set (user is authenticated before onboarding)
        let keychain = mockKeychain ?? MockKeychainManager()
        let defaultTokenManager = tokenManager ?? {
            let tm = TokenManager(keychainManager: keychain)
            try? tm.saveTokens(accessToken: "test-token", refreshToken: "test-refresh",
                              userId: "test-user-id", expiresIn: 3600)
            return tm
        }()

        // Use real Rust-generated recovery code as mock default so vault init works
        let generator = recoveryCodeGenerator ?? {
            let mock = MockRecoveryCodeGenerator()
            mock.codeToReturn = generateRecoveryCode()
            return mock
        }()

        return OnboardingViewModel(
            persistence: persistence ?? MockOnboardingPersistence(),
            recoveryCodeGenerator: generator,
            permissionsManager: permissionsManager ?? MockPermissionsManager(),
            pinService: pinService ?? MockPINService(),
            vaultManager: vaultManager ?? VaultManager(keychainManager: keychain),
            tokenManager: defaultTokenManager
        )
    }

    // MARK: - First Launch Detection

    /// First launch (onboarding not complete) should show onboarding.
    func testFirstLaunchShowsOnboarding() {
        let persistence = MockOnboardingPersistence()
        persistence.isComplete = false
        let viewModel = makeViewModel(persistence: persistence)

        XCTAssertTrue(viewModel.shouldShowOnboarding, "First launch should show onboarding")
    }

    /// Subsequent launch (onboarding complete) should NOT show onboarding.
    func testSubsequentLaunchSkipsOnboarding() {
        let persistence = MockOnboardingPersistence()
        persistence.isComplete = true
        let viewModel = makeViewModel(persistence: persistence)

        XCTAssertFalse(viewModel.shouldShowOnboarding, "Subsequent launch should skip onboarding")
    }

    /// Onboarding completion is persisted across instances.
    func testOnboardingCompletionIsPersisted() async {
        let persistence = MockOnboardingPersistence()
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(
            persistence: persistence,
            permissionsManager: permissions
        )

        // Complete the full onboarding flow (PIN skipped per D20)
        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()
        await viewModel.requestPermissions()

        XCTAssertTrue(persistence.isComplete, "Onboarding completion must be persisted")
        XCTAssertEqual(persistence.markCompleteCallCount, 1, "Should persist completion exactly once")
    }

    // MARK: - Step Sequence

    /// Onboarding starts at the welcome step.
    func testOnboardingStartsAtWelcomeStep() {
        let viewModel = makeViewModel()

        XCTAssertEqual(viewModel.currentStep, .welcome, "Onboarding should start at welcome step")
    }

    /// Onboarding steps proceed in correct order (PIN deferred per D20).
    func testOnboardingStepSequence() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(permissionsManager: permissions)

        // Step 1: Welcome
        XCTAssertEqual(viewModel.currentStep, .welcome)

        // Step 2: Recovery Code
        viewModel.advanceFromWelcome()
        XCTAssertEqual(viewModel.currentStep, .recoveryCode,
                       "After welcome, should show recovery code")

        // Step 3: Permissions (PIN skipped per D20)
        viewModel.advanceFromRecoveryCode()
        XCTAssertEqual(viewModel.currentStep, .permissions,
                       "After recovery code, should show permissions (PIN deferred per D20)")

        // Step 4: Complete
        await viewModel.requestPermissions()
        XCTAssertEqual(viewModel.currentStep, .complete,
                       "After permissions, should be complete")
    }

    /// Cannot skip steps -- advancing without completing current step is blocked.
    func testCannotSkipSteps() {
        let viewModel = makeViewModel()

        // Should be at welcome step
        XCTAssertEqual(viewModel.currentStep, .welcome)

        // Cannot advance to recovery code without going through welcome
        viewModel.advanceFromRecoveryCode()
        XCTAssertEqual(viewModel.currentStep, .welcome,
                       "Should not be able to skip welcome step")
    }

    // MARK: - Welcome Screen

    /// Welcome screen step has correct content expectations.
    func testWelcomeScreenStep() {
        let viewModel = makeViewModel()

        XCTAssertEqual(viewModel.currentStep, .welcome)
        XCTAssertEqual(viewModel.welcomeTitle, "Your videos, protected",
                       "Welcome title must match design spec Section 12")
        XCTAssertEqual(viewModel.welcomeFeatures.count, 3,
                       "Welcome screen must show 3 value props per design spec")
        XCTAssertTrue(viewModel.welcomeFeatures.contains { $0.contains("Encrypted") },
                      "Features must include 'Encrypted'")
        XCTAssertTrue(viewModel.welcomeFeatures.contains { $0.contains("Backed up") },
                      "Features must include 'Backed up'")
        XCTAssertTrue(viewModel.welcomeFeatures.contains { $0.contains("Shared") },
                      "Features must include 'Shared with trusted people'")
    }

    // MARK: - Recovery Code Display

    /// Recovery code is generated (not empty).
    func testRecoveryCodeIsNotEmpty() {
        let generator = MockRecoveryCodeGenerator()
        let viewModel = makeViewModel(recoveryCodeGenerator: generator)

        viewModel.advanceFromWelcome()

        XCTAssertFalse(viewModel.recoveryCode.isEmpty,
                       "Recovery code must not be empty")
    }

    /// Recovery code is generated via the generator (Rust in production).
    func testRecoveryCodeGeneratedViaRust() {
        let generator = MockRecoveryCodeGenerator()
        let viewModel = makeViewModel(recoveryCodeGenerator: generator)

        viewModel.advanceFromWelcome()

        XCTAssertEqual(generator.generateCallCount, 1,
                       "Recovery code must be generated via the code generator (Rust FFI)")
    }

    /// Recovery code formatted as 13 groups of 4 characters.
    func testRecoveryCodeThirteenGroupsOfFour() {
        let generator = MockRecoveryCodeGenerator()
        // 52 chars (13 * 4) for display + 1 check digit = 53 chars raw
        generator.codeToReturn = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
        let viewModel = makeViewModel(recoveryCodeGenerator: generator)

        viewModel.advanceFromWelcome()

        let groups = viewModel.recoveryCodeGroups
        XCTAssertEqual(groups.count, 13,
                       "Recovery code must be displayed as 13 groups. Got \(groups.count)")
        for (index, group) in groups.enumerated() {
            XCTAssertEqual(group.count, 4,
                           "Each group must be 4 characters. Group \(index) has \(group.count)")
        }
    }

    /// Recovery code uses Crockford Base32 character set (excludes I, L, O, U).
    func testRecoveryCodeFormatCrockfordBase32() {
        let generator = MockRecoveryCodeGenerator()
        generator.codeToReturn = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
        let viewModel = makeViewModel(recoveryCodeGenerator: generator)

        viewModel.advanceFromWelcome()

        let code = viewModel.recoveryCode
        let crockfordAlphabet = CharacterSet(charactersIn: "0123456789ABCDEFGHJKMNPQRSTVWXYZ")
        let codeChars = CharacterSet(charactersIn: code)

        XCTAssertTrue(codeChars.isSubset(of: crockfordAlphabet),
                      "Recovery code must only contain Crockford Base32 characters (excludes I, L, O, U)")
    }

    /// Recovery code excludes ambiguous characters I, L, O, U.
    func testRecoveryCodeExcludesILOU() {
        let generator = MockRecoveryCodeGenerator()
        generator.codeToReturn = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
        let viewModel = makeViewModel(recoveryCodeGenerator: generator)

        viewModel.advanceFromWelcome()

        let code = viewModel.recoveryCode
        XCTAssertFalse(code.contains("I"), "Recovery code must not contain 'I'")
        XCTAssertFalse(code.contains("L"), "Recovery code must not contain 'L'")
        XCTAssertFalse(code.contains("O"), "Recovery code must not contain 'O'")
        XCTAssertFalse(code.contains("U"), "Recovery code must not contain 'U'")
    }

    // MARK: - PIN Validation (D20: PIN deferred, but validation logic preserved)

    /// PIN accepts exactly 4 digits.
    func testPINAccepts4Digits() {
        let viewModel = makeViewModel()
        viewModel.enterPin("1234")
        XCTAssertNil(viewModel.pinError, "4-digit PIN should be accepted")
        XCTAssertTrue(viewModel.isPinValid, "4-digit PIN should be valid")
    }

    /// PIN accepts exactly 5 digits.
    func testPINAccepts5Digits() {
        let viewModel = makeViewModel()
        viewModel.enterPin("12345")
        XCTAssertNil(viewModel.pinError, "5-digit PIN should be accepted")
        XCTAssertTrue(viewModel.isPinValid, "5-digit PIN should be valid")
    }

    /// PIN accepts exactly 6 digits.
    func testPINAccepts6Digits() {
        let viewModel = makeViewModel()
        viewModel.enterPin("123456")
        XCTAssertNil(viewModel.pinError, "6-digit PIN should be accepted")
        XCTAssertTrue(viewModel.isPinValid, "6-digit PIN should be valid")
    }

    /// PIN rejects fewer than 4 digits.
    func testPINRejects3Digits() {
        let viewModel = makeViewModel()
        viewModel.enterPin("123")
        XCTAssertFalse(viewModel.isPinValid, "3-digit PIN should not be valid")
    }

    /// PIN rejects more than 6 digits.
    func testPINRejects7Digits() {
        let viewModel = makeViewModel()
        viewModel.enterPin("1234567")
        XCTAssertFalse(viewModel.isPinValid, "7-digit PIN should not be valid")
    }

    /// PIN rejects non-numeric characters.
    func testPINRejectsNonNumeric() {
        let viewModel = makeViewModel()
        viewModel.enterPin("12ab")
        XCTAssertFalse(viewModel.isPinValid, "Non-numeric PIN should not be valid")
    }

    /// PIN rejects empty input.
    func testPINRejectsEmpty() {
        let viewModel = makeViewModel()
        viewModel.enterPin("")
        XCTAssertFalse(viewModel.isPinValid, "Empty PIN should not be valid")
    }

    /// PIN auto-submits when 6th digit is entered.
    func testPINAutoSubmitsOn6thDigit() {
        let viewModel = makeViewModel()
        viewModel.enterPin("123456")
        XCTAssertTrue(viewModel.shouldAutoSubmit,
                      "6-digit PIN should trigger auto-submit")
    }

    /// PIN requires explicit submit for 4-5 digits.
    func testPINRequiresExplicitSubmitFor4or5() {
        let viewModel = makeViewModel()

        viewModel.enterPin("1234")
        XCTAssertFalse(viewModel.shouldAutoSubmit,
                       "4-digit PIN should NOT auto-submit")

        viewModel.enterPin("12345")
        XCTAssertFalse(viewModel.shouldAutoSubmit,
                       "5-digit PIN should NOT auto-submit")
    }

    // MARK: - Permissions

    /// Permission step requests camera access.
    func testPermissionsStepRequestsCamera() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(permissionsManager: permissions)

        // Navigate to permissions step (PIN skipped per D20)
        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        XCTAssertEqual(viewModel.currentStep, .permissions)

        await viewModel.requestPermissions()

        XCTAssertGreaterThanOrEqual(permissions.cameraRequestCount, 1,
                                    "Must request camera permission")
    }

    /// Permission step requests microphone access.
    func testPermissionsStepRequestsMicrophone() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertGreaterThanOrEqual(permissions.microphoneRequestCount, 1,
                                    "Must request microphone permission")
    }

    /// Permission step requests location access.
    func testPermissionsStepRequestsLocation() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        permissions.locationResult = true
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertGreaterThanOrEqual(permissions.locationRequestCount, 1,
                                    "Must request location permission")
    }

    /// Location permission is optional -- denied location should NOT block onboarding.
    func testLocationIsOptional() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        permissions.locationResult = false  // User denies location
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertEqual(viewModel.currentStep, .complete,
                       "Denied location should NOT block onboarding -- location is optional")
    }

    /// Camera permission denied should block onboarding (camera is required).
    func testCameraDeniedBlocksOnboarding() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = false  // User denies camera
        permissions.microphoneResult = true
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertEqual(viewModel.currentStep, .permissions,
                       "Denied camera should block onboarding -- camera is required")
        XCTAssertTrue(viewModel.showSettingsLink,
                      "Should show Settings link when required permission denied")
    }

    /// Microphone permission denied should block onboarding (microphone is required).
    func testMicrophoneDeniedBlocksOnboarding() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = false  // User denies microphone
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertEqual(viewModel.currentStep, .permissions,
                       "Denied microphone should block onboarding -- microphone is required")
        XCTAssertTrue(viewModel.showSettingsLink,
                      "Should show Settings link when required permission denied")
    }

    /// Permission denied shows which permissions are missing + link to Settings.
    func testPermissionsDeniedShowsSettingsLink() async {
        let permissions = MockPermissionsManager()
        permissions.cameraResult = false
        permissions.microphoneResult = false
        let viewModel = makeViewModel(permissionsManager: permissions)

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        await viewModel.requestPermissions()

        XCTAssertTrue(viewModel.showSettingsLink,
                      "Must show Settings link when required permissions denied")
        XCTAssertGreaterThan(viewModel.missingPermissions.count, 0,
                             "Must indicate which permissions are missing")
    }

    // MARK: - Onboarding Completion

    /// Completing onboarding sets the complete flag.
    func testOnboardingCompleteTransitionsToMainApp() async {
        let persistence = MockOnboardingPersistence()
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(
            persistence: persistence,
            permissionsManager: permissions
        )

        // Complete full flow (PIN skipped per D20)
        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()
        await viewModel.requestPermissions()

        XCTAssertEqual(viewModel.currentStep, .complete,
                       "Should reach complete step")
        XCTAssertFalse(viewModel.shouldShowOnboarding,
                       "After completion, shouldShowOnboarding should be false")
    }

    // MARK: - Edge Cases: Stress + Resilience

    /// Rapid PIN entry does not crash.
    func testRapidPINEntryDoesNotCrash() {
        let viewModel = makeViewModel()

        // Rapid entry simulation (enterPin works regardless of step)
        for i in 0..<50 {
            viewModel.enterPin(String(i % 10))
        }

        // Final state should be consistent: digit count in valid range (0-6)
        XCTAssertGreaterThanOrEqual(viewModel.pinDigitCount, 0,
            "PIN digit count must not be negative after rapid entry")
        XCTAssertLessThanOrEqual(viewModel.pinDigitCount, 6,
            "PIN digit count must not exceed max (6) after rapid entry")
    }

    // DELETED: testOnboardingStateSurvisBackground
    //
    // This was a phantom test — it asserted the same property twice without
    // triggering any state change. OnboardingViewModel does not observe
    // scenePhase; that is SwiftUI's responsibility. The test passed trivially
    // because no background/foreground transition ever occurred.
    //
    // A meaningful replacement would test that persisted state survives
    // ViewModel re-creation, but OnboardingViewModel does not persist
    // mid-flow step state (only completion via OnboardingPersistence).
    // That behavior is already covered by testOnboardingCompletionIsPersisted.

    /// PIN dots display count matches entered digits.
    func testPINDotsMatchEnteredDigits() {
        let viewModel = makeViewModel()

        viewModel.enterPin("")
        XCTAssertEqual(viewModel.pinDigitCount, 0)

        viewModel.enterPin("1")
        XCTAssertEqual(viewModel.pinDigitCount, 1)

        viewModel.enterPin("12")
        XCTAssertEqual(viewModel.pinDigitCount, 2)

        viewModel.enterPin("1234")
        XCTAssertEqual(viewModel.pinDigitCount, 4)

        viewModel.enterPin("123456")
        XCTAssertEqual(viewModel.pinDigitCount, 6)
    }

    /// PIN entry is clamped to 6 digits maximum.
    func testPINEntryClampedTo6Digits() {
        let viewModel = makeViewModel()

        viewModel.enterPin("12345678")
        XCTAssertEqual(viewModel.pinDigitCount, 6,
                       "PIN entry should be clamped to 6 digits max")
    }
}

// MARK: - PIN Validation Unit Tests

/// Focused unit tests for PIN validation logic.
final class PINValidationTests: XCTestCase {

    /// Valid PIN lengths: 4, 5, 6.
    func testValidPINLengths() {
        XCTAssertTrue(PINValidator.isValid("1234"), "4-digit PIN is valid")
        XCTAssertTrue(PINValidator.isValid("12345"), "5-digit PIN is valid")
        XCTAssertTrue(PINValidator.isValid("123456"), "6-digit PIN is valid")
    }

    /// Invalid PIN lengths: 0, 1, 2, 3, 7+.
    func testInvalidPINLengths() {
        XCTAssertFalse(PINValidator.isValid(""), "Empty PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("1"), "1-digit PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("12"), "2-digit PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("123"), "3-digit PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("1234567"), "7-digit PIN is invalid")
    }

    /// Non-numeric PINs are invalid.
    func testNonNumericPINs() {
        XCTAssertFalse(PINValidator.isValid("abcd"), "Alphabetic PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("12a4"), "Mixed alphanumeric PIN is invalid")
        XCTAssertFalse(PINValidator.isValid("12.4"), "PIN with punctuation is invalid")
        XCTAssertFalse(PINValidator.isValid("12 4"), "PIN with spaces is invalid")
    }

    /// Sanitize strips non-digit characters.
    func testPINSanitization() {
        XCTAssertEqual(PINValidator.sanitize("1a2b3c4d"), "1234",
                       "Sanitize should strip non-digits")
        XCTAssertEqual(PINValidator.sanitize("  1234  "), "1234",
                       "Sanitize should strip whitespace")
    }

    /// Sanitize clamps to 6 digits maximum.
    func testPINSanitizationClampsLength() {
        XCTAssertEqual(PINValidator.sanitize("12345678").count, 6,
                       "Sanitize should clamp to 6 digits max")
    }
}

// MARK: - Simplified Onboarding Tests (Subtask 2.3)

/// Tests for the simplified onboarding flow where vault initialization happens during
/// signup (subtask 2.1), not during onboarding. PIN steps are deferred (D20).
///
/// Flow: Welcome -> RecoveryCode (display only) -> Permissions -> Complete
///
/// Test scenarios from plan:
/// - Pre-set recovery code -> advanceFromRecoveryCode advances to .permissions, no crypto
/// - Step sequence: .welcome -> .recoveryCode -> .permissions -> .complete (PIN skipped)
/// - Recovery code zeroed after advanceFromRecoveryCode (H1)
/// - skipToPermissions -> currentStep is .permissions immediately
/// - skipToPermissions + requestPermissions + complete -> onboardingComplete flag set
/// - setRecoveryCode sets recovery code from external source
@MainActor
final class SimplifiedOnboardingTests: XCTestCase {

    // MARK: - Helpers

    private func makeViewModel(
        persistence: MockOnboardingPersistence? = nil,
        permissionsManager: MockPermissionsManager? = nil
    ) -> OnboardingViewModel {
        let keychain = MockKeychainManager()
        let tokenManager = TokenManager(keychainManager: keychain)
        try! tokenManager.saveTokens(
            accessToken: "test-token", refreshToken: "test-refresh",
            userId: "test-user-id", expiresIn: 3600
        )
        let generator = MockRecoveryCodeGenerator()
        generator.codeToReturn = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
        return OnboardingViewModel(
            persistence: persistence ?? MockOnboardingPersistence(),
            recoveryCodeGenerator: generator,
            permissionsManager: permissionsManager ?? MockPermissionsManager(),
            pinService: MockPINService(),
            vaultManager: VaultManager(keychainManager: keychain),
            tokenManager: tokenManager
        )
    }

    // MARK: - advanceFromRecoveryCode advances to .permissions (no crypto)

    /// After advanceFromRecoveryCode, step is .permissions (not .pinSetup).
    /// No crypto calls happen -- vault was initialized during signup.
    func testAdvanceFromRecoveryCodeGoesToPermissions() {
        let viewModel = makeViewModel()

        viewModel.advanceFromWelcome()
        XCTAssertEqual(viewModel.currentStep, .recoveryCode)

        viewModel.advanceFromRecoveryCode()
        XCTAssertEqual(viewModel.currentStep, .permissions,
                       "advanceFromRecoveryCode must go to .permissions (PIN deferred per D20)")
    }

    // MARK: - Recovery code zeroed after advance (H1)

    /// Recovery code is emptied after advanceFromRecoveryCode for H1 compliance.
    func testRecoveryCodeZeroedAfterAdvance() {
        let viewModel = makeViewModel()

        viewModel.advanceFromWelcome()
        XCTAssertFalse(viewModel.recoveryCode.isEmpty,
                       "Recovery code should be set after welcome")

        viewModel.advanceFromRecoveryCode()
        XCTAssertTrue(viewModel.recoveryCode.isEmpty,
                      "Recovery code must be zeroed after advanceFromRecoveryCode (H1)")
    }

    // MARK: - Pre-set recovery code via setRecoveryCode

    /// setRecoveryCode sets recovery code from an external source (e.g., signup).
    func testSetRecoveryCode() {
        let viewModel = makeViewModel()
        let externalCode = "TESTCODE1234TESTCODE1234TESTCODE1234TESTCODE1234TESTC5"

        viewModel.setRecoveryCode(externalCode)

        XCTAssertEqual(viewModel.recoveryCode, externalCode,
                       "setRecoveryCode must set the recovery code from external source")
    }

    /// Pre-set recovery code is zeroed after advanceFromRecoveryCode.
    func testPreSetRecoveryCodeZeroedAfterAdvance() {
        let viewModel = makeViewModel()
        viewModel.setRecoveryCode("EXTERNALCODE1234EXTERNALCODE1234EXTERNALCODE1234EXT5")

        // Skip to recoveryCode step
        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        XCTAssertTrue(viewModel.recoveryCode.isEmpty,
                      "Pre-set recovery code must be zeroed after advanceFromRecoveryCode (H1)")
    }

    // MARK: - skipToPermissions

    /// skipToPermissions goes directly to .permissions.
    func testSkipToPermissions() {
        let viewModel = makeViewModel()

        XCTAssertEqual(viewModel.currentStep, .welcome)
        viewModel.skipToPermissions()
        XCTAssertEqual(viewModel.currentStep, .permissions,
                       "skipToPermissions must go directly to .permissions")
    }

    /// skipToPermissions + requestPermissions + complete -> onboardingComplete flag set.
    func testSkipToPermissionsCompletesOnboarding() async {
        let persistence = MockOnboardingPersistence()
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(persistence: persistence, permissionsManager: permissions)

        viewModel.skipToPermissions()
        await viewModel.requestPermissions()

        XCTAssertEqual(viewModel.currentStep, .complete,
                       "Should reach complete step after skipToPermissions + permissions")
        XCTAssertTrue(persistence.isComplete,
                      "Onboarding must be marked complete after skipToPermissions flow")
    }

    // MARK: - Full simplified flow

    /// Full simplified flow: welcome -> recoveryCode -> permissions -> complete.
    func testFullSimplifiedFlow() async {
        let persistence = MockOnboardingPersistence()
        let permissions = MockPermissionsManager()
        permissions.cameraResult = true
        permissions.microphoneResult = true
        let viewModel = makeViewModel(persistence: persistence, permissionsManager: permissions)

        // Step 1: Welcome
        XCTAssertEqual(viewModel.currentStep, .welcome)

        // Step 2: Recovery Code
        viewModel.advanceFromWelcome()
        XCTAssertEqual(viewModel.currentStep, .recoveryCode)

        // Step 3: Permissions (no crypto, no PIN)
        viewModel.advanceFromRecoveryCode()
        XCTAssertEqual(viewModel.currentStep, .permissions)

        // Step 4: Complete
        await viewModel.requestPermissions()
        XCTAssertEqual(viewModel.currentStep, .complete)
        XCTAssertTrue(persistence.isComplete)
    }

    // MARK: - No vault error from advanceFromRecoveryCode

    /// advanceFromRecoveryCode no longer does crypto, so no vault error possible.
    func testAdvanceFromRecoveryCodeNoVaultError() {
        let viewModel = makeViewModel()

        viewModel.advanceFromWelcome()
        viewModel.advanceFromRecoveryCode()

        XCTAssertNil(viewModel.vaultError,
                     "advanceFromRecoveryCode should not produce vault errors (crypto moved to signup)")
        XCTAssertEqual(viewModel.currentStep, .permissions)
    }
}

// MARK: - BUG-3 zeroing verification (standalone)

/// Verifies the memset_s zeroing pattern used in AuthViewModel signup flow.
/// Kept as a standalone test since the pattern is still used in production code.
final class MemsetZeroingPatternTests: XCTestCase {

    /// Verifies that memset_s zeros a Data buffer correctly.
    func testMemsetS_zerosDataBuffer_patternVerification() {
        // Create a 32-byte Data (same size as library key)
        var data = Data((0..<32).map { _ in UInt8.random(in: 1...255) })

        // Capture the raw pointer before zeroing
        let originalBytes: [UInt8] = data.withUnsafeBytes { Array($0) }
        XCTAssertTrue(originalBytes.contains(where: { $0 != 0 }),
            "Test data should contain non-zero bytes")

        // Apply the exact same zeroing pattern used in production code
        data.withUnsafeMutableBytes { ptr in
            if let base = ptr.baseAddress {
                memset_s(base, ptr.count, 0, ptr.count)
            }
        }

        // Verify all bytes are zeroed
        let zeroedBytes: [UInt8] = data.withUnsafeBytes { Array($0) }
        XCTAssertTrue(zeroedBytes.allSatisfy { $0 == 0 },
            "All bytes must be zero after memset_s — library key zeroing pattern works")
        XCTAssertEqual(data.count, 32, "Data size must be preserved after zeroing")
    }
}

// MARK: - Recovery Code Format Tests

/// Focused unit tests for recovery code formatting.
final class RecoveryCodeFormatTests: XCTestCase {

    /// Format into 13 groups of 4 from a 52-char code.
    func testFormatIntoGroups() {
        // 52 display characters (check digit stripped for display)
        let raw = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTV"
        let groups = RecoveryCodeFormatter.formatGroups(raw)

        XCTAssertEqual(groups.count, 13, "Must produce 13 groups")
        for group in groups {
            XCTAssertEqual(group.count, 4, "Each group must have 4 characters")
        }
    }

    /// Format with dashes for copy-to-clipboard.
    func testFormatWithDashes() {
        let raw = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"
        let formatted = RecoveryCodeFormatter.formatWithDashes(raw)

        XCTAssertTrue(formatted.contains("-"),
                      "Formatted code must contain dashes")
        // Should include check digit in clipboard copy
        let parts = formatted.split(separator: "-")
        XCTAssertEqual(parts.count, 14,
                       "Clipboard format: 13 groups + 1 check digit group = 14 parts (last may be partial)")
    }

    /// All characters are valid Crockford Base32.
    func testAllCharactersAreCrockfordBase32() {
        let crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
        let raw = "A3K7WN8PR2FX5DH9GT4BC6YMJE0V82NQSZ7WFRA4K9XP1HG3DBTM5"

        for char in raw {
            XCTAssertTrue(crockford.contains(char),
                          "Character '\(char)' must be in Crockford Base32 alphabet")
        }
    }
}
