import Foundation

/// Manages auth token storage and retrieval via KeychainManager.
///
/// Stores access token, refresh token, user ID, and token expiry
/// in the iOS Keychain. Provides expiry checking for proactive refresh.
///
/// Privacy: Never logs token values or PII.
final class TokenManager {

    // MARK: - Keychain Keys (visible to tests)

    static let accessTokenKey = "witness_access_token"
    static let refreshTokenKey = "witness_refresh_token"
    static let userIdKey = "witness_user_id"
    static let tokenExpiryKey = "witness_token_expiry"
    static let emailKey = "witness_email"

    // MARK: - Dependencies

    private let keychainManager: KeychainManagerProtocol

    init(keychainManager: KeychainManagerProtocol) {
        self.keychainManager = keychainManager
    }

    /// Convenience initializer using real KeychainManager.
    convenience init() {
        self.init(keychainManager: KeychainManager())
    }

    // MARK: - Token Storage

    /// Save all auth tokens from a login/signup response.
    func saveTokens(accessToken: String, refreshToken: String, userId: String, expiresIn: Int, email: String? = nil) throws {
        let expiryTime = Date().addingTimeInterval(TimeInterval(expiresIn))
        let expiryString = String(expiryTime.timeIntervalSince1970)

        try keychainManager.set(accessToken, forKey: Self.accessTokenKey)
        try keychainManager.set(refreshToken, forKey: Self.refreshTokenKey)
        try keychainManager.set(userId, forKey: Self.userIdKey)
        try keychainManager.set(expiryString, forKey: Self.tokenExpiryKey)
        if let email = email {
            try keychainManager.set(email, forKey: Self.emailKey)
        }
    }

    /// Update tokens after a refresh.
    func updateTokens(accessToken: String, refreshToken: String, expiresIn: Int) throws {
        let expiryTime = Date().addingTimeInterval(TimeInterval(expiresIn))
        let expiryString = String(expiryTime.timeIntervalSince1970)

        try keychainManager.set(accessToken, forKey: Self.accessTokenKey)
        try keychainManager.set(refreshToken, forKey: Self.refreshTokenKey)
        try keychainManager.set(expiryString, forKey: Self.tokenExpiryKey)
    }

    // MARK: - Token Retrieval

    func getAccessToken() -> String? {
        try? keychainManager.get(forKey: Self.accessTokenKey)
    }

    func getRefreshToken() -> String? {
        try? keychainManager.get(forKey: Self.refreshTokenKey)
    }

    func getUserId() -> String? {
        try? keychainManager.get(forKey: Self.userIdKey)
    }

    func getEmail() -> String? {
        try? keychainManager.get(forKey: Self.emailKey)
    }

    /// Check if user has valid tokens stored.
    func hasTokens() -> Bool {
        getAccessToken() != nil && getRefreshToken() != nil
    }

    // MARK: - Token Expiry

    /// Returns the stored token expiry date, or nil if no expiry is stored.
    /// Used by TokenProvider to apply its own proactive refresh window.
    func tokenExpiresAt() -> Date? {
        guard let expiryString = try? keychainManager.get(forKey: Self.tokenExpiryKey),
              let expiryTimestamp = Double(expiryString) else {
            return nil
        }
        return Date(timeIntervalSince1970: expiryTimestamp)
    }

    /// Check if the access token has expired.
    /// Returns true if expired or no expiry stored.
    /// Considers expired 30 seconds early for network latency.
    func isAccessTokenExpired() -> Bool {
        guard let expiryString = try? keychainManager.get(forKey: Self.tokenExpiryKey),
              let expiryTimestamp = Double(expiryString) else {
            return true
        }

        let expiryDate = Date(timeIntervalSince1970: expiryTimestamp)
        // Expire 30 seconds early to account for network latency
        return Date() >= expiryDate.addingTimeInterval(-30)
    }

    // MARK: - Clear

    /// Clear all stored tokens (logout).
    func clearTokens() throws {
        try keychainManager.delete(forKey: Self.accessTokenKey)
        try keychainManager.delete(forKey: Self.refreshTokenKey)
        try keychainManager.delete(forKey: Self.userIdKey)
        try keychainManager.delete(forKey: Self.tokenExpiryKey)
        try keychainManager.delete(forKey: Self.emailKey)
    }
}
