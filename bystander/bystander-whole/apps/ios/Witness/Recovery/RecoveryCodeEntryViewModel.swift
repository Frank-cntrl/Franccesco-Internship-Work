import CryptoKit
import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "Recovery")

/// State for the recovery code entry flow.
enum RecoveryEntryState: Equatable {
    case idle
    case loading
    case error(String)
}

/// View model for recovery code entry.
///
/// Manages the full recovery flow: validate code locally, exchange for temp token,
/// fetch blob, and restore the vault. On success, `vaultManager.state` transitions
/// to `.ready`, which triggers ContentView re-routing automatically.
///
/// Dependencies are injected via protocols for testability.
@MainActor
final class RecoveryCodeEntryViewModel: ObservableObject {

    // MARK: - Published State

    @Published var codeInput: String = ""
    @Published var state: RecoveryEntryState = .idle

    // MARK: - Dependencies

    private let apiClient: APIClientProtocol
    private let tokenProvider: TokenProviding
    private let tokenManager: TokenManager
    private let vaultManager: VaultManager

    // MARK: - Init

    init(
        apiClient: APIClientProtocol,
        tokenProvider: TokenProviding,
        tokenManager: TokenManager,
        vaultManager: VaultManager
    ) {
        self.apiClient = apiClient
        self.tokenProvider = tokenProvider
        self.tokenManager = tokenManager
        self.vaultManager = vaultManager
    }

    // MARK: - Submit

    /// Validate the recovery code, fetch the blob from the server, and restore the vault.
    ///
    /// On success, `vaultManager.state` transitions to `.ready` and ContentView re-routes.
    /// On failure, sets `state = .error(message)` with a user-friendly message (D15/D24).
    func submitCode() async {
        state = .loading
        defer { codeInput = "" }  // H1: zero recovery code on all paths

        let rawCode = codeInput
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: "-", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        guard validateRecoveryCode(code: rawCode) else {
            state = .error("Invalid code format")
            return
        }

        do {
            let accessToken = try await tokenProvider.getFreshToken()

            // Derive blob_auth_token and exchange for temp token
            let blobAuthTokenBytes = try deriveBlobAuthToken(code: rawCode)
            let blobAuthTokenString = blobAuthTokenBytes.base64urlEncodedString()

            let tempTokenResponse: TempTokenResponse
            do {
                tempTokenResponse = try await apiClient.exchangeBlobAuthToken(
                    blobAuthToken: blobAuthTokenString,
                    accessToken: accessToken
                )
            } catch let error as APIError {
                if case .unauthorized = error {
                    state = .error("Invalid recovery code")
                } else {
                    log.error("exchangeBlobAuthToken failed — \(type(of: error), privacy: .public)")
                    state = .error("Could not verify recovery code")
                }
                return
            }

            // Fetch and decode recovery blob
            let blobsResponse = try await apiClient.getRecoveryBlobs(
                accessToken: accessToken,
                tempToken: tempTokenResponse.tempToken
            )

            guard let libraryKeyBlobBase64 = blobsResponse.libraryKeyBlob else {
                state = .error("No recovery data found on server")
                return
            }

            guard let blobData = Data(base64Encoded: libraryKeyBlobBase64) else {
                log.error("Failed to base64-decode library_key_blob")
                state = .error("Recovery data is corrupted")
                return
            }

            guard let userId = tokenManager.getUserId() else {
                log.error("No userId available in TokenManager")
                state = .error("Session error — please log in again")
                return
            }

            // Initialize vault from recovery
            try vaultManager.initializeFromRecovery(
                blob: blobData,
                recoveryCode: rawCode,
                userId: userId
            )

            // Register device signing key on this new device (best-effort)
            do {
                let signer = try SecureEnclaveDeviceSigner()
                let accessToken = try await tokenProvider.getFreshToken()
                try await apiClient.registerDeviceKey(
                    signingPublicKey: signer.publicKey.base64EncodedString(),
                    accessToken: accessToken,
                    tempToken: tempTokenResponse.tempToken
                )
            } catch {
                // Non-blocking: device key registration can fail without breaking recovery.
                // The user will re-register the key on next login.
                log.warning("Device key registration failed after recovery — \(type(of: error), privacy: .public)")
            }

            state = .idle

        } catch let error as APIError {
            log.error("Recovery API error — \(type(of: error), privacy: .public)")
            state = .error("Network error — please try again")
        } catch {
            // Vault init failure or other errors
            log.error("Recovery failed — \(type(of: error), privacy: .public)")
            state = .error("Could not decrypt \u{2014} check your code")
        }
    }
}
