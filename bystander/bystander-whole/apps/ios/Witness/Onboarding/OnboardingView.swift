import SwiftUI

/// Root onboarding view that manages the step-by-step flow.
///
/// Design spec: Section 12 — Permissions & Onboarding (J0)
/// Sequence: Welcome -> Recovery Code -> PIN Setup -> PIN Confirm -> Permissions -> Complete
///
/// M1 UI: functional minimum using stock SwiftUI components.
/// iOS 15+ (per deployment target).
struct OnboardingView: View {
    @ObservedObject var viewModel: OnboardingViewModel

    var body: some View {
        NavigationView {
            Group {
                switch viewModel.currentStep {
                case .welcome:
                    WelcomeView(viewModel: viewModel)
                case .recoveryCode:
                    RecoveryCodeView(viewModel: viewModel)
                case .pinSetup:
                    PINSetupView(viewModel: viewModel, mode: .create)
                case .pinConfirm:
                    PINSetupView(viewModel: viewModel, mode: .confirm)
                case .permissions:
                    PermissionsView(viewModel: viewModel)
                case .complete:
                    // Transition handled by parent view
                    EmptyView()
                }
            }
            .animation(.default, value: viewModel.currentStep)
        }
        .navigationViewStyle(.stack)
    }
}

// MARK: - Welcome View

/// Welcome screen: "Your videos, protected" + 3 value props.
/// Design spec Section 12: Eye icon, title, feature bullets, "Set up your account" button.
struct WelcomeView: View {
    @ObservedObject var viewModel: OnboardingViewModel

    var body: some View {
        VStack(spacing: 32) {
            Spacer()

            // Eye icon
            Image(systemName: "eye.circle.fill")
                .font(.system(size: 64))
                .foregroundColor(.accentColor)

            // Title
            Text(viewModel.welcomeTitle)
                .font(.title)
                .fontWeight(.bold)
                .multilineTextAlignment(.center)

            // Feature bullets
            VStack(alignment: .leading, spacing: 16) {
                ForEach(viewModel.welcomeFeatures, id: \.self) { feature in
                    featureRow(feature)
                }
            }
            .padding(.horizontal, 32)

            Spacer()

            // Action button
            Button {
                viewModel.advanceFromWelcome()
            } label: {
                Text("Set up your account")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .padding()
    }

    @ViewBuilder
    private func featureRow(_ feature: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: iconForFeature(feature))
                .foregroundColor(.accentColor)
                .frame(width: 24)
            Text(feature)
                .font(.body)
        }
    }

    private func iconForFeature(_ feature: String) -> String {
        if feature.contains("Encrypted") { return "lock.shield" }
        if feature.contains("Backed up") { return "icloud.and.arrow.up" }
        if feature.contains("Shared") { return "person.2" }
        return "checkmark.circle"
    }
}

#if DEBUG
struct OnboardingView_Previews: PreviewProvider {
    static var previews: some View {
        OnboardingView(viewModel: OnboardingViewModel(
            persistence: UserDefaultsOnboardingPersistence(),
            recoveryCodeGenerator: RustRecoveryCodeGenerator(),
            permissionsManager: SystemPermissionsManager(),
            pinService: APIPINService(),
            vaultManager: VaultManager(),
            tokenManager: TokenManager()
        ))
    }
}
#endif
