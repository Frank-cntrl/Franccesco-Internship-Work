import Foundation
import os.log
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "Onboarding")

/// View model for the onboarding flow (Task 3.6).
///
/// MVVM pattern with @MainActor for UI safety.
/// Manages: welcome screen, recovery code display,
/// permission requests, and flow completion.
///
/// Design spec: Section 12 — Permissions & Onboarding (J0)
/// Sequence: Welcome -> RecoveryCode -> Permissions -> Complete (PIN deferred per D20)
///
/// Dependencies are injected via protocols for testability.
@MainActor
final class OnboardingViewModel: ObservableObject {

    // MARK: - Published State

    /// Current step in the onboarding flow.
    @Published var currentStep: OnboardingStep = .welcome

    /// PIN error message (nil if no error).
    @Published var pinError: String?

    /// Whether to show a link to Settings (when required permissions denied).
    @Published var showSettingsLink = false

    /// List of missing required permissions.
    @Published var missingPermissions: [String] = []

    /// Error message from vault initialization failure.
    @Published var vaultError: String?

    // MARK: - Welcome Screen Content (Section 12)

    /// Welcome screen title per design spec.
    let welcomeTitle = "Your videos, protected"

    /// Welcome screen feature bullets per design spec Section 12.
    let welcomeFeatures: [String] = [
        "Encrypted",
        "Backed up",
        "Shared with trusted people"
    ]

    // MARK: - Recovery Code State

    /// Raw recovery code string (Crockford Base32).
    private(set) var recoveryCode: String = ""

    /// Recovery code formatted as 13 groups of 4 characters for display.
    var recoveryCodeGroups: [String] {
        RecoveryCodeFormatter.formatGroups(recoveryCode)
    }

    // MARK: - PIN State

    /// The PIN entered during setup.
    private var pin: String = ""

    /// The PIN entered during confirmation.
    private var confirmPin: String = ""

    /// Whether the current PIN input is valid (4-6 numeric digits).
    var isPinValid: Bool {
        PINValidator.isValid(pin)
    }

    /// Whether the PIN should auto-submit (exactly 6 digits entered).
    var shouldAutoSubmit: Bool {
        pin.count == PINValidator.maxLength
    }

    /// Number of PIN digits currently entered (clamped to maxLength for display).
    var pinDigitCount: Int {
        min(pin.count, PINValidator.maxLength)
    }

    // MARK: - Onboarding State

    /// Whether onboarding should be shown (first launch detection).
    var shouldShowOnboarding: Bool {
        !persistence.isOnboardingComplete()
    }

    // MARK: - Dependencies

    private let persistence: OnboardingPersistenceProtocol
    private let recoveryCodeGenerator: RecoveryCodeGeneratorProtocol
    private let permissionsManager: PermissionsManagerProtocol
    private let pinService: PINServiceProtocol
    private let vaultManager: VaultManager
    private let tokenManager: TokenManager

    // MARK: - Init

    init(
        persistence: OnboardingPersistenceProtocol,
        recoveryCodeGenerator: RecoveryCodeGeneratorProtocol,
        permissionsManager: PermissionsManagerProtocol,
        pinService: PINServiceProtocol,
        vaultManager: VaultManager,
        tokenManager: TokenManager
    ) {
        self.persistence = persistence
        self.recoveryCodeGenerator = recoveryCodeGenerator
        self.permissionsManager = permissionsManager
        self.pinService = pinService
        self.vaultManager = vaultManager
        self.tokenManager = tokenManager
    }

    // MARK: - Step Navigation

    /// Skip directly to the permissions step.
    ///
    /// Used for returning users who already have a working vault (e.g., reinstall/re-login
    /// where the vault was restored from recovery). They don't need welcome/recovery/PIN
    /// but may need to re-request permissions on the new device.
    func skipToPermissions() {
        currentStep = .permissions
    }

    /// Set the recovery code from an external source (e.g., AuthViewModel.pendingRecoveryCode).
    ///
    /// Used when signup generates the recovery code in AuthViewModel and onboarding
    /// needs to display it. The recovery code is zeroed after vault initialization
    /// in advanceFromRecoveryCode().
    func setRecoveryCode(_ code: String) {
        recoveryCode = code
    }

    /// Advance from welcome screen to recovery code display.
    /// Generates the recovery code via the generator (Rust FFI in production).
    func advanceFromWelcome() {
        guard currentStep == .welcome else { return }
        // Only generate if not already set externally (e.g., by setRecoveryCode from signup flow)
        if recoveryCode.isEmpty {
            recoveryCode = recoveryCodeGenerator.generate()
        }
        log.info("advanceFromWelcome: welcome → recoveryCode")
        currentStep = .recoveryCode
    }

    /// Advance from recovery code display to permissions.
    ///
    /// Vault initialization now happens during signup (subtask 2.1), so this method
    /// only needs to zero the recovery code and advance. PIN steps are skipped (D20 deferred).
    func advanceFromRecoveryCode() {
        guard currentStep == .recoveryCode else { return }
        // Vault was initialized during signup — no crypto needed here
        recoveryCode = ""  // Zero for H1
        log.info("advanceFromRecoveryCode: recoveryCode → permissions (PIN deferred per D20)")
        currentStep = .permissions  // Skip PIN steps (D20 deferred)
    }

    // MARK: - PIN Entry

    /// Enter a PIN during setup or confirmation.
    /// Strips non-digits but preserves length for validation (4-6 digits accepted).
    func enterPin(_ value: String) {
        pinError = nil
        pin = value.filter { $0.isNumber }
    }

    /// Enter a PIN during confirmation step.
    func enterConfirmPin(_ value: String) {
        pinError = nil
        confirmPin = value.filter { $0.isNumber }
    }

    /// Submit the PIN from setup step. Advances to confirm step if valid.
    func submitPin() async {
        guard currentStep == .pinSetup else { return }
        guard isPinValid else {
            pinError = "PIN must be 4-6 digits"
            return
        }
        currentStep = .pinConfirm
    }

    /// Confirm the PIN. If it matches, stores via the PIN service and advances.
    func confirmPin() async {
        guard currentStep == .pinConfirm else { return }

        guard pin == confirmPin else {
            pinError = "PINs don't match. Try again."
            return
        }

        do {
            try await pinService.storePin(pin)
            pinError = nil
            currentStep = .permissions
        } catch {
            pinError = "Failed to save PIN. Please try again."
        }
    }

    // MARK: - Permissions

    /// Request all required permissions (camera, microphone) and optional (location).
    /// Camera and microphone are required -- if denied, blocks onboarding and shows Settings link.
    /// Location is optional -- denied location does NOT block onboarding.
    func requestPermissions() async {
        guard currentStep == .permissions else { return }

        let cameraGranted = await permissionsManager.requestCameraPermission()
        let microphoneGranted = await permissionsManager.requestMicrophonePermission()
        let _ = await permissionsManager.requestLocationPermission()

        // Check required permissions
        var missing: [String] = []
        if !cameraGranted { missing.append("Camera") }
        if !microphoneGranted { missing.append("Microphone") }

        if !missing.isEmpty {
            missingPermissions = missing
            showSettingsLink = true
            // Stay on permissions step -- required permissions denied
            return
        }

        // All required permissions granted -- complete onboarding
        missingPermissions = []
        showSettingsLink = false
        currentStep = .complete
        persistence.markOnboardingComplete()
    }
}
