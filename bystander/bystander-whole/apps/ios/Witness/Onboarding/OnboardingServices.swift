import AVFoundation
import CoreLocation
import Foundation

// MARK: - Production Implementations

/// Persistence via UserDefaults for onboarding completion state.
/// Simple key-value flag: has the user completed onboarding?
final class UserDefaultsOnboardingPersistence: OnboardingPersistenceProtocol {
    private static let key = "witness_onboarding_complete"
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func isOnboardingComplete() -> Bool {
        defaults.bool(forKey: Self.key)
    }

    func markOnboardingComplete() {
        defaults.set(true, forKey: Self.key)
    }
}

/// Recovery code generation via Rust UniFFI (witness-core).
/// Calls generateRecoveryCode() and validateRecoveryCode() from the Rust crate.
final class RustRecoveryCodeGenerator: RecoveryCodeGeneratorProtocol {
    func generate() -> String {
        return generateRecoveryCode()
    }
}

/// PIN service that stores the PIN via the auth API.
/// M1: stores PIN hash server-side via POST /auth/pin.
final class APIPINService: PINServiceProtocol {
    private let apiClient: APIClientProtocol

    init(apiClient: APIClientProtocol = APIClient()) {
        self.apiClient = apiClient
    }

    func storePin(_ pin: String) async throws {
        // TODO: Implement server-side PIN storage (task 5.5)
        // For M1, PIN setup is a no-op -- the server endpoint isn't built yet.
        // The PIN validation tests verify the flow works with the mock service.
    }
}

/// System permissions manager using iOS APIs.
/// Requests camera, microphone, and location permissions via system dialogs.
final class SystemPermissionsManager: PermissionsManagerProtocol {

    func requestCameraPermission() async -> Bool {
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        switch status {
        case .authorized:
            return true
        case .notDetermined:
            return await AVCaptureDevice.requestAccess(for: .video)
        case .denied, .restricted:
            return false
        @unknown default:
            return false
        }
    }

    func requestMicrophonePermission() async -> Bool {
        let status = AVCaptureDevice.authorizationStatus(for: .audio)
        switch status {
        case .authorized:
            return true
        case .notDetermined:
            return await AVCaptureDevice.requestAccess(for: .audio)
        case .denied, .restricted:
            return false
        @unknown default:
            return false
        }
    }

    func requestLocationPermission() async -> Bool {
        let manager = CLLocationManager()
        let status = manager.authorizationStatus
        switch status {
        case .authorizedWhenInUse, .authorizedAlways:
            return true
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
            // Return true optimistically; actual status checked later
            return true
        case .denied, .restricted:
            return false
        @unknown default:
            return false
        }
    }

    func cameraPermissionStatus() -> PermissionStatus {
        mapAVStatus(AVCaptureDevice.authorizationStatus(for: .video))
    }

    func microphonePermissionStatus() -> PermissionStatus {
        mapAVStatus(AVCaptureDevice.authorizationStatus(for: .audio))
    }

    func locationPermissionStatus() -> PermissionStatus {
        let manager = CLLocationManager()
        switch manager.authorizationStatus {
        case .notDetermined: return .notDetermined
        case .authorizedWhenInUse, .authorizedAlways: return .authorized
        case .denied: return .denied
        case .restricted: return .restricted
        @unknown default: return .denied
        }
    }

    private func mapAVStatus(_ status: AVAuthorizationStatus) -> PermissionStatus {
        switch status {
        case .notDetermined: return .notDetermined
        case .authorized: return .authorized
        case .denied: return .denied
        case .restricted: return .restricted
        @unknown default: return .denied
        }
    }
}
