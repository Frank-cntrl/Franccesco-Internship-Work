import Foundation
import Network
import os.log

private let log = Logger(subsystem: "witness.video", category: "NetworkMonitor")

// MARK: - Protocol

/// Protocol for network connectivity monitoring.
///
/// Enables mock injection for tests. Real implementation uses NWPathMonitor.
/// Scope (Research 0.1): triggers foreground API retries (registration, completion)
/// only — Background URLSession handles chunk upload retry automatically.
protocol NetworkMonitoring: AnyObject {
    var isConnected: Bool { get }
    var onConnectivityRestored: (() -> Void)? { get set }
}

// MARK: - Implementation

/// NWPathMonitor wrapper that publishes network status and fires a callback
/// on disconnected → connected transitions.
///
/// Thread safety: pathUpdateHandler fires on a dedicated DispatchQueue.
/// Published property updates dispatch to main thread for SwiftUI compatibility.
final class NetworkMonitor: ObservableObject, NetworkMonitoring {

    @Published private(set) var isConnected: Bool = true

    var onConnectivityRestored: (() -> Void)?

    private let monitor: NWPathMonitor
    private let queue: DispatchQueue
    private var previouslyConnected: Bool = true

    init() {
        self.monitor = NWPathMonitor()
        self.queue = DispatchQueue(label: "witness.NetworkMonitor", qos: .utility)
        startMonitoring()
    }

    deinit {
        monitor.cancel()
    }

    // MARK: - Private

    private func startMonitoring() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self else { return }

            let connected = path.status == .satisfied
            let wasDisconnected = !self.previouslyConnected
            self.previouslyConnected = connected

            DispatchQueue.main.async {
                self.isConnected = connected
            }

            if connected && wasDisconnected {
                log.info("Connectivity restored — triggering deferred uploads")
                self.onConnectivityRestored?()
            }
        }
        monitor.start(queue: queue)
    }
}

// MARK: - Mock (for tests)

/// Mock network monitor for unit tests. Allows manual state control.
final class MockNetworkMonitor: NetworkMonitoring {
    var isConnected: Bool = true
    var onConnectivityRestored: (() -> Void)?

    /// Simulate a network state change. Fires callback on disconnected → connected transition.
    func simulateTransition(connected: Bool) {
        let wasDisconnected = !isConnected
        isConnected = connected
        if connected && wasDisconnected {
            onConnectivityRestored?()
        }
    }
}
