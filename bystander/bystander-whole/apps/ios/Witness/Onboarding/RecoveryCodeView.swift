import SwiftUI

/// Recovery code display screen.
///
/// Design spec Section 4: Recovery Code Display
/// - Grid layout: 4 columns, 13 groups of 4 chars
/// - Crockford Base32 (excludes I, L, O, U)
/// - Monospace font (JetBrains Mono per design tokens, fallback to system monospace)
/// - Copy button copies full code with dashes and check digit
/// - "I've saved it securely" confirmation
///
/// M1 scope: One-time display during onboarding. No re-display, verify, or regenerate.
struct RecoveryCodeView: View {
    @ObservedObject var viewModel: OnboardingViewModel
    @State private var showConfirmation = false
    @State private var copied = false

    /// Grid: 4 columns
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 4)

    var body: some View {
        VStack(spacing: 24) {
            // Header
            VStack(spacing: 8) {
                Image(systemName: "key.fill")
                    .font(.system(size: 36))
                    .foregroundColor(.accentColor)
                Text("Your Recovery Code")
                    .font(.title2)
                    .fontWeight(.bold)
                Text("Write this down and store it securely. You'll need it to recover your account on a new device.")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
            }

            // Recovery code grid
            VStack(spacing: 8) {
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(Array(viewModel.recoveryCodeGroups.enumerated()), id: \.offset) { _, group in
                        Text(group)
                            .font(.system(.body, design: .monospaced))
                            .fontWeight(.medium)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                            .background(Color(.systemGray6))
                            .cornerRadius(6)
                    }
                }
                .padding()

                // Copy button
                Divider()
                    .padding(.horizontal)

                Button {
                    let formatted = RecoveryCodeFormatter.formatWithDashes(viewModel.recoveryCode)
                    UIPasteboard.general.string = formatted
                    copied = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                        copied = false
                    }
                } label: {
                    HStack {
                        Image(systemName: copied ? "checkmark" : "doc.on.doc")
                        Text(copied ? "Copied" : "Copy to clipboard")
                    }
                    .font(.subheadline)
                }
                .padding(.bottom, 12)
            }
            .background(Color(.systemBackground))
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(.systemGray4), lineWidth: 1)
            )
            .padding(.horizontal, 16)

            // Warning text
            Text("This code never leaves your device. If you lose it, your data cannot be recovered.")
                .font(.caption)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)

            Spacer()

            // Confirm button
            Button {
                showConfirmation = true
            } label: {
                Text("I've saved it securely")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .padding(.top, 16)
        .alert("Are you sure?", isPresented: $showConfirmation) {
            Button("Go back", role: .cancel) { }
            Button("Yes, I've saved it") {
                viewModel.advanceFromRecoveryCode()
            }
        } message: {
            Text("You won't be able to see this code again. Make sure you've written it down or saved it securely.")
        }
    }
}

#if DEBUG
struct RecoveryCodeView_Previews: PreviewProvider {
    static var previews: some View {
        RecoveryCodeView(viewModel: {
            let vm = OnboardingViewModel(
                persistence: UserDefaultsOnboardingPersistence(),
                recoveryCodeGenerator: RustRecoveryCodeGenerator(),
                permissionsManager: SystemPermissionsManager(),
                pinService: APIPINService(),
                vaultManager: VaultManager(),
                tokenManager: TokenManager()
            )
            vm.advanceFromWelcome()
            return vm
        }())
    }
}
#endif
