import SwiftUI

/// View for entering a recovery code to restore vault keys on a new device.
///
/// On successful recovery, `vaultManager.state` transitions to `.ready` via Combine,
/// which causes ContentView to auto-route to MainAppView — no explicit navigation needed.
struct RecoveryCodeEntryView: View {
    @ObservedObject var viewModel: RecoveryCodeEntryViewModel

    var body: some View {
        VStack(spacing: 24) {
            Spacer()

            Image(systemName: "key.fill")
                .font(.system(size: 48))
                .foregroundColor(.accentColor)

            Text("Enter your recovery code")
                .font(.title2)
                .bold()

            Text("This is the code you saved when you set up this account")
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal)

            TextField("Recovery code", text: $viewModel.codeInput)
                .font(.system(.body, design: .monospaced))
                .textFieldStyle(.roundedBorder)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .padding(.horizontal, 24)

            if case .error(let message) = viewModel.state {
                Text(message)
                    .foregroundColor(.red)
                    .font(.callout)
            }

            Button {
                Task { await viewModel.submitCode() }
            } label: {
                if case .loading = viewModel.state {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                } else {
                    Text("Restore")
                        .frame(maxWidth: .infinity)
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(isSubmitDisabled)
            .padding(.horizontal, 24)

            Spacer()
        }
        .padding()
    }

    // MARK: - Helpers

    private var isSubmitDisabled: Bool {
        if case .loading = viewModel.state { return true }
        return viewModel.codeInput
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .isEmpty
    }
}
