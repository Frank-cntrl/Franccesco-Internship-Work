import SwiftUI

/// View for claiming an invite link from a sharer.
/// States: idle (paste URL) -> confirmClaim -> claiming -> claimed/error.
struct ClaimInviteView: View {
    @ObservedObject var viewModel: ClaimInviteViewModel

    var body: some View {
        VStack(spacing: 24) {
            switch viewModel.state {
            case .idle:
                idleView
            case .confirmClaim(let sharerName):
                confirmView(sharerName: sharerName)
            case .claiming:
                claimingView
            case .claimed(let inboxId):
                claimedView(inboxId: inboxId)
            case .error(let message):
                errorView(message: message)
            }
        }
        .padding()
        .navigationTitle("Claim Invite")
    }

    // MARK: - State Views

    private var idleView: some View {
        VStack(spacing: 16) {
            Text("Paste an invite link to view shared videos")
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            TextField("Invite URL", text: $viewModel.inviteURLString)
                .textFieldStyle(.roundedBorder)
                .autocapitalization(.none)
                .disableAutocorrection(true)
                .keyboardType(.URL)

            Button("Parse Invite") {
                viewModel.parseInviteURL()
            }
            .buttonStyle(.borderedProminent)
            .disabled(viewModel.inviteURLString.isEmpty)
        }
    }

    private func confirmView(sharerName: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "person.badge.plus")
                .font(.system(size: 48))
                .foregroundColor(.accentColor)

            Text("Accept invite from \(sharerName)?")
                .font(.title3)
                .multilineTextAlignment(.center)

            Text("You will be able to view videos shared by \(sharerName).")
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            Button("Claim") {
                Task {
                    await viewModel.claimInvite()
                }
            }
            .buttonStyle(.borderedProminent)
        }
    }

    private var claimingView: some View {
        VStack(spacing: 16) {
            ProgressView()
                .scaleEffect(1.5)
            Text("Claiming invite...")
                .font(.body)
                .foregroundColor(.secondary)
        }
    }

    private func claimedView(inboxId: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 48))
                .foregroundColor(.green)

            Text("Invite claimed!")
                .font(.title3)

            Text("You can now view shared videos.")
                .font(.body)
                .foregroundColor(.secondary)
        }
    }

    private func errorView(message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 48))
                .foregroundColor(.red)

            Text(message)
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)

            Button("Try Again") {
                viewModel.state = .idle
            }
            .buttonStyle(.borderedProminent)
        }
    }
}
