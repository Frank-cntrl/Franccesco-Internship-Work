import CryptoKit
import Foundation
import os

// MARK: - Contacts API Errors

/// Errors from contacts/inbox API operations.
enum ContactsAPIError: Error, Equatable {
    case unauthorized
    case notFound
    case badRequest(message: String)
    case serverError(statusCode: Int, message: String)
    case networkError(String)
    case decodingError
}

// MARK: - Contacts API Protocol

protocol ContactsAPIClientProtocol {
    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String)
    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?)
    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws
    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String
}

// MARK: - Contacts API Client

/// API client for inbox/sharing endpoints.
/// Follows the same patterns as APIClient (device signing, JSONSerialization, error mapping).
final class ContactsAPIClient: ContactsAPIClientProtocol {
    private let baseURL: URL
    private let session: URLSession
    private let deviceSigner: DeviceSignerProtocol?
    private let log = Logger(subsystem: "witness.video", category: "ContactsAPIClient")

    init(
        baseURL: URL = URL(string: "https://api.witness.video")!,
        session: URLSession = .shared,
        deviceSigner: DeviceSignerProtocol? = nil
    ) {
        self.baseURL = baseURL
        self.session = session
        self.deviceSigner = deviceSigner
    }

    // MARK: - createInbox

    /// Create a new inbox for contact sharing.
    /// POST /inboxes with { "revoke_token_hash": "<hex>" }
    /// Returns inbox_id and locator for the invite link.
    func createInbox(revokeTokenHash: String, accessToken: String) async throws -> (inboxId: String, locator: String) {
        let url = baseURL.appendingPathComponent("inboxes")
        let body: [String: Any] = ["revoke_token_hash": revokeTokenHash]

        var request = try makeRequest(url: url, body: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        try signRequest(&request)

        let (data, response) = try await session.data(for: request)
        try checkResponse(response)

        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let inboxId = json["inbox_id"] as? String,
              let locator = json["locator"] as? String else {
            throw ContactsAPIError.decodingError
        }

        return (inboxId: inboxId, locator: locator)
    }

    // MARK: - checkInboxStatus

    /// Check whether an inbox has been claimed.
    /// GET /inboxes/:inbox_id with X-Revoke-Token header.
    /// Returns claimed status and optional x25519 public key.
    func checkInboxStatus(inboxId: String, revokeToken: Data, accessToken: String?) async throws -> (claimed: Bool, x25519Pubkey: Data?) {
        let url = baseURL.appendingPathComponent("inboxes/\(inboxId)")
        var request = try makeRequest(url: url, body: nil, method: "GET")
        request.setValue(revokeToken.base64urlEncodedString(), forHTTPHeaderField: "X-Revoke-Token")

        if let accessToken = accessToken {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }

        // GET requests: no device signature (matches APIClient pattern)

        let (data, response) = try await session.data(for: request)
        try checkResponse(response)

        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let claimed = json["claimed"] as? Bool else {
            throw ContactsAPIError.decodingError
        }

        var x25519Pubkey: Data?
        if let pubkeyString = json["x25519_pubkey"] as? String {
            x25519Pubkey = Data(base64urlEncoded: pubkeyString)
        }

        return (claimed: claimed, x25519Pubkey: x25519Pubkey)
    }

    // MARK: - uploadWrappedKeys

    /// Upload wrapped video keys for shared inboxes.
    /// POST /videos/:videoId/share-inboxes with { "shares": [{ "inbox_id": "...", "wrapped_key": "<base64url>" }] }
    func uploadWrappedKeys(videoId: String, shares: [(inboxId: String, wrappedKey: Data)], accessToken: String) async throws {
        let url = baseURL.appendingPathComponent("videos/\(videoId)/share-inboxes")

        let sharesArray: [[String: Any]] = shares.map { share in
            [
                "inbox_id": share.inboxId,
                "wrapped_key": share.wrappedKey.base64urlEncodedString()
            ]
        }
        let body: [String: Any] = ["shares": sharesArray]

        var request = try makeRequest(url: url, body: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        try signRequest(&request)

        let (_, response) = try await session.data(for: request)
        try checkResponse(response)
    }

    // MARK: - claimInbox

    /// Claim an inbox as a contact.
    /// POST /inboxes/<locator>/claim with { "access_secret_hash": "<hex>", "x25519_pubkey": "<base64url>" }
    /// Returns the inbox_id on success.
    func claimInbox(locator: String, accessSecretHash: String, x25519Pubkey: Data, accessToken: String) async throws -> String {
        let url = baseURL.appendingPathComponent("inboxes/\(locator)/claim")
        let body: [String: Any] = [
            "access_secret_hash": accessSecretHash,
            "x25519_pubkey": x25519Pubkey.base64urlEncodedString()
        ]

        var request = try makeRequest(url: url, body: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        try signRequest(&request)

        let (data, response) = try await session.data(for: request)
        try checkResponse(response)

        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let inboxId = json["inbox_id"] as? String else {
            throw ContactsAPIError.decodingError
        }

        return inboxId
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
        return request
    }

    /// Sign the request body with the device signing key (D29).
    /// Sets X-Device-Signature header = Base64(P1363-sign(SHA256(httpBody))).
    /// Throws on signing failure — sending an unsigned request to a protected
    /// endpoint is a security boundary degradation, not a recoverable condition.
    /// Skips GET requests (no body = no meaningful signature).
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

    /// Check HTTP response status and throw appropriate errors.
    private func checkResponse(_ response: URLResponse) throws {
        guard let httpResponse = response as? HTTPURLResponse else {
            throw ContactsAPIError.networkError("Invalid response")
        }

        let statusCode = httpResponse.statusCode
        if (200...201).contains(statusCode) { return }

        switch statusCode {
        case 400:
            throw ContactsAPIError.badRequest(message: "Bad request")
        case 401:
            throw ContactsAPIError.unauthorized
        case 404:
            throw ContactsAPIError.notFound
        default:
            throw ContactsAPIError.serverError(statusCode: statusCode, message: "Server error")
        }
    }
}
