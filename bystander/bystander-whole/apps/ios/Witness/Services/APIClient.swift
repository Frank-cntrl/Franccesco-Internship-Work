import CryptoKit
import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "APIClient")

// MARK: - Response Models

/// Response from authentication endpoints (signup/login).
/// Matches backend: POST /auth/signup and POST /auth/login responses.
struct AuthResponse: Codable, Equatable {
    let userId: String
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
    }
}

/// Response from token refresh endpoint.
/// Matches backend: POST /auth/refresh response.
/// Backend rotates refresh tokens, so we get a new one.
struct TokenRefreshResponse: Codable, Equatable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
    }
}

/// Response from blob auth token exchange endpoint.
/// Matches backend: POST /recovery/blobs/auth response.
struct TempTokenResponse: Codable, Equatable {
    let tempToken: String
    let expiresIn: Int

    enum CodingKeys: String, CodingKey {
        case tempToken = "temp_token"
        case expiresIn = "expires_in"
    }
}

/// Response from recovery blobs fetch endpoint.
/// Matches backend: GET /recovery/blobs response.
/// Note: contact_backup_blob and contact_backup_version are omitted (not in scope).
struct RecoveryBlobsResponse: Codable, Equatable {
    let libraryKeyBlob: String?

    enum CodingKeys: String, CodingKey {
        case libraryKeyBlob = "library_key_blob"
    }
}

/// Error response from auth endpoints.
struct AuthErrorResponse: Codable {
    let error: String
    let code: String?
    let message: String?
}

// MARK: - API Errors

/// Errors from API operations.
enum APIError: Error, Equatable {
    case unauthorized(message: String)
    case conflict(message: String)
    case badRequest(message: String)
    case serverError(statusCode: Int, message: String)
    case networkError(String)
    case decodingError
    case invalidURL
}

// MARK: - API Client

/// URLSession-based API client for the Witness backend.
///
/// Matches the same backend endpoints as Android's AuthService:
/// - POST /auth/signup
/// - POST /auth/login
/// - POST /auth/refresh
/// - POST /auth/logout
///
/// Privacy: Never logs email addresses, passwords, or tokens.
final class APIClient: APIClientProtocol {

    private let baseURL: URL
    private let session: URLSession
    private let deviceSigner: DeviceSignerProtocol?

    /// Exposed URL properties for contract tests.
    var signupURL: URL { baseURL.appendingPathComponent("auth/signup") }
    var loginURL: URL { baseURL.appendingPathComponent("auth/login") }
    var refreshURL: URL { baseURL.appendingPathComponent("auth/refresh") }
    var logoutURL: URL { baseURL.appendingPathComponent("auth/logout") }

    init(baseURL: URL = URL(string: "https://api.witness.video")!,
         session: URLSession = .shared,
         deviceSigner: DeviceSignerProtocol? = nil) {
        self.baseURL = baseURL
        self.session = session
        self.deviceSigner = deviceSigner
    }

    // MARK: - Auth Operations

    func signup(
        email: String,
        password: String,
        libraryKeyBlob: String? = nil,
        resetTokenHash: String? = nil,
        blobAuthTokenHash: String? = nil,
        signingPublicKey: String? = nil
    ) async throws -> AuthResponse {
        var body: [String: Any] = [
            "email": email,
            "password": password
        ]
        if let libraryKeyBlob = libraryKeyBlob {
            body["library_key_blob"] = libraryKeyBlob
        }
        if let resetTokenHash = resetTokenHash {
            body["reset_token_hash"] = resetTokenHash
        }
        if let blobAuthTokenHash = blobAuthTokenHash {
            body["blob_auth_token_hash"] = blobAuthTokenHash
        }
        if let signingPublicKey = signingPublicKey {
            body["signing_public_key"] = signingPublicKey
        }

        let request = try makeRequest(url: signupURL, body: body)
        return try await perform(request: request)
    }

    func login(email: String, password: String, signingPublicKey: String? = nil) async throws -> AuthResponse {
        var body: [String: Any] = [
            "email": email,
            "password": password
        ]
        if let signingPublicKey = signingPublicKey {
            body["signing_public_key"] = signingPublicKey
        }

        let request = try makeRequest(url: loginURL, body: body)
        return try await perform(request: request)
    }

    func refreshToken(refreshToken: String) async throws -> TokenRefreshResponse {
        let body: [String: Any] = [
            "refresh_token": refreshToken
        ]

        let request = try makeRequest(url: refreshURL, body: body)
        return try await perform(request: request)
    }

    func logout(accessToken: String, refreshToken: String) async throws {
        let body: [String: Any] = [
            "refresh_token": refreshToken
        ]

        var request = try makeRequest(url: logoutURL, body: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")

        let (_, response) = try await session.data(for: request)

        // Logout succeeds even if server returns error (match Android behavior)
        if let httpResponse = response as? HTTPURLResponse,
           httpResponse.statusCode >= 500 {
            // Server error -- still considered success for local logout
            return
        }
    }

    // MARK: - Recovery Operations

    func exchangeBlobAuthToken(blobAuthToken: String, accessToken: String) async throws -> TempTokenResponse {
        let body: [String: Any] = [
            "blob_auth_token": blobAuthToken
        ]

        let url = baseURL.appendingPathComponent("recovery/blobs/auth")
        var request = try makeRequest(url: url, body: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return try await perform(request: request)
    }

    func getRecoveryBlobs(accessToken: String, tempToken: String) async throws -> RecoveryBlobsResponse {
        let url = baseURL.appendingPathComponent("recovery/blobs")
        var request = try makeRequest(url: url, body: nil, method: "GET")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue(tempToken, forHTTPHeaderField: "X-Temp-Token")
        return try await perform(request: request)
    }

    // MARK: - Device Key Registration

    func registerDeviceKey(signingPublicKey: String, accessToken: String, tempToken: String) async throws {
        let body: [String: Any] = [
            "signing_public_key": signingPublicKey
        ]
        let url = baseURL.appendingPathComponent("users/signing_key")
        var request = try makeRequest(url: url, body: body, method: "PUT")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue(tempToken, forHTTPHeaderField: "X-Temp-Token")

        let (_, response) = try await session.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse,
              (200...201).contains(httpResponse.statusCode) else {
            throw APIError.serverError(statusCode: (response as? HTTPURLResponse)?.statusCode ?? 0, message: "Failed to register device key")
        }
    }

    // MARK: - Request Helpers

    private func makeRequest(url: URL, body: [String: Any]? = nil, method: String = "POST") throws -> URLRequest {
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 30
        if let body = body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        try signRequest(&request)
        return request
    }

    /// Sign the request body with the device signing key (D29).
    /// Sets X-Device-Signature header = Base64(P1363-sign(SHA256(httpBody))).
    /// Throws on signing failure — sending an unsigned request to a protected
    /// endpoint is a security boundary degradation, not a recoverable condition.
    ///
    /// Skips GET requests: with no body, every GET would produce the same signature
    /// (SHA256(empty)), which provides no authentication value beyond the JWT.
    private func signRequest(_ request: inout URLRequest) throws {
        guard let signer = deviceSigner else { return }
        guard request.httpMethod != "GET" else { return }
        let bodyData = request.httpBody ?? Data()
        var sha256 = CryptoKit.SHA256()
        sha256.update(data: bodyData)
        let hash = Data(sha256.finalize())
        let signature = try signer.sign(data: hash)
        request.setValue(signature.base64EncodedString(), forHTTPHeaderField: "X-Device-Signature")
    }

    private func perform<T: Decodable>(request: URLRequest) async throws -> T {
        let (data, response) = try await session.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.networkError("Invalid response")
        }

        let statusCode = httpResponse.statusCode

        if (200...201).contains(statusCode) {
            do {
                return try JSONDecoder().decode(T.self, from: data)
            } catch {
                throw APIError.decodingError
            }
        }

        let errorMessage = (try? JSONDecoder().decode(AuthErrorResponse.self, from: data))?.error

        switch statusCode {
        case 400:
            throw APIError.badRequest(message: errorMessage ?? "Bad request")
        case 401:
            throw APIError.unauthorized(message: errorMessage ?? "Unauthorized")
        case 409:
            throw APIError.conflict(message: errorMessage ?? "Conflict")
        default:
            throw APIError.serverError(statusCode: statusCode, message: errorMessage ?? "Server error")
        }
    }
}
