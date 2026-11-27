import CryptoKit
import Foundation
import os.log
import Security
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "Auth")

/// View model for authentication flow.
///
/// MVVM pattern with @MainActor for UI safety.
/// Manages signup, login, token refresh, and logout.
/// Publishes state changes to SwiftUI views.
///
/// Dependencies are injected via protocols for testability.
@MainActor
final class AuthViewModel: ObservableObject {

    // MARK: - Published State

    @Published var isAuthenticated = false
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var vaultState: VaultState = .uninitialized
    @Published var showLogoutWarning = false
    @Published private(set) var pendingRecoveryCode: String?

    // MARK: - Dependencies

    private let apiClient: APIClientProtocol
    let tokenManager: TokenManager
    let vaultManager: VaultManager
    var hasPendingUploads: () -> Bool
    private var isRefreshing = false

    // MARK: - Init

    init(
        apiClient: APIClientProtocol,
        tokenManager: TokenManager,
        vaultManager: VaultManager,
        hasPendingUploads: @escaping () -> Bool = { false }
    ) {
        self.apiClient = apiClient
        self.tokenManager = tokenManager
        self.vaultManager = vaultManager
        self.hasPendingUploads = hasPendingUploads

        // Restore authentication state from stored tokens
        if tokenManager.hasTokens() && !tokenManager.isAccessTokenExpired() {
            log.info("init: restored auth from stored tokens")
            isAuthenticated = true

            // Restore vault from Keychain on cold start (BUG-1 fix)
            if let userId = tokenManager.getUserId() {
                vaultManager.initializeFromKeychain(userId: userId)
                vaultState = vaultManager.state
                log.info("init: vaultState=\(String(describing: self.vaultState), privacy: .public)")
            } else {
                log.warning("init: hasTokens but getUserId returned nil — vault stays uninitialized")
            }
        } else {
            log.info("init: no valid tokens found")
        }

        // Keep vaultState in sync with VaultManager (e.g., when onboarding initializes vault)
        vaultManager.$state.assign(to: &$vaultState)
    }

    /// Convenience initializer with default dependencies.
    convenience init(vaultManager: VaultManager, hasPendingUploads: @escaping () -> Bool = { false }) {
        self.init(apiClient: APIClient(), tokenManager: TokenManager(), vaultManager: vaultManager, hasPendingUploads: hasPendingUploads)
    }

    // MARK: - Signup

    /// Sign up a new user with recovery data generation.
    ///
    /// Generates recovery code, library key, and token hashes BEFORE the API call.
    /// On success: initializes vault from the recovery blob and stores the recovery
    /// code in `pendingRecoveryCode` for onboarding to display.
    func signup(email: String, password: String) async {
        errorMessage = nil
        pendingRecoveryCode = nil

        guard !email.isEmpty else {
            errorMessage = "Email is required"
            return
        }
        guard !password.isEmpty else {
            errorMessage = "Password is required"
            return
        }

        isLoading = true
        defer { isLoading = false }

        // Generate 32-byte library key via SecRandomCopyBytes (CSPRNG).
        var libraryKeyBytes = [UInt8](repeating: 0, count: 32)
        var libraryKey = Data()
        defer {
            // Zero raw key bytes after use (defense against heap inspection)
            libraryKeyBytes.withUnsafeMutableBufferPointer { ptr in
                if let base = ptr.baseAddress {
                    memset_s(base, ptr.count, 0, ptr.count)
                }
            }
            libraryKey.withUnsafeMutableBytes { ptr in
                if let base = ptr.baseAddress {
                    memset_s(base, ptr.count, 0, ptr.count)
                }
            }
        }

        // Generate recovery data before API call
        let recoveryCode: String
        let libraryKeyBlobBase64: String
        let resetTokenHash: String
        let blobAuthTokenHash: String

        let recoveryBlob: Data
        do {
            recoveryCode = generateRecoveryCode()

            let status = SecRandomCopyBytes(kSecRandomDefault, libraryKeyBytes.count, &libraryKeyBytes)
            guard status == errSecSuccess else {
                log.error("signup: SecRandomCopyBytes failed OSStatus=\(status)")
                errorMessage = "Failed to generate security keys"
                return
            }
            libraryKey = Data(libraryKeyBytes)

            recoveryBlob = try wrapWithRecoveryCode(plaintext: libraryKey, code: recoveryCode)
            libraryKeyBlobBase64 = recoveryBlob.base64EncodedString()

            let resetTokenBytes = try deriveResetToken(code: recoveryCode)
            resetTokenHash = sha256Hex(resetTokenBytes.base64urlEncodedString())

            let blobAuthTokenBytes = try deriveBlobAuthToken(code: recoveryCode)
            blobAuthTokenHash = sha256Hex(blobAuthTokenBytes.base64urlEncodedString())
        } catch {
            log.error("signup: recovery data generation failed — \(type(of: error), privacy: .public)")
            errorMessage = "Failed to generate security keys"
            return
        }

        do {
            // Read device signing public key for registration
            let signingPubKey: String? = {
                guard let signer = try? SecureEnclaveDeviceSigner() else { return nil }
                return signer.publicKey.base64EncodedString()
            }()

            let response = try await apiClient.signup(
                email: email,
                password: password,
                libraryKeyBlob: libraryKeyBlobBase64,
                resetTokenHash: resetTokenHash,
                blobAuthTokenHash: blobAuthTokenHash,
                signingPublicKey: signingPubKey
            )
            try tokenManager.saveTokens(
                accessToken: response.accessToken,
                refreshToken: response.refreshToken,
                userId: response.userId,
                expiresIn: response.expiresIn,
                email: email
            )
            isAuthenticated = true

            // Initialize vault from the same blob sent to the server
            if let userId = tokenManager.getUserId() {
                do {
                    try vaultManager.initializeFromRecovery(blob: recoveryBlob, recoveryCode: recoveryCode, userId: userId)
                    log.info("signup: vault initialized, vaultState=\(String(describing: self.vaultState), privacy: .public)")
                    pendingRecoveryCode = recoveryCode
                } catch {
                    log.error("signup: vault init failed after signup — \(type(of: error), privacy: .public)")
                }
            } else {
                log.error("signup: getUserId returned nil after saveTokens — vault stays uninitialized")
            }
        } catch let error as APIError {
            errorMessage = describeError(error)
        } catch {
            errorMessage = "An unexpected error occurred"
        }
    }

    // MARK: - Login

    /// Log in an existing user. Validates inputs, calls API, stores tokens.
    func login(email: String, password: String) async {
        errorMessage = nil

        guard !email.isEmpty else {
            errorMessage = "Email is required"
            return
        }
        guard !password.isEmpty else {
            errorMessage = "Password is required"
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            // Read device signing public key for registration
            let signingPubKey: String? = {
                guard let signer = try? SecureEnclaveDeviceSigner() else { return nil }
                return signer.publicKey.base64EncodedString()
            }()

            let response = try await apiClient.login(email: email, password: password, signingPublicKey: signingPubKey)
            try tokenManager.saveTokens(
                accessToken: response.accessToken,
                refreshToken: response.refreshToken,
                userId: response.userId,
                expiresIn: response.expiresIn,
                email: email
            )
            isAuthenticated = true

            // Initialize vault from Keychain after successful auth
            if let userId = tokenManager.getUserId() {
                vaultManager.initializeFromKeychain(userId: userId)
                log.info("login: vaultState=\(String(describing: self.vaultState), privacy: .public)")
            } else {
                log.error("login: getUserId returned nil after saveTokens")
            }
        } catch let error as APIError {
            errorMessage = describeError(error)
        } catch {
            errorMessage = "An unexpected error occurred"
        }
    }

    // MARK: - Token Refresh

    /// Refresh the access token using the stored refresh token.
    /// On unauthorized error (expired refresh token), logs the user out.
    /// Guarded against concurrent calls to prevent double-refresh races.
    func refreshAccessToken() async {
        guard !isRefreshing else { return }
        isRefreshing = true
        defer { isRefreshing = false }

        guard let refreshToken = tokenManager.getRefreshToken() else {
            isAuthenticated = false
            return
        }

        do {
            let response = try await apiClient.refreshToken(refreshToken: refreshToken)
            try tokenManager.updateTokens(
                accessToken: response.accessToken,
                refreshToken: response.refreshToken,
                expiresIn: response.expiresIn
            )
        } catch let error as APIError {
            if case .unauthorized = error {
                // Refresh token expired -- force logout
                await logoutLocally()
            }
            errorMessage = describeError(error)
        } catch {
            errorMessage = "Failed to refresh session"
        }
    }

    // MARK: - Logout

    /// Initiate logout. If there are pending uploads, shows a warning dialog
    /// instead of logging out immediately. Otherwise proceeds to sign out.
    func logout() async {
        if hasPendingUploads() {
            showLogoutWarning = true
            return
        }
        await confirmLogout()
    }

    /// Confirm logout after upload warning (or direct call when no pending uploads).
    /// Clears vault key material, auth tokens, and notifies server (best-effort).
    func confirmLogout() async {
        showLogoutWarning = false

        let accessToken = tokenManager.getAccessToken()
        let refreshToken = tokenManager.getRefreshToken()

        // Clear local state first (critical path)
        await logoutLocally()

        // Notify server (best-effort, don't block on failure)
        if let accessToken = accessToken, let refreshToken = refreshToken {
            try? await apiClient.logout(accessToken: accessToken, refreshToken: refreshToken)
        }
    }

    /// Clear the pending recovery code after onboarding reads it.
    func clearPendingRecoveryCode() {
        pendingRecoveryCode = nil
    }

    // MARK: - Private

    /// Clear all local auth state.
    private func logoutLocally() async {
        log.info("logoutLocally: clearing vault and tokens")
        vaultManager.clear()
        do {
            try tokenManager.clearTokens()
        } catch {
            log.error("logoutLocally: clearTokens failed — \(type(of: error), privacy: .public)")
        }
        isAuthenticated = false
    }

    /// SHA-256 hash of a string, returned as lowercase hex.
    private func sha256Hex(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8))
            .map { String(format: "%02x", $0) }.joined()
    }

    /// Convert APIError to user-facing message.
    private func describeError(_ error: APIError) -> String {
        switch error {
        case .unauthorized(let message),
             .conflict(let message),
             .badRequest(let message),
             .serverError(_, let message):
            return message
        case .networkError:
            return "Network error. Check your connection."
        case .decodingError:
            return "Invalid response from server"
        case .invalidURL:
            return "Configuration error"
        }
    }
}
