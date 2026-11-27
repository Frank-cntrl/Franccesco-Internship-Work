import Foundation
import os.log

private let log = Logger(subsystem: "witness.video", category: "TokenProvider")

// MARK: - Protocol

/// Provides fresh access tokens for network requests.
///
/// Handles proactive refresh (5-min window before expiry) and 401 recovery
/// (force refresh). Actor-isolated to prevent refresh stampede when multiple
/// upload workers request tokens concurrently.
protocol TokenProviding: Sendable {
    func getFreshToken() async throws -> String
    func getFreshToken(forceRefresh: Bool) async throws -> String
    /// Returns the most recently cached token without any network call.
    /// Returns nil if no valid token is available in memory/keychain.
    func getCachedToken() -> String?
}

// MARK: - Errors

enum TokenProviderError: Error, Equatable {
    case refreshFailed
    case noTokenAvailable
}

// MARK: - Implementation

/// Actor-based token provider that coordinates refresh across concurrent callers.
///
/// Multiple concurrent `getFreshToken()` calls during a refresh coalesce into
/// a single network call. This replaces AuthViewModel.isRefreshing (which is
/// @MainActor-isolated and inaccessible from background queues).
actor DefaultTokenProvider: TokenProviding {

    private let tokenManager: TokenManager
    private let apiClient: APIClientProtocol

    /// Proactive refresh window: refresh if token expires within this interval.
    private let proactiveRefreshWindow: TimeInterval

    /// In-flight refresh task. Multiple callers await the same task.
    private var refreshTask: Task<String, Error>?

    init(
        tokenManager: TokenManager,
        apiClient: APIClientProtocol,
        proactiveRefreshWindow: TimeInterval = 300 // 5 minutes
    ) {
        self.tokenManager = tokenManager
        self.apiClient = apiClient
        self.proactiveRefreshWindow = proactiveRefreshWindow
    }

    func getFreshToken() async throws -> String {
        try await getFreshToken(forceRefresh: false)
    }

    /// Thread-safe: TokenManager.getAccessToken() is a synchronous Keychain read
    /// (SecItemCopyMatching), which is thread-safe at the OS level. This method
    /// bypasses actor isolation intentionally to avoid async overhead on the hot path.
    nonisolated func getCachedToken() -> String? {
        tokenManager.getAccessToken()
    }

    func getFreshToken(forceRefresh: Bool) async throws -> String {
        // If there's an in-flight refresh, coalesce into it
        if let existingTask = refreshTask {
            return try await existingTask.value
        }

        // Check if we need a refresh
        if !forceRefresh, let token = cachedTokenIfValid() {
            return token
        }

        // Start a new refresh
        let task = Task<String, Error> {
            defer { refreshTask = nil }
            return try await performRefresh()
        }
        refreshTask = task
        return try await task.value
    }

    // MARK: - Private

    /// Returns cached token if it has >proactiveRefreshWindow remaining.
    private func cachedTokenIfValid() -> String? {
        guard let token = tokenManager.getAccessToken(),
              let expiresAt = tokenManager.tokenExpiresAt() else {
            return nil
        }
        let timeRemaining = expiresAt.timeIntervalSinceNow
        if timeRemaining > proactiveRefreshWindow {
            return token
        }
        return nil
    }

    /// Perform the actual token refresh via APIClient.
    private func performRefresh() async throws -> String {
        guard let refreshToken = tokenManager.getRefreshToken() else {
            log.error("No refresh token available")
            throw TokenProviderError.noTokenAvailable
        }
        do {
            let response = try await apiClient.refreshToken(refreshToken: refreshToken)
            try tokenManager.updateTokens(
                accessToken: response.accessToken,
                refreshToken: response.refreshToken,
                expiresIn: response.expiresIn
            )
            log.info("Token refreshed successfully")
            return response.accessToken
        } catch {
            log.error("Token refresh failed: \(error.localizedDescription)")
            throw TokenProviderError.refreshFailed
        }
    }
}
