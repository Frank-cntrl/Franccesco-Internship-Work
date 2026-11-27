import XCTest
@testable import Witness

/// Tests for `computeAppRoute` — the routing function extracted from ContentView.
///
/// These tests verify the precedence rules that determine which screen the app shows.
/// The bug that motivated extraction: fresh signup with a persisted UserDefaults
/// onboarding-complete flag skipped the recovery code screen because
/// `shouldShowOnboarding` was checked before `pendingRecoveryCode`.
final class AppRouteTests: XCTestCase {

    // MARK: - Auth

    func testUnauthenticatedShowsAuth() {
        let route = computeAppRoute(
            isAuthenticated: false,
            vaultState: .ready,
            pendingRecoveryCode: "ABCD-1234",
            shouldShowOnboarding: true
        )
        XCTAssertEqual(route, .auth, "Unauthenticated should always show auth, regardless of other state")
    }

    // MARK: - Fresh Signup (pendingRecoveryCode)

    func testFreshSignupShowsRecoveryCode() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: "ABCD-1234",
            shouldShowOnboarding: true
        )
        XCTAssertEqual(route, .onboardingWithRecoveryCode("ABCD-1234"))
    }

    /// The exact bug: fresh signup on a device where UserDefaults has the
    /// onboarding-complete flag from a previous app run. pendingRecoveryCode
    /// MUST take precedence over shouldShowOnboarding.
    func testFreshSignupShowsRecoveryCodeEvenWhenOnboardingComplete() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: "ABCD-1234",
            shouldShowOnboarding: false  // stale UserDefaults flag
        )
        XCTAssertEqual(
            route,
            .onboardingWithRecoveryCode("ABCD-1234"),
            "pendingRecoveryCode must take precedence over shouldShowOnboarding"
        )
    }

    // MARK: - Returning User (login, vault restored)

    func testLoginNeedsOnboardingShowsPermissions() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: nil,
            shouldShowOnboarding: true
        )
        XCTAssertEqual(route, .onboardingPermissionsOnly)
    }

    func testLoginOnboardingCompleteShowsMainApp() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: nil,
            shouldShowOnboarding: false
        )
        XCTAssertEqual(route, .mainApp)
    }

    // MARK: - Recovery Needed

    func testNeedsRecoveryCodeShowsRecoveryEntry() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .needsRecoveryCode,
            pendingRecoveryCode: nil,
            shouldShowOnboarding: false
        )
        XCTAssertEqual(route, .recoveryCodeEntry)
    }

    // MARK: - Vault Error

    func testVaultErrorShowsErrorScreen() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .error("Cache data corrupted"),
            pendingRecoveryCode: nil,
            shouldShowOnboarding: false
        )
        XCTAssertEqual(route, .vaultError)
    }

    func testVaultUninitializedShowsErrorScreen() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .uninitialized,
            pendingRecoveryCode: nil,
            shouldShowOnboarding: false
        )
        XCTAssertEqual(route, .vaultError)
    }

    // MARK: - Onboarding Completion Transition

    /// After onboarding completes, pendingRecoveryCode is cleared.
    /// Verify that with nil pendingRecoveryCode and shouldShowOnboarding=false,
    /// the route is mainApp (not stuck on onboarding).
    func testAfterOnboardingCompleteShowsMainApp() {
        // Simulates the state after .onChange clears pendingRecoveryCode
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: nil,
            shouldShowOnboarding: false
        )
        XCTAssertEqual(route, .mainApp)
    }

    /// If pendingRecoveryCode is still set but shouldShowOnboarding is false,
    /// we're in the middle of onboarding — keep showing it until cleared.
    func testPendingRecoveryCodeKeepsOnboardingUntilCleared() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .ready,
            pendingRecoveryCode: "ABCD-1234",
            shouldShowOnboarding: false
        )
        XCTAssertEqual(
            route,
            .onboardingWithRecoveryCode("ABCD-1234"),
            "Must keep showing onboarding until pendingRecoveryCode is explicitly cleared"
        )
    }

    // MARK: - Edge Cases

    /// Vault not ready but pendingRecoveryCode set — shouldn't show onboarding
    /// because vault init failed. Should show error screen.
    func testPendingRecoveryCodeWithUninitializedVaultShowsError() {
        let route = computeAppRoute(
            isAuthenticated: true,
            vaultState: .uninitialized,
            pendingRecoveryCode: "ABCD-1234",
            shouldShowOnboarding: true
        )
        XCTAssertEqual(
            route,
            .vaultError,
            "Vault must be .ready for onboarding — uninitialized vault should show error"
        )
    }
}
