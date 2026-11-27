import Foundation

// MARK: - Onboarding Step Enum

/// Steps in the onboarding flow, in order.
/// Matches Section 12 sequence: Welcome -> RecoveryCode -> PINSetup -> PINConfirm -> Permissions -> Complete
/// Note: Signup is handled by AuthViewModel (task 3.2), KeyGen is automatic.
enum OnboardingStep: Int, CaseIterable {
    case welcome = 0
    case recoveryCode = 1
    case pinSetup = 2
    case pinConfirm = 3
    case permissions = 4
    case complete = 5
}

// MARK: - Permission Status

/// Permission status matching system-level states.
enum PermissionStatus: Equatable {
    case notDetermined
    case authorized
    case denied
    case restricted
}

// MARK: - Protocols

/// Protocol for recovery code generation, enabling test injection.
/// Real implementation calls Rust generateRecoveryCode() via UniFFI.
protocol RecoveryCodeGeneratorProtocol {
    func generate() -> String
}

/// Protocol for permission requests, enabling test injection.
/// Real implementation calls iOS AVCaptureDevice, CLLocationManager.
protocol PermissionsManagerProtocol {
    func requestCameraPermission() async -> Bool
    func requestMicrophonePermission() async -> Bool
    func requestLocationPermission() async -> Bool
    func cameraPermissionStatus() -> PermissionStatus
    func microphonePermissionStatus() -> PermissionStatus
    func locationPermissionStatus() -> PermissionStatus
}

/// Protocol for PIN storage via auth API.
protocol PINServiceProtocol {
    func storePin(_ pin: String) async throws
}

/// Protocol for persisting onboarding completion state.
protocol OnboardingPersistenceProtocol {
    func isOnboardingComplete() -> Bool
    func markOnboardingComplete()
}
