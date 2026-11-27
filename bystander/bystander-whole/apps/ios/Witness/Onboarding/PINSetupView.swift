import SwiftUI

/// PIN setup and confirmation screen.
///
/// Design spec Section 5: PIN Entry
/// - Create PIN: Title "Create a PIN", subtitle "4-6 digits - No biometric - by design"
/// - Confirm PIN: Title "Confirm your PIN", subtitle "Enter it again to make sure"
/// - 4-6 digit numeric, platform-native large touch targets
/// - Auto-submit on 6th digit, explicit submit for 4-5
/// - PIN dots show entered digits
///
/// M1 UI: functional minimum using stock SwiftUI components.
struct PINSetupView: View {
    @ObservedObject var viewModel: OnboardingViewModel
    let mode: PINMode

    @State private var pinInput = ""
    @FocusState private var isPINFieldFocused: Bool

    /// PIN mode: create or confirm.
    enum PINMode {
        case create
        case confirm

        var title: String {
            switch self {
            case .create: return "Create a PIN"
            case .confirm: return "Confirm your PIN"
            }
        }

        var subtitle: String {
            switch self {
            case .create: return "4-6 digits \u{00B7} No biometric \u{2014} by design"
            case .confirm: return "Enter it again to make sure"
            }
        }
    }

    var body: some View {
        VStack(spacing: 24) {
            Spacer()

            // Header
            VStack(spacing: 8) {
                Image(systemName: "lock.fill")
                    .font(.system(size: 36))
                    .foregroundColor(.accentColor)
                Text(mode.title)
                    .font(.title2)
                    .fontWeight(.bold)
                Text(mode.subtitle)
                    .font(.subheadline)
                    .foregroundColor(.secondary)
            }

            // PIN dots — tapping focuses the hidden field to show keyboard
            HStack(spacing: 12) {
                ForEach(0..<6, id: \.self) { index in
                    Circle()
                        .fill(index < pinInput.count ? Color.accentColor : Color(.systemGray4))
                        .frame(width: 16, height: 16)
                }
            }
            .frame(height: 52)
            .contentShape(Rectangle())
            .onTapGesture {
                isPINFieldFocused = true
            }

            // Error message
            if let error = viewModel.pinError {
                Text(error)
                    .font(.caption)
                    .foregroundColor(.red)
                    .multilineTextAlignment(.center)
            }

            // Hidden text field for numeric input (leverages system keyboard)
            TextField("", text: $pinInput)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .focused($isPINFieldFocused)
                .frame(width: 1, height: 1)
                .opacity(0.01)
                .onChange(of: pinInput) { newValue in
                    let sanitized = PINValidator.sanitize(newValue)
                    if sanitized != newValue {
                        pinInput = sanitized
                    }
                    switch mode {
                    case .create:
                        viewModel.enterPin(sanitized)
                    case .confirm:
                        viewModel.enterConfirmPin(sanitized)
                    }

                    // Auto-submit on 6th digit
                    if sanitized.count == PINValidator.maxLength {
                        Task {
                            switch mode {
                            case .create:
                                await viewModel.submitPin()
                            case .confirm:
                                await viewModel.confirmPin()
                            }
                        }
                    }
                }

            Spacer()

            // Done button (for 4-5 digit PINs that don't auto-submit)
            Button {
                Task {
                    if mode == .create {
                        await viewModel.submitPin()
                    } else {
                        await viewModel.confirmPin()
                    }
                }
            } label: {
                Text("Done")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(mode == .create
                ? (!viewModel.isPinValid || viewModel.shouldAutoSubmit)
                : (pinInput.count < PINValidator.minLength))
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .padding()
        .onAppear {
            pinInput = ""
            isPINFieldFocused = true
        }
    }
}

#if DEBUG
struct PINSetupView_Previews: PreviewProvider {
    static var previews: some View {
        PINSetupView(
            viewModel: OnboardingViewModel(
                persistence: UserDefaultsOnboardingPersistence(),
                recoveryCodeGenerator: RustRecoveryCodeGenerator(),
                permissionsManager: SystemPermissionsManager(),
                pinService: APIPINService(),
                vaultManager: VaultManager(),
                tokenManager: TokenManager()
            ),
            mode: .create
        )
    }
}
#endif
