import Combine
import os.log
import SwiftUI

private let log = Logger(subsystem: "witness.video", category: "AppDependencies")

// MARK: - App Route

/// The screen the app should display, computed from auth + vault + onboarding state.
///
/// Extracted from ContentView body so the routing precedence rules are unit-testable.
/// The bug that motivated this: fresh signup with persisted UserDefaults onboarding flag
/// would skip the recovery code screen because `shouldShowOnboarding` was checked before
/// `pendingRecoveryCode`.
enum AppRoute: Equatable {
    case auth
    case onboardingWithRecoveryCode(String)
    case onboardingPermissionsOnly
    case mainApp
    case recoveryCodeEntry
    case vaultError
}

/// Pure function that computes the app route from the current state.
///
/// Precedence matters — `pendingRecoveryCode` (fresh signup signal) is checked before
/// `shouldShowOnboarding` (UserDefaults flag) to prevent stale flags from hiding the
/// recovery code screen.
func computeAppRoute(
    isAuthenticated: Bool,
    vaultState: VaultState,
    pendingRecoveryCode: String?,
    shouldShowOnboarding: Bool
) -> AppRoute {
    guard isAuthenticated else {
        return .auth
    }
    if vaultState == .ready, let code = pendingRecoveryCode {
        return .onboardingWithRecoveryCode(code)
    }
    if vaultState == .ready && shouldShowOnboarding {
        return .onboardingPermissionsOnly
    }
    if vaultState == .ready {
        return .mainApp
    }
    if vaultState == .needsRecoveryCode {
        return .recoveryCodeEntry
    }
    return .vaultError
}

/// Root view that routes between auth, onboarding, recovery, and main app.
///
/// Flow: Auth (login/signup) -> Onboarding (if needed) -> Main app (recordings + record).
/// Auth happens FIRST so that the vault state is known before routing decisions.
///
/// VaultManager is created here and shared with AuthViewModel (for login/logout vault
/// lifecycle), RecoveryCodeEntryViewModel (for vault restoration), and MainAppView
/// (for AppDependencies). This avoids the SwiftUI constraint where two @StateObject
/// declarations cannot reference each other during init.
struct ContentView: View {
    @StateObject private var authViewModel: AuthViewModel
    @StateObject private var onboardingViewModel: OnboardingViewModel
    @StateObject private var recoveryCodeEntryViewModel: RecoveryCodeEntryViewModel

    init() {
        let keychainManager = KeychainManager()
        let vaultManager = VaultManager(keychainManager: keychainManager)
        let tokenManager = TokenManager(keychainManager: keychainManager)
        let apiClient = APIClient()
        let tokenProvider = DefaultTokenProvider(tokenManager: tokenManager, apiClient: apiClient)

        _authViewModel = StateObject(wrappedValue: AuthViewModel(
            apiClient: apiClient,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        ))
        _onboardingViewModel = StateObject(wrappedValue: OnboardingViewModel(
            persistence: UserDefaultsOnboardingPersistence(),
            recoveryCodeGenerator: RustRecoveryCodeGenerator(),
            permissionsManager: SystemPermissionsManager(),
            pinService: APIPINService(),
            vaultManager: vaultManager,
            tokenManager: tokenManager
        ))
        _recoveryCodeEntryViewModel = StateObject(wrappedValue: RecoveryCodeEntryViewModel(
            apiClient: apiClient,
            tokenProvider: tokenProvider,
            tokenManager: tokenManager,
            vaultManager: vaultManager
        ))
    }

    private var route: AppRoute {
        computeAppRoute(
            isAuthenticated: authViewModel.isAuthenticated,
            vaultState: authViewModel.vaultState,
            pendingRecoveryCode: authViewModel.pendingRecoveryCode,
            shouldShowOnboarding: onboardingViewModel.shouldShowOnboarding
        )
    }

    var body: some View {
        Group {
            switch route {
            case .auth:
                AuthRootView(viewModel: authViewModel)

            case .onboardingWithRecoveryCode(let recoveryCode):
                OnboardingView(viewModel: onboardingViewModel)
                    .onAppear {
                        onboardingViewModel.setRecoveryCode(recoveryCode)
                    }

            case .onboardingPermissionsOnly:
                OnboardingView(viewModel: onboardingViewModel)
                    .onAppear {
                        onboardingViewModel.skipToPermissions()
                    }

            case .mainApp:
                MainAppView(
                    authViewModel: authViewModel,
                    vaultManager: authViewModel.vaultManager,
                    tokenManager: authViewModel.tokenManager
                )

            case .recoveryCodeEntry:
                RecoveryCodeEntryView(viewModel: recoveryCodeEntryViewModel)

            case .vaultError:
                VStack(spacing: 16) {
                    Spacer()
                    Image(systemName: "lock.shield")
                        .font(.system(size: 48))
                        .foregroundColor(.secondary)
                    Text("Vault not available")
                        .font(.title2)
                    Text("An unexpected error occurred with your vault.")
                        .font(.body)
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                    Button("Restore with Recovery Code") {
                        authViewModel.vaultManager.transitionToNeedsRecovery()
                    }
                    .buttonStyle(.borderedProminent)
                    Button("Log Out") {
                        Task { await authViewModel.logout() }
                    }
                    .foregroundColor(.red)
                    Spacer()
                }
                .padding()
            }
        }
        .onChange(of: onboardingViewModel.currentStep) { newStep in
            if newStep == .complete {
                authViewModel.clearPendingRecoveryCode()
            }
        }
    }
}

// MARK: - Auth Root View (Login + Signup tabs)

/// Tabbed auth view with login and signup screens.
struct AuthRootView: View {
    @ObservedObject var viewModel: AuthViewModel
    @State private var showingSignup = false

    var body: some View {
        NavigationView {
            VStack {
                if showingSignup {
                    SignupView(viewModel: viewModel)
                } else {
                    LoginView(viewModel: viewModel)
                }

                Button(showingSignup ? "Already have an account? Log in" : "Don't have an account? Sign up") {
                    showingSignup.toggle()
                    viewModel.errorMessage = nil
                }
                .font(.footnote)
                .padding(.bottom, 16)
            }
        }
        .navigationViewStyle(.stack)
    }
}

// MARK: - Main App View (Authenticated)

/// Holds shared dependencies that must outlive SwiftUI view struct recreation.
/// Created once by @StateObject, survives tab switches and body re-evaluation.
/// Without this, each SwiftUI re-init of MainAppView would create a new
/// UploadManager with the same background URLSession ID (undefined behavior).
@MainActor
final class AppDependencies: ObservableObject {
    let tokenManager: TokenManager
    let videoService: VideoServiceProtocol
    let apiClient: APIClient
    let tokenProvider: DefaultTokenProvider
    let networkMonitor: NetworkMonitor
    let chunkStateStore: ChunkStateStore
    let uploadManager: UploadManager
    let vaultManager: VaultManager
    let deviceSigner: DeviceSignerProtocol
    let keychainManager: KeychainManagerProtocol
    let contactStore: ContactStore
    let contactsAPIClient: ContactsAPIClient

    /// Computed property for convenience — forwards to vaultManager.vault.
    var vault: CryptoVault { vaultManager.vault }

    /// Convenience accessor — forwards to tokenManager.getUserId().
    var userId: String? { tokenManager.getUserId() }

    /// Convenience accessor — forwards to tokenManager.getEmail().
    var email: String? { tokenManager.getEmail() }

    init(vaultManager: VaultManager, tokenManager: TokenManager) {
        self.vaultManager = vaultManager
        self.tokenManager = tokenManager

        log.info("AppDependencies init — vault state: \(String(describing: vaultManager.state))")

        // Initialize device signer — Secure Enclave on device, software fallback on simulator
        let signer: DeviceSignerProtocol
        do {
            signer = try SecureEnclaveDeviceSigner()
        } catch {
            log.error("Secure Enclave signer init failed: \(error.localizedDescription) — falling back to software signer")
            #if targetEnvironment(simulator)
            signer = FallbackSoftwareSigner()
            #else
            // On device, SE init failure is extremely rare (corrupted keychain).
            // Re-throw so it's visible rather than silently degrading.
            fatalError("SecureEnclaveDeviceSigner init failed on device: \(error)")
            #endif
        }
        self.deviceSigner = signer

        let client = APIClient(deviceSigner: signer)
        self.apiClient = client

        let videoSvc = VideoService(deviceSigner: signer)
        self.videoService = videoSvc

        let store = ChunkStateStore()
        self.chunkStateStore = store

        let tp = DefaultTokenProvider(tokenManager: tokenManager, apiClient: client)
        self.tokenProvider = tp

        let monitor = NetworkMonitor()
        self.networkMonitor = monitor

        // Create contactsAPIClient before UploadManager (UploadManager needs it for wrapped key upload)
        let contactsAPI = ContactsAPIClient(deviceSigner: signer)
        self.contactsAPIClient = contactsAPI

        self.uploadManager = UploadManager(
            chunkStateStore: store,
            tokenProvider: tp,
            videoService: videoSvc,
            networkMonitor: monitor,
            deviceSigner: signer,
            contactsAPIClient: contactsAPI
        )

        let keychainManager = KeychainManager()
        self.keychainManager = keychainManager
        let userId = tokenManager.getUserId() ?? ""
        self.contactStore = ContactStore(keychainManager: keychainManager, userId: userId)

        // Only resume pending uploads when vault is ready — uploads need
        // the vault for re-encryption. Guard prevents crash on uninitialized vault.
        if vaultManager.state == .ready {
            uploadManager.resumePendingUploads()
        } else {
            log.warning("Vault not ready — skipping resumePendingUploads()")
        }
    }
}

/// Main app view shown after authentication.
/// Tab bar with Record (default), Videos list, and Settings.
struct MainAppView: View {
    @ObservedObject var authViewModel: AuthViewModel
    @StateObject private var deps: AppDependencies
    @State private var selectedTab = 1
    #if DEBUG
    @State private var showKeychainCleared = false
    #endif

    init(authViewModel: AuthViewModel, vaultManager: VaultManager, tokenManager: TokenManager) {
        self.authViewModel = authViewModel
        let dependencies = AppDependencies(vaultManager: vaultManager, tokenManager: tokenManager)
        _deps = StateObject(wrappedValue: dependencies)

        // Wire hasPendingUploads closure now that UploadManager exists.
        // Before MainAppView is created (pre-auth), the default { false } applies
        // — correct since there can't be pending uploads before authentication.
        let uploadManager = dependencies.uploadManager
        authViewModel.hasPendingUploads = { [weak uploadManager] in
            (uploadManager?.pendingCount ?? 0) > 0
        }
    }

    var body: some View {
        TabView(selection: $selectedTab) {
            VideoListView(
                videoService: deps.videoService,
                tokenProvider: deps.tokenProvider,
                vault: deps.vault
            )
            .tabItem {
                Label("Videos", systemImage: "film")
            }
            .tag(0)

            RecordView(
                vault: deps.vault,
                uploadManager: deps.uploadManager,
                deviceSigner: deps.deviceSigner,
                contactStore: deps.contactStore
            )
                .tabItem {
                    Label("Record", systemImage: "record.circle")
                }
                .tag(1)

            contactsTab
                .tabItem {
                    Label("Contacts", systemImage: "person.2")
                }
                .tag(2)

            settingsTab
                .tabItem {
                    Label("Settings", systemImage: "gear")
                }
                .tag(3)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in
            deps.uploadManager.retryDeferredUploads()
        }
    }

    private var contactsTab: some View {
        ContactListView(
            viewModel: ContactListViewModel(
                contactStore: deps.contactStore,
                contactsAPI: deps.contactsAPIClient,
                keychainManager: deps.keychainManager,
                userId: deps.userId ?? ""
            ),
            contactStore: deps.contactStore,
            contactsAPI: deps.contactsAPIClient,
            keychainManager: deps.keychainManager,
            userId: deps.userId ?? "",
            sharerEmail: deps.email ?? "",
            tokenProvider: deps.tokenProvider,
            videoService: deps.videoService,
            vault: deps.vault,
            deviceSigner: deps.deviceSigner,
            deriveKeypair: { [weak deps] inboxId in
                guard let vault = deps?.vault else {
                    throw NSError(domain: "witness.video", code: 1,
                                  userInfo: [NSLocalizedDescriptionKey: "Vault not available"])
                }
                return try deriveInboxX25519Keypair(vault: vault, inboxId: inboxId)
            }
        )
    }

    private var settingsTab: some View {
        VStack(spacing: 24) {
            Spacer()

            #if DEBUG
            debugSection
            #endif

            Button(role: .destructive) {
                Task {
                    await authViewModel.logout()
                }
            } label: {
                Text("Log Out")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .navigationTitle("Settings")
        #if DEBUG
        .alert("Keychain Cleared", isPresented: $showKeychainCleared) {
            Button("OK") { }
        } message: {
            Text("Vault cache deleted from Keychain. Log out and log back in to test recovery code entry.")
        }
        #endif
        .alert("Pending Uploads", isPresented: $authViewModel.showLogoutWarning) {
            Button("Cancel", role: .cancel) {
                authViewModel.showLogoutWarning = false
            }
            Button("Sign Out", role: .destructive) {
                Task {
                    await authViewModel.confirmLogout()
                }
            }
        } message: {
            Text("You have recordings that haven't finished uploading. They'll resume when you sign back in.")
        }
    }
}

#if DEBUG
extension MainAppView {
    var debugSection: some View {
        VStack(spacing: 12) {
            Text("Debug")
                .font(.caption)
                .foregroundColor(.secondary)

            Button {
                if let userId = deps.tokenManager.getUserId() {
                    try? KeychainManager().deleteCacheBundle(forUserId: userId)
                    showKeychainCleared = true
                }
            } label: {
                Text("Clear Vault Keychain")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(.orange)
            .padding(.horizontal, 24)
        }
    }
}
#endif

#if DEBUG
struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ContentView()
    }
}
#endif
