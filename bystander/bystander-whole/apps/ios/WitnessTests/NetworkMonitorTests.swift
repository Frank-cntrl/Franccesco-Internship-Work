import XCTest
@testable import Witness

final class NetworkMonitorTests: XCTestCase {

    // MARK: - Mock monitor: set connected → isConnected is true

    func testMockConnected() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = true
        XCTAssertTrue(monitor.isConnected)
    }

    // MARK: - Mock monitor: set disconnected → isConnected is false

    func testMockDisconnected() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = false
        XCTAssertFalse(monitor.isConnected)
    }

    // MARK: - Transition disconnected → connected → callback fires once

    func testDisconnectedToConnectedFiresCallback() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = false // start disconnected

        var callbackCount = 0
        monitor.onConnectivityRestored = { callbackCount += 1 }

        monitor.simulateTransition(connected: true)

        XCTAssertEqual(callbackCount, 1)
        XCTAssertTrue(monitor.isConnected)
    }

    // MARK: - Transition connected → connected → callback does NOT fire

    func testConnectedToConnectedNoCallback() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = true // start connected

        var callbackCount = 0
        monitor.onConnectivityRestored = { callbackCount += 1 }

        monitor.simulateTransition(connected: true)

        XCTAssertEqual(callbackCount, 0, "Should not fire when already connected")
    }

    // MARK: - Transition connected → disconnected → callback does NOT fire

    func testConnectedToDisconnectedNoCallback() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = true // start connected

        var callbackCount = 0
        monitor.onConnectivityRestored = { callbackCount += 1 }

        monitor.simulateTransition(connected: false)

        XCTAssertEqual(callbackCount, 0, "Should not fire on disconnect")
        XCTAssertFalse(monitor.isConnected)
    }

    // MARK: - Multiple transitions: only fires on disconnected → connected

    func testMultipleTransitions() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = true

        var callbackCount = 0
        monitor.onConnectivityRestored = { callbackCount += 1 }

        // connected → disconnected: no fire
        monitor.simulateTransition(connected: false)
        XCTAssertEqual(callbackCount, 0)

        // disconnected → connected: fire
        monitor.simulateTransition(connected: true)
        XCTAssertEqual(callbackCount, 1)

        // connected → connected: no fire
        monitor.simulateTransition(connected: true)
        XCTAssertEqual(callbackCount, 1)

        // connected → disconnected → connected: fire
        monitor.simulateTransition(connected: false)
        monitor.simulateTransition(connected: true)
        XCTAssertEqual(callbackCount, 2)
    }

    // MARK: - No callback set → no crash

    func testTransitionWithoutCallbackDoesNotCrash() {
        let monitor = MockNetworkMonitor()
        monitor.isConnected = false
        // No callback set
        monitor.simulateTransition(connected: true)
        XCTAssertTrue(monitor.isConnected)
    }
}
