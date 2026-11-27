import SwiftUI

/// Witness iOS App — Evidence recording app with Rust crypto core.
///
/// Architecture: SwiftUI + MVVM (ObservableObject).
/// Crypto: Rust witness-core via UniFFI xcframework (D24).
/// Minimum iOS: 15.0 (confirmed by spike SQ6).
@main
struct WitnessApp: App {
    // TODO: Section 6.3 — Register BGAppRefreshTask for periodic background upload retry.
    // Gated on Research 0.1 (BGAppRefreshTask vs BGProcessingTask decision).
    // Core upload retry is handled by NWPathMonitor (Section 3.2) and
    // foreground hook (Section 6.1). BGAppRefreshTask is additive for the
    // case where the phone sits locked with wifi available.
    // Implementation requires moving AppDependencies to WitnessApp level
    // or accessing it via a shared pattern.

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
